"use client";

import { useEffect } from "react";
import { warmUp } from "@/lib/api";

/* Keeps the free-tier API awake while any page is open. Render's free plan sleeps after 15 idle minutes and a cold
   start takes 20+ seconds, so: ping on load (the first check no longer times out), again every 4 minutes while the
   tab is visible (a judge who leaves the site open never hits a sleeping server), and when the tab comes back to the
   front. A hidden tab does nothing, so a forgotten background tab never pings forever. Renders nothing. */
const EVERY_MS = 4 * 60 * 1000;

export default function WarmUp() {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === "visible") warmUp();
    };
    ping();
    const id = window.setInterval(ping, EVERY_MS);
    document.addEventListener("visibilitychange", ping);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", ping);
    };
  }, []);
  return null;
}
