/** V0: headline sentences. */
export function renderSummary(root, vm) {
  root.innerHTML = '';
  for (const line of vm.summary.lines) {
    const p = document.createElement('p');
    for (const seg of line) {
      const node = seg.strong ? document.createElement('strong') : document.createElement('span');
      if (seg.tone) node.className = `tone-${seg.tone}`;
      node.textContent = seg.text;
      p.append(node);
    }
    root.append(p);
  }
  const c = document.createElement('p');
  c.className = 'caveat';
  c.textContent = vm.summary.caveat;
  root.append(c);
}
