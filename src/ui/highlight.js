/** Tiny event hub for cross-view hover linking (V2/V6 → V1). */
export function createHighlight() {
  const fns = new Set();
  return {
    on: (fn) => fns.add(fn),
    set: (pathId) => fns.forEach((fn) => fn(pathId)),
  };
}
