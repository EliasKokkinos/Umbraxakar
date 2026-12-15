import { TestBed } from '@angular/core/testing';
import { TableCouncil } from '../engine/table-council';
import { TvRoundTable, returnsText, standing } from './table-round-table';

const COUNCIL: TableCouncil = {
  perTurn: 2,
  inHand: {
    id: 'envoy',
    title: 'An envoy at the gate',
    from: 'Ancora',
    text: 'An envoy asks for help.',
    deadline: 3,
    aside: false,
    settled: true,
    courses: [
      { id: 'pay', voice: 'Coin', speaker: 'Tehol Beddict', title: 'Pay them off', pitch: 'Gold settles it.', gold: 5000, away: [], turns: 0, expect: 'Settled at once', chosen: false },
      { id: 'scout', voice: 'Whispers', speaker: 'Ancora', title: 'Follow them home', pitch: 'Learn who sent them.', gold: 0, away: ['Korlat'], turns: 2, expect: 'Back in two turns', chosen: true },
    ],
  },
  matters: [
    { id: 'envoy', title: 'An envoy at the gate', from: 'Ancora', deadline: 3, aside: false, settled: true },
    { id: 'debt', title: 'The coffers run low', from: 'Tehol Beddict', deadline: 2, aside: true, settled: false },
  ],
  underway: [{ matter: 'An envoy at the gate', course: 'Follow them home', voice: 'Whispers', returnsIn: 2, away: ['Korlat'] }],
  settled: [{ matter: 'A festival', course: 'Hold it', text: 'A fine night.' }],
};

describe('TvRoundTable', () => {
  const mount = async (council: TableCouncil, portrait = false) => {
    const f = TestBed.createComponent(TvRoundTable);
    f.componentRef.setInput('council', council);
    f.componentRef.setInput('turn', 2);
    f.componentRef.setInput('day', 4);
    f.componentRef.setInput('portrait', portrait);
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  };

  it('puts the matter before the table, each course with its price, the chosen one marked', async () => {
    const el = await mount(COUNCIL);
    expect(el.querySelector('.matter-head h2')!.textContent).toBe('An envoy at the gate');
    const courses = el.querySelectorAll('.course');
    expect(courses).toHaveLength(2);
    expect(courses[0].textContent).toContain('Tehol Beddict');
    expect(courses[0].textContent).toContain('5,000 gp');
    expect(courses[0].textContent).toContain('Back at the end of this turn');
    expect(courses[0].classList).toContain('passed');
    expect(courses[1].classList).toContain('chosen');
    expect(courses[1].textContent).toContain('Chosen');
    expect(courses[1].textContent).toContain('Korlat');
    expect(el.querySelector('.docket')!.textContent).toContain('Set aside until next turn');
    expect(el.querySelector('[aria-label=Underway]')!.textContent).toContain('Back in 2 turns');
    expect(el.querySelector('[aria-label="Settled last turn"]')!.textContent).toContain('A fine night.');
    expect(el.querySelectorAll('button')).toHaveLength(0);
  });

  it('waits quietly with no matter in hand, and lays out in portrait', async () => {
    const el = await mount({ ...COUNCIL, inHand: null }, true);
    expect(el.classList).toContain('portrait');
    expect(el.querySelector('.quiet')!.textContent).toContain('The table gathers');
    const none = await mount({ ...COUNCIL, inHand: null, matters: [], underway: [], settled: [] });
    expect(none.querySelector('.docket')).toBeNull();
    expect(none.textContent).toContain('No matter before the table');
    expect(none.textContent).toContain('Nothing is out.');
  });

  it('says when a course returns and where a matter stands', () => {
    expect([0, 1, 3].map(returnsText)).toEqual(['Back at the end of this turn', 'Back at the end of next turn', 'Back in 3 turns']);
    expect(standing({ aside: false, settled: false, deadline: 2 }, 2)).toBe('Decide this turn');
    expect(standing({ aside: false, settled: false, deadline: 5 }, 2)).toBe('Decide by turn 5');
    expect(standing({ aside: false, settled: false, deadline: null }, 2)).toBe('It can wait');
  });
});
