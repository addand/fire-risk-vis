const DEFAULT_MSG = '拖曳「報酬順序風險」可四圖連動刷選；移到路徑上可高光比對。';

/**
 * Status bar of the 2×2 linked workbench: says which paths are selected
 * (a brushed group or one path) and offers to clear the selection.
 */
export function createCmvBar({ bar, status, clear }, highlight) {
  let fan = null;

  function show(pathId = null) {
    const grp = highlight.group;
    const p = pathId !== null ? fan?.paths?.[pathId] : null;
    if (grp) {
      status.textContent = `已連動篩選：${grp.label}`;
    } else if (p) {
      status.textContent = `單一路徑連動：${p.startYear ? `${p.startYear} 年退休` : `路徑 #${p.id + 1}`}（${p.ruinAge ? `${p.ruinAge} 歲耗盡` : '撐過全期'}）`;
    } else {
      status.textContent = DEFAULT_MSG;
    }
    status.title = status.textContent;
    const selected = Boolean(grp || p);
    bar.classList.toggle('has-selection', selected);
    clear.hidden = !selected;
  }

  highlight.onGroup(() => show());
  highlight.on((id) => show(id));
  clear?.addEventListener('click', () => {
    highlight.setGroup(null);
    highlight.set(null);
  });

  return {
    /** A new result: forget the selection. */
    update(vm) {
      fan = vm.fan;
      highlight.setGroup(null, { silent: true });
      show(null);
    },
  };
}
