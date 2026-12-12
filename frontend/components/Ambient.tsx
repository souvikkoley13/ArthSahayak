"use client";

import { useEffect, useRef } from "react";

/* The landing page's atmosphere for every app page:
     - the real moss roots (a transparent render of the landing's own scene),
     - flowing vapor (a fractal-noise shader) that rises from the floor and parts around the cursor,
     - a soft light that follows the cursor,
     - drifting pollen, and a pollen trail the cursor lifts off the page (plus a burst when the dock is clicked).
   Everything is decorative (aria-hidden, pointer-events none) and calmer under reduced motion. */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uT; uniform vec2 uM; uniform float uV;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i = 0; i < 5; i++){ s += a*n(p); p = p*2.02 + vec2(1.7, 9.2); a *= .5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes; float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 d = uv - uM; d.x *= asp; float md = length(d);
  vec2 push = normalize(d + 1e-4) * exp(-md*md*16.) * 0.22 * (0.35 + uV);
  vec2 q = p * 1.5 + push;
  float t = uT * 0.05;
  vec2 w = vec2(fbm(q + vec2(0., -t*2.)), fbm(q + vec2(5.2, 1.3) - t));
  float m = fbm(q + 1.9*w + vec2(t*.6, -t*1.5));
  float floorK = smoothstep(0., 1., 1. - uv.y*0.85);
  float a = smoothstep(.36, .86, m) * (.10 + .34*floorK);
  float glow = exp(-md*md*20.) * 0.20;
  vec3 col = mix(vec3(.60,.72,.52), vec3(.94,.98,.89), m);
  float al = a + glow;
  gl_FragColor = vec4(col * al, al);
}`;

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; hue: number };

export default function Ambient() {
  const mossRef = useRef<HTMLImageElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const trailRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const gl = glRef.current;
    const tc = trailRef.current;
    const moss = mossRef.current;
    if (!gl || !tc || !moss) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover:hover) and (pointer:fine)").matches;

    /* ---------- vapor (WebGL, rendered at a quarter of the pixels; it is soft anyway) ---------- */
    const ctx = gl.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    let prog: WebGLProgram | null = null;
    let loc: Record<string, WebGLUniformLocation | null> = {};
    if (ctx) {
      const sh = (type: number, src: string) => {
        const s = ctx.createShader(type)!;
        ctx.shaderSource(s, src);
        ctx.compileShader(s);
        return s;
      };
      prog = ctx.createProgram()!;
      ctx.attachShader(prog, sh(ctx.VERTEX_SHADER, VERT));
      ctx.attachShader(prog, sh(ctx.FRAGMENT_SHADER, FRAG));
      ctx.linkProgram(prog);
      if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) prog = null;
      else {
        ctx.useProgram(prog);
        const buf = ctx.createBuffer();
        ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
        ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
        const a = ctx.getAttribLocation(prog, "p");
        ctx.enableVertexAttribArray(a);
        ctx.vertexAttribPointer(a, 2, ctx.FLOAT, false, 0, 0);
        loc = {
          uRes: ctx.getUniformLocation(prog, "uRes"),
          uT: ctx.getUniformLocation(prog, "uT"),
          uM: ctx.getUniformLocation(prog, "uM"),
          uV: ctx.getUniformLocation(prog, "uV"),
        };
      }
    }

    /* ---------- pollen (2D) ---------- */
    const c2 = tc.getContext("2d")!;
    let W = 0;
    let H = 0;
    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      tc.width = W;
      tc.height = H;
      const gw = Math.max(2, Math.round(W / 3));
      const gh = Math.max(2, Math.round(H / 3));
      gl.width = gw;
      gl.height = gh;
      if (ctx) ctx.viewport(0, 0, gw, gh);
    };
    resize();
    window.addEventListener("resize", resize);

    const parts: P[] = [];
    const ambient: P[] = [];
    if (!reduced) {
      const n = W < 700 ? 28 : 64;
      for (let i = 0; i < n; i++)
        ambient.push({
          x: Math.random() * W,
          y: Math.random() * H,
          vx: (Math.random() - 0.5) * 6,
          vy: -(4 + Math.random() * 10),
          life: Math.random() * 100,
          max: 100,
          r: 0.6 + Math.random() * 1.8,
          hue: Math.random(),
        });
    }

    const spawn = (x: number, y: number, k = 1) => {
      if (parts.length > 420) return;
      parts.push({
        x: x + (Math.random() - 0.5) * 14 * k,
        y: y + (Math.random() - 0.5) * 14 * k,
        vx: (Math.random() - 0.5) * 36 * k,
        vy: -(6 + Math.random() * 40) * k,
        life: 0,
        max: 1.1 + Math.random() * 0.9,
        r: 1.4 + Math.random() * 2.6,
        hue: Math.random(),
      });
    };

    /* ---------- pointer ---------- */
    const m = { x: 0.5, y: 0.35, tx: 0.5, ty: 0.35, px: 0, py: 0, sx: 0, sy: 0, v: 0, lx: -1, ly: -1, live: false };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || reduced) return;
      m.tx = e.clientX / W;
      m.ty = 1 - e.clientY / H;
      m.px = (e.clientX / W) * 2 - 1;
      m.py = (e.clientY / H) * 2 - 1;
      if (m.lx >= 0) {
        const dist = Math.hypot(e.clientX - m.lx, e.clientY - m.ly);
        const n = Math.min(10, Math.floor(dist / 9));
        for (let i = 1; i <= n; i++) spawn(m.lx + ((e.clientX - m.lx) * i) / n, m.ly + ((e.clientY - m.ly) * i) / n);
        m.v = Math.min(1, m.v + dist / 120);
      }
      m.lx = e.clientX;
      m.ly = e.clientY;
      m.live = true;
    };
    const onLeave = () => {
      m.lx = -1;
      m.live = false;
    };
    const onBurst = (e: Event) => {
      if (reduced) return;
      const d = (e as CustomEvent<{ x: number; y: number }>).detail;
      for (let i = 0; i < 52; i++) spawn(d.x, d.y, 2.4);
    };
    if (fine) {
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerleave", onLeave);
    }
    window.addEventListener("sy-burst", onBurst);

    /* ---------- loop ---------- */
    let raf = 0;
    let last = performance.now();
    let T = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!reduced) T += dt;

      // ease the pointer
      const k = 1 - Math.pow(0.0004, dt);
      m.x += (m.tx - m.x) * k;
      m.y += (m.ty - m.y) * k;
      m.sx += (m.px - m.sx) * (1 - Math.pow(0.02, dt));
      m.sy += (m.py - m.sy) * (1 - Math.pow(0.02, dt));
      m.v *= Math.pow(0.05, dt);

      // moss follows the pointer a little (whole pixels, so it stays sharp)
      moss.style.transform = `translate3d(calc(-50% + ${Math.round(-m.sx * 16)}px), ${Math.round(-m.sy * 8)}px, 0)`;

      // vapor
      if (ctx && prog) {
        ctx.uniform2f(loc.uRes, gl.width, gl.height);
        ctx.uniform1f(loc.uT, T);
        ctx.uniform2f(loc.uM, m.live ? m.x : 0.5, m.live ? m.y : -1);
        ctx.uniform1f(loc.uV, m.v);
        ctx.drawArrays(ctx.TRIANGLES, 0, 3);
      }

      // pollen
      c2.clearRect(0, 0, W, H);
      c2.globalCompositeOperation = "lighter";
      for (const p of ambient) {
        p.x += (p.vx + Math.sin(T * 0.6 + p.life) * 4) * dt;
        p.y += p.vy * dt;
        if (p.y < -10) {
          p.y = H + 10;
          p.x = Math.random() * W;
        }
        const tw = 0.35 + 0.35 * Math.sin(T * (0.8 + p.hue) + p.life);
        c2.fillStyle = `rgba(238,246,226,${0.22 * tw + 0.08})`;
        c2.beginPath();
        c2.arc(p.x, p.y, p.r, 0, 6.2832);
        c2.fill();
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        if (p.life >= p.max) {
          parts.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.4, dt);
        p.vy = p.vy * Math.pow(0.5, dt) - 16 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const u = p.life / p.max;
        const a = Math.min(1, u * 8) * (1 - u);
        const g = c2.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
        g.addColorStop(0, `rgba(255,255,248,${0.85 * a})`);
        g.addColorStop(0.35, `rgba(214,236,190,${0.35 * a})`);
        g.addColorStop(1, "rgba(214,236,190,0)");
        c2.fillStyle = g;
        c2.beginPath();
        c2.arc(p.x, p.y, p.r * 4, 0, 6.2832);
        c2.fill();
      }
    };
    raf = requestAnimationFrame(draw);

    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("sy-burst", onBurst);
    };
  }, []);

  return (
    <div aria-hidden="true" className="ambient">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={mossRef} className="ambient-moss" src="/bg/moss.webp" alt="" width={2400} height={840} decoding="async" />
      <canvas ref={glRef} className="ambient-vapor" />
      <canvas ref={trailRef} className="ambient-trail" />
    </div>
  );
}
