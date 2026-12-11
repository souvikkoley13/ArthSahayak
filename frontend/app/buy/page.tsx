import { Suspense } from "react";
import type { Metadata } from "next";
import BuyClient from "./BuyClient";

export const metadata: Metadata = { title: "Before you buy" };

export default function BuyPage() {
  return (
    <Suspense fallback={<p className="text-sm text-mute">Loading…</p>}>
      <BuyClient />
    </Suspense>
  );
}
