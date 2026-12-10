import {
  createPublicClient,
  createWalletClient,
  http,
  type Abi,
  type Address,
  type Hex,
  type WalletClient,
  type Account,
  type Chain,
  type Transport,
  type ContractFunctionName,
  type ContractFunctionArgs,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { BaseError, ContractFunctionRevertedError } from "viem";
import { aevum, friendlyError } from "@paycheck/shared";
import { config } from "./config";

export const publicClient = createPublicClient({
  chain: aevum,
  transport: http(config.rpcUrl, { retryCount: 4, retryDelay: 800, timeout: 25_000 }),
});

/** A failed chain call. errorName is the contract's custom error (e.g. "CommitClosed") when there is one. */
export class ChainError extends Error {
  constructor(message: string, readonly errorName?: string) {
    super(message);
  }
}

type Wallet = WalletClient<Transport, Chain, Account>;
const wallets = new Map<string, Wallet>();
const queues = new Map<string, Promise<unknown>>();

export function walletFor(pk: Hex): Wallet {
  let w = wallets.get(pk);
  if (!w) {
    w = createWalletClient({ account: privateKeyToAccount(pk), chain: aevum, transport: http(config.rpcUrl) });
    wallets.set(pk, w);
  }
  return w;
}

export const addressOf = (pk: Hex): Address => privateKeyToAccount(pk).address;

/**
 * Simulate, then send as a legacy (type 0) transaction and wait for the receipt. Sends from one key are
 * serialized so nonces never collide. Throws a readable error if the call would revert.
 */
export async function send<const abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">>(
  pk: Hex,
  call: {
    address: Address;
    abi: abi;
    functionName: fn;
    args: ContractFunctionArgs<abi, "nonpayable" | "payable", fn>;
  },
): Promise<{ hash: Hex; blockNumber: bigint }> {
  const wallet = walletFor(pk);
  const account = wallet.account.address;
  const prev = queues.get(account) ?? Promise.resolve();
  const run = prev
    .catch(() => undefined)
    .then(async () => {
      try {
        const { request } = await publicClient.simulateContract({ ...(call as any), account: wallet.account });
        const gasPrice = await publicClient.getGasPrice();
        const hash = await wallet.writeContract({ ...(request as any), type: "legacy", gasPrice });
        const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
        if (receipt.status !== "success") throw new Error(`transaction reverted: ${hash}`);
        return { hash, blockNumber: receipt.blockNumber };
      } catch (e) {
        const revert = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
        const name = revert instanceof ContractFunctionRevertedError ? revert.data?.errorName : undefined;
        throw new ChainError(`${String(call.functionName)} failed: ${friendlyError(e)}`, name);
      }
    });
  queues.set(account, run);
  return run;
}
