const el = () => document.getElementById('tooltip');

export function showTooltip(event, html) {
  const t = el();
  t.innerHTML = html;
  t.hidden = false;
  const pad = 14;
  const { innerWidth: w } = window;
  const rect = t.getBoundingClientRect();
  let x = event.clientX + pad;
  if (x + rect.width > w - 8) x = event.clientX - rect.width - pad;
  t.style.left = `${x}px`;
  t.style.top = `${event.clientY + pad}px`;
}

export function hideTooltip() {
  el().hidden = true;
}

/** A "?" help badge with an accessible explanation. */
export function helpBadge(text) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'help';
  b.textContent = '?';
  b.setAttribute('aria-label', text);
  b.addEventListener('mouseenter', (e) => showTooltip(e, text));
  b.addEventListener('focus', (e) => {
    const r = b.getBoundingClientRect();
    showTooltip({ clientX: r.right, clientY: r.bottom }, text);
  });
  b.addEventListener('mouseleave', hideTooltip);
  b.addEventListener('blur', hideTooltip);
  return b;
}
