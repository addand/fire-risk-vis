/**
 * The 版本 A／版本 B switch in the top bar. Labels stay neutral (never
 * "original" / "new"). With a locked link (?view=A or ?view=B) the switch is
 * not drawn and only the assigned version's badge shows, so a participant
 * cannot change versions during the tasks.
 *
 * @param root     the slot in the top bar
 * @param initial  { version: 'A'|'B', locked: boolean } (adapters/state/versionState.js)
 * @param onChange (version) => void, called on load and on every switch
 */
export function createVersionSwitch(root, { version, locked }, onChange) {
  let current = version;
  let sync = () => {};
  root.replaceChildren();
  root.classList.add('version-switch');

  if (locked) {
    const badge = document.createElement('span');
    badge.className = 'version-badge';
    badge.textContent = `版本 ${current}`;
    root.append(badge);
  } else {
    const group = document.createElement('div');
    group.className = 'segs';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '切換版本');
    const buttons = ['A', 'B'].map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg';
      b.dataset.version = v;
      b.textContent = `版本 ${v}`;
      b.addEventListener('click', () => set(v));
      group.append(b);
      return b;
    });
    root.append(group);
    sync = () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.version === current)));
  }

  function set(v) {
    if (locked) return;
    current = v;
    sync();
    onChange(current);
  }

  sync();
  onChange(current);
  return { get: () => current, locked };
}
