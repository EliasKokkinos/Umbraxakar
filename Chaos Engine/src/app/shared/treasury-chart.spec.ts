import { CHART, TV_CHART, niceStep, tvChart, shortGold, treasuryChart } from './treasury-chart';

describe('the Treasury chart', () => {
  it('picks tidy gridline steps and short labels', () => {
    expect(niceStep(60000)).toBe(20000);
    expect(niceStep(7000)).toBe(2500);
    expect(niceStep(0)).toBe(1);
    expect(shortGold(150000)).toBe('150k');
    expect(shortGold(172500)).toBe('172.5k');
    expect(shortGold(800)).toBe('800');
  });

  it('runs the past solid to now and the projection dashed from now, with its range', () => {
    const c = treasuryChart(
      [
        { turn: 1, treasury: 200000 },
        { turn: 2, treasury: 171200 },
      ],
      [
        { turn: 3, treasury: 175850, low: 173450, high: 175850 },
        { turn: 4, treasury: 181500, low: 176700, high: 181500 },
      ],
    );
    expect(c.past.map((p) => p.x)).toEqual([CHART.left, CHART.left + (CHART.right - CHART.left) / 3]);
    expect(c.future[1].x).toBe(CHART.right);
    expect(c.futureLine.split(' ')[0]).toBe(c.pastLine.split(' ')[1]);
    expect(c.turns.map((t) => t.label)).toEqual(['1', '2, now', '3', '4']);
    expect(c.future[0].label).toBe('Start of turn 3, projected: 175,850 gp (173,450 to 175,850)');
    expect(c.endLabel!.text).toBe('181,500 by turn 4');
    // Every point sits inside the plot, and the gridlines cover them.
    for (const p of [...c.past, ...c.future]) {
      expect(p.y).toBeGreaterThanOrEqual(CHART.top);
      expect(p.y).toBeLessThanOrEqual(CHART.bottom);
    }
  });

  it('draws a flat line at the first turn with empty books', () => {
    const c = treasuryChart([{ turn: 1, treasury: 200000 }], [{ turn: 2, treasury: 200000, low: 200000, high: 200000 }]);
    expect(c.past[0].y).toBe(c.future[0].y);
    expect(c.ticks.length).toBeGreaterThan(1);
    expect(c.summary).toContain('200,000');
    expect(c.nowLabel).toMatchObject({ anchor: 'start', text: '200,000 now' });
  });

  it('thins the turn labels on a long campaign but always names now', () => {
    const history = Array.from({ length: 40 }, (_, i) => ({ turn: i + 1, treasury: 100000 + i * 1000 }));
    const c = treasuryChart(history, [{ turn: 41, treasury: 141000, low: 141000, high: 141000 }]);
    expect(c.turns.length).toBeLessThanOrEqual(15);
    expect(c.turns.some((t) => t.label === '40, now')).toBe(true);
  });
});

describe('treasuryChart on the TV frame', () => {
  it('draws inside the TV frame and names fewer turns', () => {
    const history = Array.from({ length: 20 }, (_, i) => ({ turn: i + 1, treasury: 100000 + i * 1000 }));
    const c = treasuryChart(history, [{ turn: 21, treasury: 120000, low: 118000, high: 121000 }], TV_CHART);
    expect(tvChart(5000).height).toBe(900);
    expect(tvChart(100).height).toBe(360);
    expect(c.past[0].x).toBe(TV_CHART.left);
    expect(c.future[0].x).toBe(TV_CHART.right);
    expect(c.turns.length).toBeLessThanOrEqual(TV_CHART.turnLabels + 1);
    for (const p of [...c.past, ...c.future]) {
      expect(p.y).toBeGreaterThanOrEqual(TV_CHART.top);
      expect(p.y).toBeLessThanOrEqual(TV_CHART.bottom);
    }
  });
});
