import { Suspense } from "react";
import type { Metadata } from "next";
import CheckClient from "./CheckClient";

export const metadata: Metadata = { title: "Scam check" };

export default function CheckPage() {
  return (
    <Suspense fallback={<p className="text-onbg-soft">Loading…</p>}>
      <CheckClient />
    </Suspense>
  );
}
