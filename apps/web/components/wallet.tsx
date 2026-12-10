"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPublicClient, createWalletClient, custom, type Address, type Hex } from "viem";
import { aevum, friendlyError, shortAddress } from "@paycheck/shared";

interface Eip1193 {
  request(args: { method: string; params?: unknown[] | object }): Promise<any>;
  on?(event: string, fn: (...a: any[]) => void): void;
  removeListener?(event: string, fn: (...a: any[]) => void): void;
}
declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

const CHAIN_HEX = `0x${aevum.id.toString(16)}`;

interface WalletApi {
  address?: Address;
  chainOk: boolean;
  hasProvider: boolean;
  connect(): Promise<Address | undefined>;
  disconnect(): void;
  ensureChain(): Promise<void>;
  signTypedData(typed: { domain: any; types: any; primaryType: string; message: any }): Promise<Hex>;
  write(call: { address: Address; abi: any; functionName: string; args: readonly unknown[] }): Promise<Hex>;
}

const Ctx = createContext<WalletApi | null>(null);

export function useWallet(): WalletApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet must be used inside <WalletProvider>");
  return v;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<Address>();
  const [chainId, setChainId] = useState<number>();
  const [hasProvider, setHasProvider] = useState(false);

  useEffect(() => {
    const eth = window.ethereum;
    setHasProvider(Boolean(eth));
    if (!eth) return;
    const optedOut = sessionStorage.getItem("paycheck.disconnected") === "1";
    if (!optedOut) eth.request({ method: "eth_accounts" }).then((a: string[]) => a[0] && setAddress(a[0] as Address)).catch(() => undefined);
    eth.request({ method: "eth_chainId" }).then((c: string) => setChainId(parseInt(c, 16))).catch(() => undefined);
    const onAccounts = (a: string[]) => setAddress(a[0] ? (a[0] as Address) : undefined);
    const onChain = (c: string) => setChainId(parseInt(c, 16));
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, []);

  const connect = useCallback(async () => {
    const eth = window.ethereum;
    if (!eth) throw new Error("No wallet found. Install MetaMask or another browser wallet, then reload.");
    sessionStorage.removeItem("paycheck.disconnected");
    const accounts: string[] = await eth.request({ method: "eth_requestAccounts" });
    setAddress(accounts[0] as Address);
    return accounts[0] as Address | undefined;
  }, []);

  const disconnect = useCallback(() => {
    sessionStorage.setItem("paycheck.disconnected", "1");
    setAddress(undefined);
  }, []);

  const ensureChain = useCallback(async () => {
    const eth = window.ethereum;
    if (!eth) throw new Error("No wallet found.");
    const current = parseInt(await eth.request({ method: "eth_chainId" }), 16);
    if (current === aevum.id) return;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
    } catch (e: any) {
      if (e?.code !== 4902 && e?.code !== -32603) throw e;
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: CHAIN_HEX, chainName: aevum.name, nativeCurrency: aevum.nativeCurrency, rpcUrls: aevum.rpcUrls.default.http, blockExplorerUrls: [aevum.blockExplorers.default.url] }],
      });
    }
    setChainId(aevum.id);
  }, []);

  const api = useMemo<WalletApi>(() => {
    const clients = () => {
      const eth = window.ethereum!;
      return {
        wallet: createWalletClient({ account: address, chain: aevum, transport: custom(eth) }),
        reader: createPublicClient({ chain: aevum, transport: custom(eth) }),
      };
    };
    return {
      address,
      chainOk: chainId === aevum.id,
      hasProvider,
      connect,
      disconnect,
      ensureChain,
      async signTypedData(typed) {
        if (!address) throw new Error("Connect your wallet first.");
        await ensureChain();
        try {
          return await clients().wallet.signTypedData({ account: address, ...typed } as any);
        } catch (e) {
          throw new Error(friendlyError(e));
        }
      },
      async write(call) {
        if (!address) throw new Error("Connect your wallet first.");
        await ensureChain();
        const { wallet, reader } = clients();
        try {
          const { request } = await reader.simulateContract({ ...(call as any), account: address });
          const gasPrice = await reader.getGasPrice();
          const hash = await wallet.writeContract({ ...(request as any), type: "legacy", gasPrice });
          await reader.waitForTransactionReceipt({ hash, timeout: 90_000 });
          return hash;
        } catch (e) {
          throw new Error(friendlyError(e));
        }
      },
    };
  }, [address, chainId, hasProvider, connect, disconnect, ensureChain]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function ConnectButton() {
  const w = useWallet();
  const [err, setErr] = useState<string>();
  if (!w.hasProvider) return <span className="wallet-note">No wallet detected</span>;
  if (!w.address)
    return (
      <>
        <button className="btn primary small" onClick={() => w.connect().catch((e) => setErr(e.message))}>
          Connect wallet
        </button>
        {err && <span className="wallet-note" role="alert">{err}</span>}
      </>
    );
  return (
    <span className="wallet-chip">
      {!w.chainOk && (
        <button className="btn quiet small" onClick={() => w.ensureChain().catch((e) => setErr(e.message))} title="Your wallet is on another network">
          Switch to Aevum
        </button>
      )}
      <button className="btn quiet small" onClick={w.disconnect} title="Disconnect from this site">
        <span className="mono">{shortAddress(w.address)}</span>
      </button>
    </span>
  );
}
