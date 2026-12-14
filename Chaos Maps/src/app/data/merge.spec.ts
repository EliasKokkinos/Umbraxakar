import { describe, expect, it } from 'vitest';
import { mergeDocs, same } from './merge';

const m = (id: string, extra: object = {}) => ({ id, name: id, ...extra });

describe('mergeDocs', () => {
  it('takes the side that changed', () => {
    expect(mergeDocs([1], [1], [2])).toEqual([2]);
    expect(mergeDocs([1], [3], [1])).toEqual([3]);
    expect(mergeDocs('a', 'b', 'c')).toBe('b');
  });

  it('keeps a monster the bridge added while the app edited another', () => {
    const base = { monsters: [m('a'), m('b')], party: [] };
    const mine = { monsters: [m('a', { ac: 15 }), m('b')], party: [] };
    const theirs = { monsters: [m('a'), m('b'), m('c')], party: [] };
    expect(mergeDocs(base, mine, theirs)).toEqual({ monsters: [m('a', { ac: 15 }), m('b'), m('c')], party: [] });
  });

  it('keeps both sides additions, theirs first', () => {
    expect(mergeDocs([m('a')], [m('a'), m('x')], [m('a'), m('y')])).toEqual([m('a'), m('y'), m('x')]);
  });

  it('honours a delete on either side when the other left the item alone', () => {
    expect(mergeDocs([m('a'), m('b')], [m('a')], [m('a'), m('b'), m('c')])).toEqual([m('a'), m('c')]);
    expect(mergeDocs([m('a'), m('b')], [m('a'), m('b'), m('x')], [m('b')])).toEqual([m('b'), m('x')]);
  });

  it('merges inside an item field by field, mine winning a true clash', () => {
    const base = [m('s', { notes: 'n', date: '1' })];
    const mine = [m('s', { notes: 'mine', date: '1' })];
    const theirs = [m('s', { notes: 'theirs', date: '2' })];
    expect(mergeDocs(base, mine, theirs)).toEqual([m('s', { notes: 'mine', date: '2' })]);
  });

  it('merges keyed objects like the presets', () => {
    const base = { k1: { size: 50 } };
    const mine = { k1: { size: 50 }, k2: { size: 40 } };
    const theirs = { k3: { size: 30 } };
    expect(mergeDocs(base, mine, theirs)).toEqual({ k3: { size: 30 }, k2: { size: 40 } });
  });

  it('starts from nothing when there was no base', () => {
    expect(mergeDocs(null, [m('a')], [m('b')])).toEqual([m('b'), m('a')]);
  });
});

describe('same', () => {
  it('ignores key order and undefined keys', () => {
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
  });
});
