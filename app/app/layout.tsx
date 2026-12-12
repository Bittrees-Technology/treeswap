import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "TreeSwap App | Swap, pay, and earn",
  description:
    "The TreeSwap product surface: preview BIT and Lightning swaps, send BIT or a Lightning invoice from your wallet, and plan solver inventory.",
  alternates: {
    canonical: "/app",
  },
};

export default function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
