/** Does something once the page has nothing else to do. Safari doesn't say when that is, so there it's a moment later. */
export function whenIdle(work: () => void) {
  if (!("requestIdleCallback" in window)) {
    const wait = setTimeout(work, 200);
    return () => clearTimeout(wait);
  }
  const wait = requestIdleCallback(work, { timeout: 2000 });
  return () => cancelIdleCallback(wait);
}
