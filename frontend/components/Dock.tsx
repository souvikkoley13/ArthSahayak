"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

/* The landing page's floating dock, ported 1:1: glass capsule, tree mark, pills that
   magnify as the pointer nears them (a spring), a rim highlight that points at the
   pointer, a pollen burst on click. One instance in the layout, so every page shares
   the same bar and it never re-animates between app pages. */

type Item = { href: string; label: string; aria: string; glyph: ReactNode; hard?: boolean; enter?: boolean };

const glyph = (paths: ReactNode) => (
  <span className="glyph" aria-hidden="true">
    <svg viewBox="0 0 16 16">{paths}</svg>
  </span>
);

const ITEMS: Item[] = [
  {
    href: "/check",
    label: "Check",
    aria: "Scam check",
    glyph: glyph(
      <>
        <path d="M8 14V9" />
        <path d="M8 9c0-2.4 1.7-4.3 4-4.3.2 2.6-1.6 4.6-4 4.3Z" />
        <path d="M8 10.5C7.9 8.4 6.4 6.8 4.4 6.8 4.3 8.9 5.9 10.6 8 10.5Z" />
      </>,
    ),
  },
  {
    href: "/buy",
    label: "Buy",
    aria: "Before you buy",
    glyph: glyph(
      <>
        <path d="M3 5.2h10l-.8 7.6H3.8Z" />
        <path d="M5.6 5.2V4.4a2.4 2.4 0 0 1 4.8 0v.8" />
      </>,
    ),
  },
  {
    href: "/diary",
    label: "Diary",
    aria: "Money diary",
    glyph: glyph(
      <>
        <path d="M4.2 2.4h7.6v11.2H4.2z" />
        <path d="M6.6 2.4v11.2" />
        <path d="M8.6 5.6h1.6M8.6 8h1.6" />
      </>,
    ),
  },
  {
    href: "/how",
    label: "How it works",
    aria: "How it works",
    glyph: glyph(
      <>
        <path d="M4 2.4h5.3L12 5.1v8.5H4z" />
        <path d="M9.2 2.4V5h2.7" />
        <path d="M6 8.4h4M6 10.8h2.8" />
      </>,
    ),
  },
  {
    href: "/check?demo=priya",
    label: "Try demo",
    aria: "Try the demo student",
    enter: true,
    glyph: glyph(
      <>
        <path d="M6.6 2.5h5.1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6.6" />
        <path d="M2.6 8h6.6" />
        <path d="m7 5.6 2.4 2.4L7 10.4" />
      </>,
    ),
  },
];

type Spring = { el: HTMLElement; w: number; h: number; v: number; vel: number; target: number };
type Spec = { ang: number; tAng: number; br: number; tBr: number; focused: boolean };

export default function Dock() {
  const pathname = usePathname();
  const router = useRouter();
  const rootRef = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<"pre" | "ready" | "done">("pre");

  useEffect(() => {
    for (const it of ITEMS) if (!it.hard) router.prefetch(it.href);
  }, [router]);

  useEffect(() => {
    const a = requestAnimationFrame(() => requestAnimationFrame(() => setPhase("ready")));
    const t = setTimeout(() => setPhase("done"), 2000);
    return () => {
      cancelAnimationFrame(a);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = () => !reduced && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
    const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
    const unit = () => {
      const vw = window.innerWidth;
      if (vw <= 900) return vw / 760;
      return Math.min(vw / 1600, window.innerHeight / 880, vw >= 1900 ? 1.1875 : Infinity);
    };

    const items: Spring[] = Array.from(root.querySelectorAll<HTMLElement>("[data-dock]")).map((el) => ({
      el,
      w: 0,
      h: 0,
      v: 0,
      vel: 0,
      target: 0,
    }));
    const D = { on: false, live: false, key: false, dirty: false, u: 1 };
    let aimX = 0;
    let aimY = 0;
    let aimSeen = false;
    let aimMoved = false;
    let specDirty = false;
    const specs = new WeakMap<Element, Spec>();
    let specEls: HTMLElement[] = [];

    const specOf = (el: Element): Spec => {
      let s = specs.get(el);
      if (!s) {
        s = { ang: 2.4, tAng: 2.4, br: 0, tBr: 0, focused: false };
        specs.set(el, s);
      }
      return s;
    };

    function measure() {
      D.on = fine();
      D.u = unit();
      for (const it of items) {
        it.el.style.width = it.el.style.height = it.el.style.transform = "";
        it.el.dataset.near = "false";
        it.v = it.vel = it.target = 0;
      }
      for (const it of items) {
        const r = it.el.getBoundingClientRect();
        it.w = r.width;
        it.h = r.height;
      }
      D.live = false;
      D.dirty = true;
      aimMoved = aimSeen;
    }

    function dockRest() {
      D.live = false;
      D.dirty = true;
      for (const it of items) {
        it.target = 0;
        it.el.dataset.near = "false";
      }
    }

    function drawDock(dt: number) {
      if (!D.on) return;
      if (aimSeen && aimMoved && !D.key) {
        const rr = root!.getBoundingClientRect();
        if (aimX > rr.left - 48 && aimX < rr.right + 48 && aimY > rr.top - 44 && aimY < rr.bottom + 104) {
          for (const it of items) {
            const r = it.el.getBoundingClientRect();
            const prox = clamp01(1 - Math.abs(aimX - (r.left + r.width * 0.5)) / (128 * D.u));
            it.target = prox * prox * (3 - 2 * prox);
            it.el.dataset.near = it.target > 0.08 ? "true" : "false";
          }
          D.live = true;
          D.dirty = true;
        } else if (D.live) dockRest();
      }
      if (!D.dirty) return;
      let moving = false;
      for (const it of items) {
        it.vel += (it.target - it.v) * 190 * dt;
        it.vel *= Math.exp(-23 * dt);
        it.v += it.vel * dt;
        if (Math.abs(it.target - it.v) < 0.001 && Math.abs(it.vel) < 0.004) {
          it.v = it.target;
          it.vel = 0;
        } else moving = true;
        const v = Math.min(Math.max(it.v, 0), 1.08);
        const mark = it.el.classList.contains("dock-mark");
        const ew = mark ? 14 * D.u : Math.min(18 * D.u, it.w * 0.24);
        const eh = mark ? 14 * D.u : 16 * D.u;
        it.el.style.width = (it.w + ew * v).toFixed(2) + "px";
        it.el.style.height = (it.h + eh * v).toFixed(2) + "px";
        it.el.style.transform = "translateY(" + (v * 3.5 * D.u).toFixed(2) + "px)";
      }
      if (!moving) D.dirty = false;
    }

    function drawSpec(dt: number) {
      if (!D.on) return;
      if (aimSeen && aimMoved) {
        specEls = Array.from(document.querySelectorAll<HTMLElement>("[data-spec]"));
        for (const el of specEls) {
          const st = specOf(el);
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const dx = Math.max(r.left - aimX, 0, aimX - r.right);
          const dy = Math.max(r.top - aimY, 0, aimY - r.bottom);
          const d = Math.sqrt(dx * dx + dy * dy);
          st.tAng =
            d === 0
              ? Math.atan2(2 / Math.max(r.height, 1), -2 / Math.max(r.width, 1)) +
                ((aimX - cx) / Math.max(r.width * 0.5, 1)) * 0.3 +
                ((cy - aimY) / Math.max(r.height * 0.5, 1)) * 0.15
              : Math.atan2(cy - aimY, aimX - cx);
          const reach = (el.classList.contains("dock") ? 250 : 185) * D.u;
          const raw = clamp01(1 - d / reach);
          st.tBr = Math.max(raw * raw * (3 - 2 * raw), st.focused ? 0.9 : 0);
        }
        specDirty = true;
      }
      if (!specDirty) return;
      let moving = false;
      for (const el of specEls) {
        const st = specOf(el);
        const diff = ((st.tAng - st.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        st.ang += diff * (1 - Math.exp(-dt * 8));
        st.br += (st.tBr - st.br) * (1 - Math.exp(-dt * 9));
        if (Math.abs(diff) < 0.001 && Math.abs(st.tBr - st.br) < 0.002) {
          st.ang = st.tAng;
          st.br = st.tBr;
        } else moving = true;
        el.style.setProperty("--spec-angle", st.ang.toFixed(4) + "rad");
        el.style.setProperty("--spec-bright", (clamp01(st.br) * 0.92).toFixed(3));
      }
      if (!moving) specDirty = false;
    }

    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      drawDock(dt);
      drawSpec(dt);
      aimMoved = false;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      aimX = e.clientX;
      aimY = e.clientY;
      aimSeen = true;
      aimMoved = true;
      D.key = false;
      D.dirty = specDirty = true;
    };
    const onLeave = () => {
      aimSeen = false;
      dockRest();
      for (const el of specEls) {
        const st = specOf(el);
        st.tBr = st.focused ? 0.9 : 0;
      }
      specDirty = true;
    };
    const onFocusIn = (e: FocusEvent) => {
      const item = (e.target as Element).closest("[data-dock]");
      if (!item || !D.on) return;
      const idx = items.findIndex((it) => it.el === item);
      items.forEach((it, i) => {
        it.target = i === idx ? 1 : Math.abs(i - idx) === 1 ? 0.24 : 0;
        it.el.dataset.near = it.target > 0.08 ? "true" : "false";
      });
      D.live = false;
      D.key = true;
      D.dirty = true;
    };
    const onFocusOut = () => {
      requestAnimationFrame(() => {
        if (!root.contains(document.activeElement)) {
          D.key = false;
          dockRest();
        }
      });
    };

    measure();
    if (document.fonts && document.fonts.ready) void document.fonts.ready.then(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  function go(e: MouseEvent<HTMLAnchorElement>, href: string, hard?: boolean) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    window.dispatchEvent(new CustomEvent("sy-burst", { detail: { x: e.clientX, y: e.clientY } }));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => {
        if (hard) window.location.href = href;
        else router.push(href);
      },
      hard && !reduced ? 120 : 0,
    );
  }

  const isActive = (href: string) => !href.includes("?") && !href.includes("#") && pathname === href;

  return (
    <div className={`dock-wrap ${phase}`}>
      <nav ref={rootRef} className="dock" style={{ ["--pd" as string]: 5 }} data-spec aria-label="Primary">
        {/* "/" is the static landing page (served by a rewrite), so this is a real page load, not a client route */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          className="dock-item dock-mark"
          data-dock
          data-spec
          href="/"
          style={{ ["--d" as string]: "120ms" }}
          aria-label="ArthSahayak home"
          onClick={(e) => go(e, "/", true)}
        >
          <svg viewBox="0 0 22 24" aria-hidden="true">
            <path d="M11 1.3c-2.1 0-3.95 1.2-4.75 2.95C3.95 4.55 2.3 6.25 2.3 8.35c0 2.3 1.9 4.2 4.3 4.2h8.8c2.4 0 4.3-1.9 4.3-4.2 0-2.1-1.65-3.8-4-4.1C14.95 2.5 13.1 1.3 11 1.3Z" />
            <path d="M9.6 12.55h2.8v4.2c1.35.3 2.45 1.15 3.15 2.4-1.35.4-2.4.15-3.15-.4v4.15H9.6v-4.15c-.75.55-1.8.8-3.15.4.7-1.25 1.8-2.1 3.15-2.4v-4.2Z" />
          </svg>
        </a>
        {ITEMS.map((it, i) => (
          <a
            key={it.href}
            className={`dock-item${isActive(it.href) ? " is-active" : ""}${it.enter ? " dock-item--enter" : ""}`}
            data-dock
            data-spec
            href={it.href}
            style={{ ["--d" as string]: `${180 + i * 50}ms` }}
            aria-label={it.aria}
            aria-current={isActive(it.href) ? "page" : undefined}
            onClick={(e) => go(e, it.href, it.hard)}
          >
            {it.glyph}
            <span>{it.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
