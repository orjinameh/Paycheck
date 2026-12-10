import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import { ZERO_ADDRESS, explorerAddress } from "@paycheck/shared";
import { ConnectButton, WalletProvider } from "@/components/wallet";
import { cfg } from "@/lib/config";
import "./globals.css";

const sans = Archivo({ subsets: ["latin"], variable: "--font-sans", axes: ["wdth"], display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

const base = (() => {
  try {
    return new URL(cfg.appUrl);
  } catch {
    return undefined;
  }
})();

export const metadata: Metadata = {
  metadataBase: base,
  title: { default: "PayCheck: pay for code that passes", template: "%s | PayCheck" },
  description:
    "An escrow that pays a developer only when a panel of verifiers, a test runner and AI reviewers from different model families, agrees the submitted commit meets the signed acceptance spec.",
  openGraph: { title: "PayCheck: pay for code that passes", description: "Escrow for code, released by a panel of verifiers that put their own money behind every verdict.", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#d9e1e8" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1524" },
  ],
};

const REPO = process.env.NEXT_PUBLIC_REPO_URL;

export default function RootLayout({ children }: { children: ReactNode }) {
  const deployed = cfg.escrow !== ZERO_ADDRESS;
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <WalletProvider>
          <a className="skip" href="#main">Skip to content</a>
          <header className="site-header">
            <div className="wrap">
              <Link href="/" className="brand" aria-label="PayCheck home">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="1.5" y="4.5" width="21" height="15" rx="2" />
                  <path d="M6.5 12.5l3.2 3.2L17.5 8.3" />
                </svg>
                PayCheck
              </Link>
              <nav className="nav" aria-label="Main">
                <Link href="/new">New job</Link>
                <Link href="/verifiers">Verifiers</Link>
                <Link href="/agents">For agents</Link>
              </nav>
              <ConnectButton />
            </div>
          </header>
          <main id="main" className="wrap">{children}</main>
          <footer className="site-footer">
            <div className="wrap">
              <p>
                PayCheck runs on the Aevum testnet with test money only. Verdicts come from software and can be wrong, which is why model reviewers put their own money behind every verdict and why the client can veto.
              </p>
              <nav className="row" style={{ gap: "6px 22px" }} aria-label="Reference">
                <Link href="/agents">MCP and REST</Link>
                <a href="/llms.txt">llms.txt</a>
                {deployed && <a href={explorerAddress(cfg.escrow)} target="_blank" rel="noreferrer">Escrow contract</a>}
                {REPO && <a href={REPO} target="_blank" rel="noreferrer">Source code</a>}
              </nav>
            </div>
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
