import { Button } from "@astryxdesign/core/Button";
import { useEffect, useState, useRef } from "react";
import type { Selection } from "./selection";

export function Timeline({
  s,
  move,
}: {
  s: Selection;
  move: (year: number, replace: boolean) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const advance = useRef(move);
  advance.current = move;
  useEffect(() => {
    if (!playing) return;
    const pause = () => setPlaying(false);
    const manual = (event: Event) => {
      if (!control.current?.contains(event.target as Node)) pause();
    };
    const hidden = () => {
      if (document.hidden) pause();
    };
    if (s.year >= s.end || document.hidden) {
      pause();
      return;
    }
    const timer = window.setTimeout(() => {
      if (document.hidden) {
        pause();
        return;
      }
      advance.current(s.year + 1, true);
      if (s.year + 1 >= s.end) pause();
    }, 1200);
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("pointerdown", manual, true);
    document.addEventListener("keydown", manual, true);
    document.addEventListener("click", manual, true);
    window.addEventListener("popstate", pause);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("pointerdown", manual, true);
      document.removeEventListener("keydown", manual, true);
      document.removeEventListener("click", manual, true);
      window.removeEventListener("popstate", pause);
    };
  }, [playing, s.year, s.end]);
  return (
    <div className="cursor timeline">
      <div ref={control}>
        <Button
          label={playing ? "Pause" : "Play"}
          size="sm"
          isDisabled={s.start === s.end}
          onClick={() => {
            if (!playing && s.year === s.end) move(s.start, false);
            setPlaying(!playing);
          }}
        />
      </div>
      <label htmlFor="year">Year</label>
      <input
        id="year"
        type="range"
        min={s.start}
        max={s.end}
        value={s.year}
        onChange={(e) => {
          setPlaying(false);
          move(Number(e.target.value), false);
        }}
      />
      <output htmlFor="year">{s.year}</output>
    </div>
  );
}
