import { useEffect, useRef, useState } from "react";
import mesh from "virtual:atlas-mesh";
import type { Country, Pair } from "../app/selection";
import { center, dot, rad, turn, vector } from "./rotation";

const dots = mesh.dots.map(([x, y]) => vector(x / 1000, y / 1000));
const nodes = mesh.nodes.map(([x, y]) => vector(x / 1000, y / 1000));
const home = center(-57, 12);
const point = (country: Country) => vector(country.lon, country.lat);
const keys: Record<string, [number, number, number]> = {
  arrowup: [-1, 0, 0],
  arrowdown: [1, 0, 0],
  arrowleft: [0, -1, 0],
  arrowright: [0, 1, 0],
  q: [0, 0, 1],
  e: [0, 0, -1],
};
function fallback() {
  const paths = dots
    .map((p) =>
      dot(home[2], p) > 0
        ? `M${(100 + 99 * dot(home[0], p)).toFixed(1)} ${(100 - 99 * dot(home[1], p)).toFixed(1)}h.1`
        : "",
    )
    .join("");
  return (
    <svg viewBox="0 0 200 200" aria-label="World map" role="img">
      <path stroke="#dbeaff" strokeWidth=".5" strokeLinecap="round" d={paths} />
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
    const render = () => {
      pending = 0;
      const width = el.clientWidth;
      if (!width) return;
      const size = Math.round(width * Math.min(devicePixelRatio, 2));
      if (el.width !== size) {
        el.width = size;
        el.height = size;
      }
      const R = 318;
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
      const anchors = partner ? [] : nodes.map(project);
      if (!partner) {
        ctx.beginPath();
        for (const [i, j] of mesh.edges) {
          const a = anchors[i],
            b = anchors[j];
          if (a[2] > 0 && b[2] > 0) {
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
          }
        }
        ctx.lineWidth = 0.65;
        ctx.strokeStyle = "rgba(174,207,245,.31)";
        ctx.stroke();
      }
      for (let i = 0; i < dots.length; i++) {
        const [x, y, z] = project(dots[i]);
        if (z <= 0) continue;
        const alpha = mesh.dots[i][2] / 255;
        ctx.globalAlpha = (0.48 + 0.51 * alpha) * (partner ? 0.64 : 1);
        circle(x, y, (0.75 + alpha * 0.55) * (0.6 + 0.4 * z), "#dae9fc");
      }
      ctx.globalAlpha = 1;
      for (const [x, y, z] of anchors) if (z > 0) circle(x, y, 1.44, "#f7f6f2");
      if (!partner || !reporter) return;
      const [x, y, z] = project(point(partner)),
        [u, v, w] = project(point(reporter));
      const active = currentShare.current != null;
      const ink = active ? "#99ceff" : "#c0ccda";
      if (z > 0 && w > 0 && active) {
        const dx = u - x,
          dy = v - y;
        const cx = (u + x) / 2 + dy * 0.26,
          cy = (v + y) / 2 - dx * 0.26;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3 + Number(currentShare.current) * 0.22;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(cx, cy, u, v);
        ctx.stroke();
        ctx.save();
        ctx.translate((x + u + 2 * cx) / 4, (y + v + 2 * cy) / 4);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-9, 11);
        ctx.lineTo(-9, -11);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.restore();
      }
      const pin = (a: number, b: number, name: string, offset: number) => {
        circle(a, b, 11, "#08101e");
        circle(a, b, 7, ink);
        ctx.font = "bold 23px system-ui";
        ctx.textAlign = "center";
        ctx.lineWidth = 6;
        ctx.strokeStyle = "#07101d";
        ctx.strokeText(name, a, b + offset);
        ctx.fillStyle = "#fff";
        ctx.fillText(name, a, b + offset);
      };
      if (z > 0) pin(x, y, partner.name, 38);
      if (w > 0) pin(u, v, reporter.name, -22);
    };
    const redraw = () => {
      if (!pending) pending = requestAnimationFrame(render);
    };
    update.current = redraw;
    const observer = new ResizeObserver(redraw);
    observer.observe(el);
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
