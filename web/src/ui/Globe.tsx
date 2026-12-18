import { useEffect, useRef, useState } from "react";
import mesh from "virtual:stelline-mesh";
import type { Country, Pair } from "../app/selection";
import { center, dot, rad, turn, vector } from "./rotation";

// Daylight halftone: ink dots sized by light over land, a fine haze grid over the ocean.
const ink = "#1c2b33",
  haze = "rgba(120, 140, 158, 0.5)",
  blue = "#0064e0",
  slate = "#5d6c7b";
// Halftone cells keep a constant on-screen size: 7.5 CSS px on large globes, 6 px on small ones.
const R = 318,
  light = [-0.45, 0.55, 0.7].map((v) => v / Math.hypot(-0.45, 0.55, 0.7));
const bits = Uint8Array.from(atob(mesh.land), (c) => c.charCodeAt(0));
function land(p: number[]) {
  const lat = Math.asin(Math.max(-1, Math.min(1, p[1]))) / rad,
    lon = Math.atan2(p[0], p[2]) / rad;
  const bit =
    Math.min(179, Math.floor(90 - lat)) * 360 +
    ((Math.floor(lon + 180) % 360) + 360) % 360;
  return (bits[bit >> 3] >> (7 - (bit & 7))) & 1;
}
const home = center(-25, 18);
const point = (country: Country) => vector(country.lon, country.lat);
const keys: Record<string, [number, number, number]> = {
  arrowup: [-1, 0, 0],
  arrowdown: [1, 0, 0],
  arrowleft: [0, -1, 0],
  arrowright: [0, 1, 0],
  q: [0, 0, 1],
  e: [0, 0, -1],
};
// Visit each halftone cell on the visible hemisphere with its world point and surface normal.
// This runs for thousands of cells per frame, so p and n are reused: visitors must not keep them.
function cells(
  view: number[][],
  cell: number,
  visit: (x: number, y: number, p: number[], n: number[]) => void,
) {
  const p = [0, 0, 0],
    n = [0, 0, 0];
  for (let y = -R + cell / 2; y < R; y += cell)
    for (let x = -R + cell / 2; x < R; x += cell) {
      const nx = x / R,
        ny = -y / R,
        q = nx * nx + ny * ny;
      if (q >= 1) continue;
      const nz = Math.sqrt(1 - q);
      for (let i = 0; i < 3; i++)
        p[i] = nx * view[0][i] + ny * view[1][i] + nz * view[2][i];
      n[0] = nx;
      n[1] = ny;
      n[2] = nz;
      visit(x, y, p, n);
    }
}
function fallback() {
  let paths = "";
  cells(home, 7.6, (x, y, p) => {
    if (land(p))
      paths += `M${(100 + (99 * x) / R).toFixed(1)} ${(100 + (99 * y) / R).toFixed(1)}h.1`;
  });
  return (
    <svg viewBox="0 0 200 200" aria-label="World map" role="img">
      <path stroke={ink} strokeWidth="1.6" strokeLinecap="round" d={paths} />
    </svg>
  );
}

export default function Globe({
  pair,
  share,
  onFailure,
}: {
  onFailure: (failed: boolean) => void;
  pair?: Pair;
  share?: string | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const reporter = pair?.reporter,
    partner = pair?.partner;
  const currentShare = useRef(share);
  const update = useRef(() => {});
  useEffect(() => {
    currentShare.current = share;
    update.current();
  }, [share]);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) {
      setFailed(true);
      onFailure(true);
      return;
    }
    const initial =
      partner && reporter
        ? center(
            (partner.lon + reporter.lon) / 2,
            (partner.lat + reporter.lat) / 2,
          )
        : home;
    let view = initial;
    let pending = 0;
    let live = true;
    const render = () => {
      pending = 0;
      const width = el.clientWidth;
      if (!width) return;
      const size = Math.round(width * Math.min(devicePixelRatio, 2));
      if (el.width !== size) {
        el.width = size;
        el.height = size;
      }
      ctx.setTransform(size / 636, 0, 0, size / 636, size / 2, size / 2);
      ctx.clearRect(-R, -R, 636, 636);
      const project = (p: number[]) => [
        R * dot(view[0], p),
        -R * dot(view[1], p),
        dot(view[2], p),
      ];
      const circle = (x: number, y: number, r: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      };
      const ground = new Path2D(),
        sea = new Path2D(),
        cell = ((width >= 700 ? 7.5 : 6) * 636) / width;
      cells(view, cell, (x, y, p, n) => {
        if (land(p)) {
          const lit = Math.max(0, dot(n, light));
          const r = cell * 0.5 * (0.32 + 0.62 * lit);
          ground.moveTo(x + r, y);
          ground.arc(x, y, r, 0, Math.PI * 2);
        } else {
          const r = cell * 0.13 * (0.6 + 0.4 * n[2]);
          sea.moveTo(x + r, y);
          sea.arc(x, y, r, 0, Math.PI * 2);
        }
      });
      ctx.fillStyle = haze;
      ctx.fill(sea);
      ctx.globalAlpha = partner ? 0.42 : 1;
      ctx.fillStyle = ink;
      ctx.fill(ground);
      ctx.globalAlpha = 1;
      if (!partner || !reporter) return;
      const from = point(partner),
        to = point(reporter);
      const [x, y, z] = project(from),
        [u, v, w] = project(to);
      const share = currentShare.current;
      const active = share != null;
      const route = active ? blue : slate;
      // Marks and labels keep a constant on-screen size: px is one CSS pixel in globe units.
      const px = 636 / width;
      const near = (a: number, b: number, c: number, d: number, gap: number) =>
        Math.hypot(a - c, b - d) < gap * px;
      // The route follows the great circle, raised slightly off the surface, so it turns
      // rigidly with the land. Halftone dots grow towards the reporter and scale with the
      // selected share. A chevron badge shows direction. Hidden dots drop out one by one.
      const angle = Math.acos(Math.max(-1, Math.min(1, dot(from, to))));
      if (active && angle > 0.01) {
        const along = (t: number) => {
          const s = Math.sin(angle),
            a = Math.sin((1 - t) * angle) / s,
            b = Math.sin(t * angle) / s,
            lift =
              1 + 0.1 * Math.min(1, angle / (60 * rad)) * Math.sin(Math.PI * t);
          return [0, 1, 2].map((i) => (from[i] * a + to[i] * b) * lift);
        };
        const weight = 0.75 + Math.min(Number(share), 30) / 30;
        // Place the badge near the reporter, stepping back until it clears both pins.
        // Routes too short on screen go without one: the caption still names the direction.
        let a = 0,
          b = 0,
          d = 0,
          e = 0,
          badge = false;
        for (let t = 0.8; t >= 0.35 && !badge; t -= 0.05) {
          const [p, q, c] = project(along(t - 0.02)),
            [m, n, f] = project(along(t + 0.02));
          const cx = (p + m) / 2,
            cy = (q + n) / 2;
          if (c <= 0 || f <= 0) continue;
          if (near(cx, cy, x, y, 36) || near(cx, cy, u, v, 36)) continue;
          [a, b, d, e, badge] = [p, q, m, n, true];
        }
        const steps = Math.max(10, Math.ceil(angle / (2.2 * rad)));
        ctx.fillStyle = route;
        ctx.beginPath();
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          const [g, h, k] = project(along(t));
          if (k <= 0) continue;
          if (z > 0 && near(g, h, x, y, 13)) continue;
          if (w > 0 && near(g, h, u, v, 13)) continue;
          if (badge && near(g, h, (a + d) / 2, (b + e) / 2, 17)) continue;
          const r = (1.7 + 1.1 * t) * weight * px;
          ctx.moveTo(g + r, h);
          ctx.arc(g, h, r, 0, Math.PI * 2);
        }
        ctx.fill();
        if (badge) {
          ctx.save();
          ctx.translate((a + d) / 2, (b + e) / 2);
          circle(0, 0, 11 * px, "#fff");
          ctx.lineWidth = px;
          ctx.strokeStyle = "rgba(28, 43, 51, 0.16)";
          ctx.stroke();
          ctx.rotate(Math.atan2(e - b, d - a));
          ctx.beginPath();
          ctx.moveTo(-2.5 * px, -4.5 * px);
          ctx.lineTo(2.5 * px, 0);
          ctx.lineTo(-2.5 * px, 4.5 * px);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.strokeStyle = route;
          ctx.lineWidth = 2.2 * px;
          ctx.stroke();
          ctx.restore();
        }
      }
      const pin = (a: number, b: number) => {
        circle(a, b, 7.5 * px, "#fff");
        circle(a, b, 4.5 * px, route);
      };
      // Labels are white pills above or below their pin, away from the route, inside the disc.
      const label = (a: number, b: number, name: string, above: boolean) => {
        ctx.font = `600 ${14 * px}px Figtree, system-ui, sans-serif`;
        const h = 26 * px,
          wide = ctx.measureText(name).width + 20 * px,
          left = Math.max(-R + 4 * px, Math.min(R - 4 * px - wide, a - wide / 2)),
          top = above ? b - 12 * px - h : b + 12 * px;
        ctx.beginPath();
        ctx.roundRect(left, top, wide, h, h / 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = px;
        ctx.strokeStyle = "rgba(28, 43, 51, 0.16)";
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(name, left + wide / 2, top + h / 2 + px);
      };
      if (z > 0) pin(x, y);
      if (w > 0) pin(u, v);
      if (z > 0) label(x, y, partner.name, y < v);
      if (w > 0) label(u, v, reporter.name, v <= y);
    };
    // A late callback (such as fonts.ready) must not paint a stale pair onto a reused canvas.
    const redraw = () => {
      if (live && !pending) pending = requestAnimationFrame(render);
    };
    update.current = redraw;
    const observer = new ResizeObserver(redraw);
    observer.observe(el);
    // Labels use Figtree: draw again once the theme's font has arrived.
    document.fonts?.ready.then(redraw);
    let drag: PointerEvent | null = null;
    el.onpointerdown = (e) => {
      if (!drag && e.button === 0) {
        el.setPointerCapture(e.pointerId);
        drag = e;
      }
    };
    el.onpointermove = (e) => {
      if (drag?.pointerId !== e.pointerId) return;
      const scale = Math.PI / el.clientWidth;
      view = turn(
        view,
        (e.clientY - drag.clientY) * scale,
        (e.clientX - drag.clientX) * scale,
      );
      drag = e;
      redraw();
    };
    el.onlostpointercapture =
      el.onpointercancel =
      el.onpointerup =
        (e) => {
          if (drag?.pointerId === e.pointerId) drag = null;
        };
    el.onkeydown = (e) => {
      const step = keys[e.key.toLowerCase()];
      if (e.key === "Home") view = initial;
      else if (step)
        view = turn(
          view,
          step[0] * 10 * rad,
          step[1] * 10 * rad,
          step[2] * 10 * rad,
        );
      else return;
      e.preventDefault();
      redraw();
    };
    redraw();
    return () => {
      live = false;
      observer.disconnect();
      cancelAnimationFrame(pending);
      update.current = () => {};
      el.onpointerdown =
        el.onpointermove =
        el.onpointerup =
        el.onpointercancel =
        el.onlostpointercapture =
        el.onkeydown =
          null;
    };
  }, [partner, reporter, onFailure]);
  return (
    <div className="globe">
      {failed ? (
        fallback()
      ) : (
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="Globe. Drag in any direction or use arrow keys. Q and E roll. Home resets."
        />
      )}
    </div>
  );
}
