import { TestBed } from '@angular/core/testing';
import { GameStore } from '../data/game-store';
import { PERSISTENCE, memoryChosen } from '../data/persistence';
import { RULES, SEED } from '../engine/testing';
import { ResourceLedger } from './resource-ledger';

describe('ResourceLedger', () => {
  let store: GameStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ResourceLedger], providers: [{ provide: PERSISTENCE, useFactory: memoryChosen }] });
    store = TestBed.inject(GameStore);
    store.start(SEED, RULES, 5);
  });

  const mount = async () => {
    const f = TestBed.createComponent(ResourceLedger);
    await f.whenStable();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;
  const names = (section: Element) => [...section.querySelectorAll(':scope > ul > li > .row .name')].map((n) => n.textContent!.trim());

  it('lists groups apart from heroes, each with its own count', async () => {
    const f = await mount();
    const [groups, heroes] = el(f).querySelectorAll('section.kind');
    expect(groups.classList).toContain('groups');
    expect(heroes.classList).toContain('heroes');
    const kindOf = (name: string) => store.state()!.resources.find((r) => r.name === name)!.kind;
    expect(names(groups).every((n) => kindOf(n) === 'group')).toBe(true);
    expect(names(heroes).every((n) => kindOf(n) !== 'group')).toBe(true);
    expect(groups.querySelector('.kind-head .count')!.textContent!.trim()).toBe(String(store.state()!.resources.filter((r) => r.kind === 'group').length));
    // Each block keeps the bands of where they stand.
    expect([...groups.querySelectorAll('.band')].map((b) => b.firstChild!.textContent!.trim())).toContain('At the castle');
  });

  it('keeps a hero riding with a group under that group, and says so in the heroes block', async () => {
    store.attach('karsa-orlong', 'bridgeburners');
    const f = await mount();
    const [groups, heroes] = el(f).querySelectorAll('section.kind');
    expect(names(heroes)).not.toContain('Karsa Orlong');
    expect(groups.querySelector('.attached')!.textContent).toContain('Karsa Orlong');
    expect(heroes.querySelector('.aside')!.textContent).toContain('One more rides with a group');
  });
});
