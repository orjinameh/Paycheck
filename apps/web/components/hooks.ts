"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JobView } from "@/lib/jobs";

export interface PublicConfig {
  chainId: number;
  deployed: boolean;
  escrow: `0x${string}`;
  registry: `0x${string}`;
  identity: `0x${string}`;
  token: `0x${string}`;
  arbiter: `0x${string}` | null;
  gasless: boolean;
  demo: { repo: string; base: string; good: string; bad: string };
}

let configPromise: Promise<PublicConfig> | null = null;
export function loadConfig(): Promise<PublicConfig> {
  configPromise ??= fetch("/api/config").then((r) => r.json());
  return configPromise;
}

export function useConfig(): PublicConfig | null {
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  useEffect(() => {
    loadConfig().then(setCfg).catch(() => undefined);
  }, []);
  return cfg;
}

/** Polls the job every few seconds while the tab is visible. `poke()` refreshes right away after an action. */
export function useJob(id: string, initial: JobView | null) {
  const [job, setJob] = useState<JobView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/jobs/${id}`, { cache: "no-store" });
      const data = await res.json();
      if (!alive.current) return;
      if (!res.ok) throw new Error(data.error ?? "Could not load this job.");
      setJob(data);
      setError(null);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    alive.current = true;
    const tick = () => document.visibilityState === "visible" && refresh();
    const t = setInterval(tick, 4000);
    if (!initial) refresh();
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [refresh, initial]);

  return { job, error, refresh };
}

/** Chain time that keeps ticking between polls, so countdowns follow block time, not the laptop clock. */
export function useChainNow(chainNowAtFetch: number | undefined): number {
  const anchor = useRef({ chain: 0, local: 0 });
  const [, force] = useState(0);
  if (chainNowAtFetch !== undefined && chainNowAtFetch !== anchor.current.chain) anchor.current = { chain: chainNowAtFetch, local: Date.now() };
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return anchor.current.chain ? anchor.current.chain + (Date.now() - anchor.current.local) / 1000 : Date.now() / 1000;
}
