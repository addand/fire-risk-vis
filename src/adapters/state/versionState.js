/**
 * Adapter: which version of the chart the page shows, read from the query
 * string (the hash keeps the plan's inputs).
 *
 *   (no parameter)  version B, with the 版本 A／版本 B switch visible
 *   ?view=A         version A only, switch hidden (user-study task link)
 *   ?view=B         version B only, switch hidden (user-study task link)
 *
 * `?v=A` is accepted as a short form. Anything else falls back to the
 * default, so an odd link never hides both versions.
 */
export const VERSIONS = Object.freeze(['A', 'B']);
export const DEFAULT_VERSION = 'B';

export function decodeVersion(search) {
  const params = new URLSearchParams(String(search ?? '').replace(/^\?/, ''));
  const raw = (params.get('view') ?? params.get('v') ?? '').trim().toUpperCase();
  if (VERSIONS.includes(raw)) return { version: raw, locked: true };
  return { version: DEFAULT_VERSION, locked: false };
}

/** The query string for a locked link to `version`, keeping the other parameters. */
export function lockedSearch(search, version) {
  const params = new URLSearchParams(String(search ?? '').replace(/^\?/, ''));
  params.delete('v');
  params.set('view', version);
  return `?${params.toString()}`;
}
