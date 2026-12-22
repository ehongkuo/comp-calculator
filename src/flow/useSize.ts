import { useLayoutEffect, useRef, useState } from "react";

/** An element's width, and how much larger than normal the person's text is. Null until it's on the page. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ width: number; text: number } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const text = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      setSize((was) => (was?.width === width && was.text === text ? was : { width, text }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
