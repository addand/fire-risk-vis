import { createIconArray } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

const INFLATION_TIP = {
  real: '<strong>實質購買力（預設）</strong><br>所有金額已扣掉歷年物價上漲（CPI），以「今天買得到多少東西」來算。<br><small>點一下可切換為未扣通膨的帳面金額</small>',
  nominal: '<strong>名目帳面金額</strong><br>未來存摺上看到的數字（未扣掉通膨縮水）。<br><small>點一下可切回「已扣通膨・今天物價」</small>',
};

/**
 * Sticky KPI strip, visible on every tab: success rate against the goal, the
 * monthly saving and spending that meet it, the median ruin age, the
 * real/nominal switch and a busy badge while the simulation runs.
 */
export function createKpiBar(root, controller) {
  let lastVm = null;
  let busy = false;
  let badge = null;

  const badgeText = (vm) => (busy ? '運算中…' : `${vm.modeLabel}・${vm.inputs.retireAge}歲退`);

  function render(vm) {
    lastVm = vm;
    const failOutOf100 = Math.round((1 - vm.successRate) * 100);
    const tolOutOf100 = Math.round((1 - vm.inputs.target) * 100);
    const met = vm.successRate >= vm.inputs.target;
    const req = vm.snapshot.required;
    const ruinAge = vm.snapshot.medianRuinAge;

    const iconWrap = document.createElement('div');
    iconWrap.className = 'kpi-icon';
    iconWrap.append(createIconArray({ failOutOf100, targetFailOutOf100: tolOutOf100, cell: 3.6, gap: 1 }));

    const items = [
      { label: `成功率（目標 ${Math.round(vm.inputs.target * 100)}%）`, value: `${(vm.successRate * 100).toFixed(1)}%`, tone: met ? 'goal' : 'ruin' },
      ...(req !== null ? [{ label: '達標每月要存', value: vm.money(req), tone: req <= vm.inputs.monthlySave ? 'goal' : 'ruin' }] : []),
      { label: '達標每月最多花', value: vm.money(vm.snapshot.maxSpending / 12), tone: null },
      {
        label: '若耗盡・中位年齡',
        value: ruinAge === null ? '全數撐過' : `${Number.isInteger(ruinAge) ? ruinAge : ruinAge.toFixed(1)} 歲`,
        tone: ruinAge === null ? 'goal' : null,
      },
    ];
    const metrics = document.createElement('div');
    metrics.className = 'kpi-metrics';
    for (const it of items) {
      const box = document.createElement('div');
      box.className = 'kpi-item';
      const sm = document.createElement('small');
      sm.textContent = it.label;
      const st = document.createElement('strong');
      if (it.tone) st.className = `tone-${it.tone}`;
      st.textContent = it.value;
      box.append(sm, st);
      metrics.append(box);
    }

    const isReal = vm.inputs.display !== 'nominal';
    const inflBtn = document.createElement('button');
    inflBtn.type = 'button';
    inflBtn.className = `kpi-infl${isReal ? '' : ' is-nominal'}`;
    inflBtn.textContent = isReal ? '已扣通膨・今天物價' : '未扣通膨・帳面金額';
    inflBtn.addEventListener('mouseenter', (e) => showTooltip(e, INFLATION_TIP[isReal ? 'real' : 'nominal']));
    inflBtn.addEventListener('mouseleave', hideTooltip);
    inflBtn.addEventListener('click', () => {
      hideTooltip();
      controller.update({ display: isReal ? 'nominal' : 'real' });
    });

    badge = document.createElement('span');
    badge.className = `kpi-mode${busy ? ' busy' : ''}`;
    badge.textContent = badgeText(vm);
    const badges = document.createElement('div');
    badges.className = 'kpi-badges';
    badges.append(inflBtn, badge);

    root.replaceChildren(iconWrap, metrics, badges);
  }

  return {
    update: render,
    setBusy(next) {
      busy = next;
      if (!badge || !lastVm) return;
      badge.classList.toggle('busy', busy);
      badge.textContent = badgeText(lastVm);
    },
  };
}
