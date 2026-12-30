// Ending: lifetime cash-flow Sankey (simple, no plugin). Left: where money came from; right: where it went.
import * as d3 from 'd3';
import { makeSvg } from './base.js';
import { wan } from '../shared/format.js';

const IN_LABELS = { assets: '退休時的資產', laborInsurance: '勞保年金', work: '打工收入', windfall: '意外之財', market: '市場賺到的', returns: '投資賺到的', borrowed: '借來的錢' };
const OUT_LABELS = {
  living: '日常生活', medical: '醫療', care: '照顧', kids: '兒女', travel: '旅行',
  scam: '被騙走的', loan: '還貸款', other: '其他', repaid: '還欠款', marketLoss: '市場賠掉的', remaining: '留下來的錢',
};

/** 標籤兩行字的高度。小的節點擠在一起時，把標籤往下推開，再用細線連回節點（Alex 2026-12-30：醫療、照顧、旅行疊在一起）。 */
const LABEL_H = 26;

/** list 已經有 y、hh；回傳每個標籤的中心 y（不重疊、不超出上下）。 */
export function dodgeLabels(list, height, gap = LABEL_H) {
  const ys = list.map((d) => d.y + d.hh / 2);
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
  const over = ys.length ? ys[ys.length - 1] - (height - gap / 2) : 0;
  if (over > 0) {
    ys[ys.length - 1] -= over;
    for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap);
  }
  return ys;
}

function items(obj, labels) {
  return Object.entries(obj || {})
    .filter(([, v]) => typeof v === 'number' && v > 0.5)
    .map(([k, v]) => ({ key: k, label: labels[k] || k, value: v }));
}

export function drawSankey(container, flows) {
  container.innerHTML = '';
  const left = items(flows?.in, IN_LABELS);
  const right = items(flows?.out, OUT_LABELS);
  const sumL = d3.sum(left, (d) => d.value);
  const sumR = d3.sum(right, (d) => d.value);
  // The engine's flows should balance (market gains in, remaining out). If they don't, show the gap
  // as a dashed band instead of silently stretching one side.
  const diff = sumL - sumR;
  const tol = Math.max(1, 0.01 * Math.max(sumL, sumR));
  if (diff > tol) right.push({ key: 'balance', label: '差額（未分類）', value: diff, balance: true });
  if (diff < -tol) left.push({ key: 'balance', label: '差額（未分類）', value: -diff, balance: true });
  const total = Math.max(d3.sum(left, (d) => d.value), d3.sum(right, (d) => d.value));
  const height = Math.max(220, (LABEL_H + 8) * Math.max(left.length, right.length) + 30);
  const { g, w, h } = makeSvg(container, { height, margin: { top: 10, right: 4, bottom: 10, left: 4 }, label: '一生金流：錢從哪裡來、花到哪裡去' });
  if (!total) return;
  const labelW = Math.min(110, w * 0.3);
  const nodeW = 10;
  const xL = labelW;
  const xR = w - labelW - nodeW;
  const xM = w / 2 - nodeW / 2;
  const pad = 8;
  const n = Math.max(left.length, right.length);
  const k = (h - pad * (n - 1)) / total;

  function stack(list) {
    let yy = (h - (d3.sum(list, (d) => d.value) * k + pad * (list.length - 1))) / 2;
    for (const d of list) {
      d.y = yy;
      d.hh = Math.max(1, d.value * k);
      yy += d.hh + pad;
    }
  }
  stack(left);
  stack(right);
  const midH = total * k;
  const midY = (h - midH) / 2;

  const link = (x0, y0, x1, y1) => {
    const xm = (x0 + x1) / 2;
    return `M${x0},${y0}C${xm},${y0} ${xm},${y1} ${x1},${y1}`;
  };
  let offL = midY;
  for (const d of left) {
    g.append('path').attr('class', `sk-link in${d.balance ? ' balance' : ''}`).attr('stroke-width', d.hh)
      .attr('d', link(xL + nodeW, d.y + d.hh / 2, xM, offL + d.hh / 2)).append('title').text(`${d.label} ${wan(d.value)}`);
    offL += d.hh;
  }
  let offR = midY;
  for (const d of right) {
    g.append('path').attr('class', `sk-link out out-${d.key}${d.balance ? ' balance' : ''}`).attr('stroke-width', d.hh)
      .attr('d', link(xM + nodeW, offR + d.hh / 2, xR, d.y + d.hh / 2)).append('title').text(`${d.label} ${wan(d.value)}`);
    offR += d.hh;
  }
  const node = (x, y, hh, cls) => g.append('rect').attr('class', `sk-node ${cls}`).attr('x', x).attr('y', y).attr('width', nodeW).attr('height', hh);
  const labelAt = (list) => {
    const ys = dodgeLabels(list, h);
    list.forEach((d, i) => (d.ly = ys[i]));
  };
  labelAt(left);
  labelAt(right);
  const label = (d, x, anchor, side) => {
    const c = d.y + d.hh / 2;
    if (Math.abs(d.ly - c) > 2) {
      const x0 = side === 'left' ? xL : xR + nodeW;
      g.append('line').attr('class', 'sk-leader').attr('x1', x0).attr('y1', c).attr('x2', x + (side === 'left' ? 2 : -2)).attr('y2', d.ly);
    }
    const t = g.append('text').attr('class', 'sk-label').attr('x', x).attr('y', d.ly).attr('text-anchor', anchor).attr('data-key', d.key);
    t.append('tspan').attr('x', x).attr('dy', '-0.2em').text(d.label);
    t.append('tspan').attr('class', 'sk-value').attr('x', x).attr('dy', '1.1em').text(wan(d.value));
  };
  for (const d of left) {
    node(xL, d.y, d.hh, 'in');
    label(d, xL - 4, 'end', 'left');
  }
  node(xM, midY, midH, 'mid');
  for (const d of right) {
    node(xR, d.y, d.hh, `out out-${d.key}`);
    label(d, xR + nodeW + 4, 'start', 'right');
  }
}
