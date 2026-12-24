import { describe, it, expect } from 'vitest';
import { tailLensSelection } from '../../src/adapters/presenters/chartViewModels.js';

const tailVM = {
  tail: [
    { pathIndex: 4, values: [3, 2, 0], ruinAge: 57, label: '最差情況' },
    { pathIndex: 9, values: [3, 2, 1], ruinAge: null, label: '第 2 差的情況' },
  ],
};
const fanPaths = Array.from({ length: 20 }, (_, i) => ({ id: i, values: [3, 4, 5], ruinAge: i === 12 ? 56 : null }));

describe('V2 tail lens follows a path selected in another chart', () => {
  it('returns nothing when no path is selected', () => {
    expect(tailLensSelection(tailVM, fanPaths, null)).toBeNull();
  });

  it('labels a selected tail path by its rank', () => {
    const s = tailLensSelection(tailVM, fanPaths, 4);
    expect(s.inTail).toBe(true);
    expect(s.label).toContain('路徑 #5');
    expect(s.label).toContain('最差情況');
  });

  it('draws a selected path that is not among the worst paths', () => {
    const s = tailLensSelection(tailVM, fanPaths, 16);
    expect(s.inTail).toBe(false);
    expect(s.values).toEqual([3, 4, 5]);
    expect(s.label).toContain('路徑 #17');
    expect(s.label).toContain('撐過全期');
    expect(s.label).toContain('不在最差 2 條內');
  });

  it('keeps the ruin age of an outside path', () => {
    const s = tailLensSelection(tailVM, fanPaths, 12);
    expect(s.ruinAge).toBe(56);
    expect(s.label).toContain('56 歲耗盡');
  });
});
