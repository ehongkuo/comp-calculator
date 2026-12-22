import { useEffect, useState } from "react";
import { between, type Flow } from "./flow";

/** What's drawn: a flow, and the values that fill the diagram's height and the longest bar. */
export type Picture = { flow: Flow; tallest: number; longest: number };

const LENGTH = 250;

/** Moves from one picture to the next when asked to. Otherwise the newest picture shows right away. */
export function useMotion(target: Picture) {
  const [from, setFrom] = useState<Picture | null>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!from) return;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / LENGTH));
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
      else setFrom(null);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from]);

  const mix = (a: number, b: number) => a + (b - a) * progress;
  const picture = from
    ? {
        flow: between(from.flow, target.flow, progress),
        tallest: mix(from.tallest, target.tallest),
        longest: mix(from.longest, target.longest),
      }
    : target;
  const animate = (start = picture) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return;
    setFrom(start);
    setProgress(0);
  };
  return { picture, animate, stop: () => setFrom(null) };
}
