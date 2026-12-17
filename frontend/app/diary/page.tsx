import type { Metadata } from "next";
import ClientOnly from "@/components/ClientOnly";
import DiaryClient from "./DiaryClient";

export const metadata: Metadata = { title: "Money diary" };

export default function DiaryPage() {
  return (
    <ClientOnly fallback={<p className="text-sm text-onbg-soft">Loading…</p>}>
      <DiaryClient />
    </ClientOnly>
  );
}
