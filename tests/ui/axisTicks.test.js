import { describe, it, expect } from 'vitest';
import * as d3 from 'd3';
import { pruneOverlappingTicks } from '../../src/ui/views/common.js';

function fakeAxis(ticks) {
  const nodes = ticks.map(({ x, text, width }) => {
    const styles = new Map();
    const textNode = {
      textContent: text,
      getComputedTextLength: () => width,
      getAttribute: () => null,
      style: { setProperty: (k, v) => styles.set(k, v) },
      _styles: styles,
    };
    return {
      getAttribute: (k) => (k === 'transform' ? `translate(${x},0)` : null),
      querySelectorAll: (sel) => (sel === 'text' ? [textNode] : []),
      _text: textNode,
    };
  });
  const root = { querySelectorAll: (sel) => (sel === '.tick' ? nodes : []) };
  return { axisG: d3.select(root), nodes };
}

describe('pruneOverlappingTicks', () => {
  it('hides colliding interior X-axis labels while keeping well-spaced ones visible', () => {
    const { axisG, nodes } = fakeAxis([
      { x: 0, text: '0', width: 12 },
      { x: 26, text: '10.0億', width: 38 },
      { x: 52, text: '20.0億', width: 38 },
      { x: 78, text: '30.0億', width: 38 },
      { x: 104, text: '40.0億', width: 38 },
    ]);

    pruneOverlappingTicks(axisG, 8);

    const visible = nodes
      .filter((n) => n._text._styles.get('display') !== 'none')
      .map((n) => n._text.textContent);
    expect(visible).toEqual(['0', '20.0億', '40.0億']);
  });

  it('keeps all labels when spacing is ample', () => {
    const { axisG, nodes } = fakeAxis([
      { x: 0, text: '60%', width: 24 },
      { x: 55, text: '80%', width: 24 },
      { x: 110, text: '100%', width: 30 },
    ]);

    pruneOverlappingTicks(axisG, 8);

    const visible = nodes
      .filter((n) => n._text._styles.get('display') !== 'none')
      .map((n) => n._text.textContent);
    expect(visible).toEqual(['60%', '80%', '100%']);
  });
});
