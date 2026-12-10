import { createPublicClient, createWalletClient, http, type Abi, type Address, type ContractFunctionArgs, type ContractFunctionName, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, friendlyError } from "@paycheck/shared";
import { cfg } from "./config";
import { HttpError } from "./http";

export const publicClient = createPublicClient({
  chain: aevum,
  transport: http(cfg.rpcUrl, { retryCount: 3, retryDelay: 600, timeout: 20_000, batch: true }),
});

export const relayerAddress = (): Address | null => (cfg.relayerKey ? privateKeyToAccount(cfg.relayerKey).address : null);

let queue: Promise<unknown> = Promise.resolve();

/**
 * Send one transaction from the relayer: simulate first (so a revert becomes a readable message and costs no gas),
 * then send as a legacy transaction. The relayer only pays gas; it cannot move anyone's money anywhere the
 * contract and the signed messages do not already allow.
 */
export function relay<const abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">>(call: {
  address: Address;
  abi: abi;
  functionName: fn;
  args: ContractFunctionArgs<abi, "nonpayable" | "payable", fn>;
}): Promise<Hex> {
  if (!cfg.relayerKey) throw new HttpError(503, "Gasless sending is not set up on this server (RELAYER_PRIVATE_KEY).");
  const account = privateKeyToAccount(cfg.relayerKey);
  const wallet = createWalletClient({ account, chain: aevum, transport: http(cfg.rpcUrl) });
  const run = queue
    .catch(() => undefined)
    .then(async () => {
      const { request } = await publicClient.simulateContract({ ...(call as any), account });
      const gasPrice = await publicClient.getGasPrice();
      const hash = await wallet.writeContract({ ...(request as any), type: "legacy", gasPrice });
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
      if (receipt.status !== "success") throw new HttpError(502, `The transaction reverted: ${hash}`);
      return hash;
    });
  queue = run;
  return run.catch((e) => {
    throw e instanceof HttpError ? e : new HttpError(422, friendlyError(e));
  });
}

export const chainNow = async () => Number((await publicClient.getBlock({ blockTag: "latest" })).timestamp);
