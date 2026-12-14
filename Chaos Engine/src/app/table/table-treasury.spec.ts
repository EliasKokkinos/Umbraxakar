import { bars, reckoning } from './table-treasury';

describe('the Treasury on the TV', () => {
  it('draws every line on one scale, the widest filling its row, and an unpaid line as such', () => {
    const b = bars([
      { name: 'Harbour dues', kind: 'income', delta: 3000, paid: true },
      { name: 'Siege engines', kind: 'upkeep', delta: -1500, paid: true },
      { name: 'Spies', kind: 'wage', delta: 0, paid: false },
    ]);
    expect(b.map((x) => x.width)).toEqual([100, 50, 0]);
    expect(b.map((x) => x.amount)).toEqual(['+3,000', '\u22121,500', 'Unpaid']);
    expect(b.map((x) => x.income)).toEqual([true, false, false]);
  });

  it('says in one line where the books are heading', () => {
    expect(reckoning({ net: 2000, runway: null })).toBe('The books gain 2,000 gp a turn.');
    expect(reckoning({ net: 0, runway: null })).toBe('Nothing comes in or goes out each turn.');
    expect(reckoning({ net: -500, runway: 3 })).toBe('The books lose 500 gp a turn: paid in full for 3 more turns.');
    expect(reckoning({ net: -500, runway: 1 })).toContain('for 1 more turn.');
    expect(reckoning({ net: -500, runway: 0 })).toContain('cannot cover next turn');
    expect(reckoning({ net: -500, runway: null })).toContain('and the coffers hold');
  });
});
