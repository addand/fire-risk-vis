const el = () => document.getElementById('tooltip');

/** Text that comes from the person or a shared link (e.g. their own event names), made safe to put in tooltip HTML. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

/**
 * Shows the tooltip. `html` is markup written by this site; anything the
 * person typed or a link carried must go through escapeHtml first.
 */
export function showTooltip(event, html) {
  const t = el();
  t.innerHTML = html;
  t.hidden = false;
  t.style.left = '0px';
  t.style.top = '0px';
  const pad = 14;
  const edge = 8;
  const { innerWidth: w, innerHeight: h } = window;
  const rect = t.getBoundingClientRect();
  let x = event.clientX + pad;
  if (x + rect.width > w - edge) x = event.clientX - rect.width - pad;
  // on a phone neither side may fit: keep the whole box on screen
  x = Math.max(edge, Math.min(x, w - rect.width - edge));
  let y = event.clientY + pad;
  if (y + rect.height > h - edge) y = Math.max(edge, (event.anchorTop ?? event.clientY) - rect.height - pad);
  t.style.left = `${x}px`;
  t.style.top = `${y}px`;
}

// the box is fixed to the screen, so a scroll would leave it over unrelated content
if (typeof window !== 'undefined') window.addEventListener('scroll', () => hideTooltip(), { passive: true, capture: true });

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
    showTooltip({ clientX: r.left, clientY: r.bottom, anchorTop: r.top }, text);
  });
  b.addEventListener('mouseleave', hideTooltip);
  b.addEventListener('blur', hideTooltip);
  return b;
}
