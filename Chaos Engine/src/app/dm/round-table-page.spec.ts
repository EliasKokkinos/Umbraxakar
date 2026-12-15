import { TestBed } from '@angular/core/testing';
import { GameStore } from '../data/game-store';
import { PERSISTENCE, memoryChosen } from '../data/persistence';
import { bringMatter } from '../engine/council';
import { GameState, Rules } from '../engine/game-state';
import { COUNCIL_RULES, SEED } from '../engine/testing';
import { TableHost } from '../data/table-sync';
import { RoundTablePage, conditionText } from './round-table-page';

describe('RoundTablePage', () => {
  let store: GameStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: PERSISTENCE, useFactory: memoryChosen }] });
    store = TestBed.inject(GameStore);
    store.start(SEED, COUNCIL_RULES, 5);
  });

  const mount = async () => {
    const f = TestBed.createComponent(RoundTablePage);
    await f.whenStable();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement as HTMLElement;
  const button = (root: Element, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
  const section = (f: { nativeElement: HTMLElement }, label: string) => el(f).querySelector(`[aria-label="${label}"]`)!;

  it('shows the deck: what is ready, and the rest with why not, drafts included', async () => {
    const f = await mount();
    expect(section(f, 'At the table').textContent).toContain('No matter at the table');
    expect(section(f, 'Ready to bring').textContent).toContain('An envoy at the gate');
    const rest = el(f).querySelector('.deck')!.textContent!;
    expect(rest).toContain('A draft awaiting your approval');
    expect(rest).toContain('Comes on turn 3');
    expect(rest).toContain('When the coffers fall below 50,000 gp');
    expect(rest).toContain('Only when another matter brings it');
  });

  it('brings a matter and shows every course with what it really does', async () => {
    const f = await mount();
    button(section(f, 'Ready to bring'), 'Bring').click();
    await f.whenStable();
    expect(store.undoLabel()).toBe('Bring An envoy at the gate to the table');
    expect(section(f, 'At the table').textContent).toContain('Decide by turn 2');

    const matter = el(f).querySelector('.matter')!;
    expect(matter.textContent).toContain('SECRET-MATTER-NOTE');
    expect(matter.querySelector('.lapse')!.textContent).toContain('Lapses at the reckoning of turn 2 if not settled');
    expect(matter.querySelector('.lapse')!.textContent).toContain('Morale −1 for everyone tagged human');
    const courses = matter.querySelectorAll('.course');
    expect(courses).toHaveLength(2);
    expect(courses[0].textContent).toContain('Coin');
    expect(courses[0].textContent).toContain('5,000 gp');
    expect(courses[0].textContent).toContain('1,000 gp into the coffers');
    expect(courses[0].textContent).not.toContain('d20');
    expect(courses[1].textContent).toContain('d20 + 1 against DC 12: 50%');
    expect(courses[1].textContent).toContain('On 11 or more');
    expect(courses[1].textContent).toContain('Brings The truth of the envoy, next turn');
    expect((courses[1].querySelector('select') as HTMLSelectElement).value).toBe('korlat');
  });

  it('settles on a course, sending someone else if the DM says so, then lists it underway', async () => {
    store.act('Bring', (s, r) => bringMatterFor(s, r));
    const f = await mount();
    const scout = el(f).querySelectorAll('.course')[1];
    const select = scout.querySelector('select') as HTMLSelectElement;
    select.value = 'malazan-legion-1';
    select.dispatchEvent(new Event('change'));
    await f.whenStable();
    button(scout, 'Settle on this course').click();
    await f.whenStable();
    expect(store.undoLabel()).toBe('Settle An envoy at the gate: Follow them home');
    expect(store.state()!.council.underway[0].occupied).toEqual(['malazan-legion-1']);
    const underway = section(f, 'Underway').textContent!;
    expect(underway).toContain('Follow them home');
    expect(underway).toContain('Returns at the reckoning of turn 3');
    expect(underway).toContain('50% to succeed');
    expect(underway).toContain('Malazan First Legion away');
  });

  it('will not settle a course the coffers cannot pay', async () => {
    store.act('Bring', (s, r) => bringMatterFor(s, r));
    store.act('Empty', (s) => ({ ok: true, state: { ...s, castle: { ...s.castle, treasury: 10 } } }));
    const f = await mount();
    const pay = el(f).querySelectorAll('.course')[0];
    expect(button(pay, 'Settle on this course').disabled).toBe(true);
    expect(pay.textContent).toContain('The coffers hold less than 5,000 gp');
  });

  it('sets a matter aside, and settles on a course of the DM\'s own', async () => {
    store.act('Bring', (s, r) => bringMatterFor(s, r));
    const f = await mount();
    button(el(f), 'Set aside this turn').click();
    await f.whenStable();
    expect(section(f, 'At the table').textContent).toContain('Set aside this turn');
    expect(el(f).querySelector('.own')).toBeNull();
    button(el(f), 'Take it up again').click();
    await f.whenStable();

    const form = el(f).querySelector('.own form') as HTMLFormElement;
    (form.querySelector('[name=title]') as HTMLInputElement).value = 'Marry the envoy';
    form.dispatchEvent(new Event('submit'));
    await f.whenStable();
    expect(store.state()!.council.underway[0]).toMatchObject({ courseId: null, title: 'Marry the envoy' });
  });

  it('says a condition plainly', () => {
    expect(conditionText({ kind: 'portalCorruption', atLeast: 4, regionId: 'lether' }, (id) => id)).toBe('When a portal in lether reaches corruption 4');
    expect(conditionText({ kind: 'settled', matterId: 'envoy' }, () => 'The envoy')).toBe('When The envoy is settled');
  });
});

const bringMatterFor = (s: GameState, r: Rules) => bringMatter(s, 'envoy', r);

describe('RoundTablePage and the TV', () => {
  it('puts the matter in hand on the TV once it is at the table, and takes the TV back when the DM leaves', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: PERSISTENCE, useFactory: memoryChosen }] });
    const store = TestBed.inject(GameStore);
    store.start(SEED, COUNCIL_RULES, 5);
    const host = TestBed.inject(TableHost);
    const f = TestBed.createComponent(RoundTablePage);
    await f.whenStable();
    expect(host.view()!.council).toMatchObject({ inHand: null, matters: [] });
    expect((f.nativeElement as HTMLElement).textContent).toContain('The TV shows the Round Table, no matter in hand');

    store.act('Bring', (s, r) => bringMatter(s, 'envoy', r));
    await f.whenStable();
    expect(host.view()!.council!.inHand!.title).toBe('An envoy at the gate');
    expect((f.nativeElement as HTMLElement).textContent).toContain('The TV shows An envoy at the gate');

    f.destroy();
    expect(host.view()!.council).toBeNull();
  });
});
