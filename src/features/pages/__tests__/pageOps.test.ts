import { describe, it, expect } from 'vitest';
import {
  computeBookmarkGroups,
  computeDeletedIndices,
  computeDuplicatedIndices,
  computeEveryNGroups,
  computeReorderedIndices,
  parsePageRanges,
} from '../pageOps';

describe('pageOps helpers', () => {
  it('reorders page indices accurately', () => {
    expect(computeReorderedIndices(5, 0, 3)).toEqual([1, 2, 3, 0, 4]);
    expect(computeReorderedIndices(5, 4, 1)).toEqual([0, 4, 1, 2, 3]);
    expect(computeReorderedIndices(5, 2, 2)).toEqual([0, 1, 2, 3, 4]);
  });

  it('deletes and duplicates selected pages', () => {
    expect(computeDeletedIndices(4, [1, 3])).toEqual([0, 2]);
    expect(computeDuplicatedIndices(3, [1])).toEqual([0, 1, 1, 2]);
  });

  it('parses page ranges and every-N splits', () => {
    expect(parsePageRanges('1-2, 4, 5-6', 6)).toEqual([[0, 1], [3], [4, 5]]);
    expect(computeEveryNGroups(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
  });

  it('groups pages by top-level outline bookmarks', () => {
    const groups = computeBookmarkGroups(6, [
      { title: 'Ch 1', pageIndex: 1, items: [] },
      { title: 'Ch 2', pageIndex: 4, items: [] },
    ]);
    expect(groups).toEqual([[0], [1, 2, 3], [4, 5]]);
  });
});
