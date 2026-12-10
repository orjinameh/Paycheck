"use client";
import { useState, type ReactNode } from "react";
import { explorerAddress, explorerTx, formatUsd8, shortAddress, shortHash } from "@paycheck/shared";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn quiet small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          window.prompt("Copy this:", text);
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

export function Addr({ a, you }: { a: string; you?: boolean }) {
  return (
    <a className="mono addr" href={explorerAddress(a)} target="_blank" rel="noreferrer" title={a}>
      {shortAddress(a)}
      {you && <span className="you">you</span>}
    </a>
  );
}

export function TxLink({ hash, children }: { hash: string; children?: ReactNode }) {
  return (
    <a className="mono" href={explorerTx(hash)} target="_blank" rel="noreferrer" title={hash}>
      {children ?? shortHash(hash, 6)}
    </a>
  );
}

export const Usd = ({ v }: { v: string | bigint | number }) => <span className="num">{formatUsd8(BigInt(v))}</span>;

export function Chip({ tone = "plain", children }: { tone?: "plain" | "pass" | "fail" | "hold" | "live"; children: ReactNode }) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "error"; title?: string; children?: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {title && <strong>{title}</strong>}
      {children && <p>{children}</p>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Duration({ seconds }: { seconds: number }) {
  const s = Math.max(0, Math.round(seconds));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return <span className="num">{d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`}</span>;
}
