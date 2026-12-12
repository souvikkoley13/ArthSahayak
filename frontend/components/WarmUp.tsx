"use client";

import { useEffect } from "react";
import { warmUp } from "@/lib/api";

/* Pings the API once per page load. On Render's free plan the service can be asleep; this starts waking it
   while the visitor reads the page, so their first check does not time out. Renders nothing. */
export default function WarmUp() {
  useEffect(() => {
    warmUp();
  }, []);
  return null;
}
