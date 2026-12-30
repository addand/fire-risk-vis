// URL parameters per SPEC §10.

const SPEEDS = new Set(['1', '2', '4', 'max']);
const BOT_NAMES = new Set(['random', 'frugal', 'enjoy', 'neutral']);

export function randomSeed() {
  // UI-only randomness: picking a seed for a new world. The engine never uses Math.random.
  return Math.floor(Math.random() * 2147483647) + 1;
}

export function readParams(search = location.search) {
  const q = new URLSearchParams(search);
  const seedRaw = q.get('seed');
  const seedNum = seedRaw !== null && /^-?\d+$/.test(seedRaw.trim()) ? Number(seedRaw) : null;
  const speedRaw = q.get('speed');
  const autoplayRaw = q.get('autoplay');
  const autoplay = autoplayRaw && BOT_NAMES.has(autoplayRaw) ? autoplayRaw : null;
  return {
    seed: seedNum,
    seedGiven: seedNum !== null,
    entry: q.get('entry') === 'random' ? 'random' : 'form',
    entryExplicit: q.has('entry'),
    speed: speedRaw && SPEEDS.has(speedRaw) ? (speedRaw === 'max' ? 'max' : Number(speedRaw)) : 1,
    autoplay,
    test: q.get('test') === '1' || !!autoplay,
  };
}

/** Write the seed back into the address bar without reloading. */
export function writeSeed(seed) {
  try {
    const url = new URL(location.href);
    url.searchParams.set('seed', String(seed));
    history.replaceState(history.state, '', url.toString());
  } catch {
    /* non-browser env */
  }
}
