/**
 * Tiny event hub for cross-view linking.
 * - one path: hover in V2/V3/V6 → V1 draws it
 * - a group of paths: brushing in V6 → V1 draws them and V3 adds their failure curve
 */
export function createHighlight() {
  const fns = new Set();
  const groupFns = new Set();
  let current = null;
  let group = null;
  return {
    on: (fn) => fns.add(fn),
    set: (pathId) => {
      if (pathId === current) return;
      current = pathId;
      fns.forEach((fn) => fn(pathId));
    },
    onGroup: (fn) => groupFns.add(fn),
    /** @param {{ids:Set<number>, label:string}|null} g */
    setGroup: (g, { silent = false } = {}) => {
      group = g;
      if (!silent) groupFns.forEach((fn) => fn(g));
    },
    get group() {
      return group;
    },
  };
}
