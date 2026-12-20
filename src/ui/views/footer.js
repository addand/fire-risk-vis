/** Page footer from vm.footer (footer presenter): disclaimer, data sources and assumed rules. */
export function renderFooter(root, vm) {
  const f = vm.footer;
  const p = (cls, ...parts) => {
    const el = document.createElement('p');
    if (cls) el.className = cls;
    el.append(...parts);
    return el;
  };
  const strong = document.createElement('strong');
  strong.textContent = f.disclaimer;
  const lines = [p('disclaimer', strong, f.disclaimerMore), p(null, f.data)];
  if (f.rules) lines.push(p(null, f.rules));
  if (f.forward) lines.push(p(null, f.forward));
  root.replaceChildren(...lines);
}
