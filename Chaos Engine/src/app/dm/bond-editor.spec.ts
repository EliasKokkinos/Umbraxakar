import { TestBed } from '@angular/core/testing';
import { GameStore } from '../data/game-store';
import { PERSISTENCE, memoryChosen } from '../data/persistence';
import { bondBetween, bondsOf } from '../engine/bonds';
import { RULES, SEED } from '../engine/testing';
import { BondEditor } from './bond-editor';

describe('BondEditor', () => {
  let store: GameStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BondEditor], providers: [{ provide: PERSISTENCE, useFactory: memoryChosen }] });
    store = TestBed.inject(GameStore);
    store.start(SEED, RULES, 5);
  });

  const mount = async (heroId = 'uruk') => {
    const f = TestBed.createComponent(BondEditor);
    f.componentRef.setInput('heroId', heroId);
    await f.whenStable();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;
  const set = (input: HTMLInputElement | HTMLSelectElement, value: string, event = 'change') => {
    input.value = value;
    input.dispatchEvent(new Event(event));
  };
  const bond = (groupId: string) => bondBetween(store.state()!, 'uruk', groupId, RULES);

  it('lists the hero’s bonds and edits each effect in place, undoably', async () => {
    const f = await mount();
    const rows = el(f).querySelectorAll('.bonds li');
    expect(rows).toHaveLength(bondsOf(store.state()!, 'uruk', RULES).length);
    const northern = [...rows].find((r) => r.textContent!.includes('Northern Host'))!;
    const [power, morale, losses] = northern.querySelectorAll('select');
    expect([power.value, morale.value, losses.value]).toEqual(['2', '-1', '1']);

    set(losses, '2');
    await f.whenStable();
    expect(bond('letheri-army-1')!.losses).toBe(2);
    expect(store.undoLabel()).toBe("Set Uruk's bond with Letheri Army: Northern Host");
    store.undo();
    expect(bond('letheri-army-1')!.losses).toBe(1);

    set(northern.querySelector<HTMLInputElement>('.reason')!, 'They have heard the stories.');
    await f.whenStable();
    expect(bond('letheri-army-1')!.reason).toBe('They have heard the stories.');
  });

  it('adds a bond only when it changes something and says why, and removes one', async () => {
    const f = await mount();
    const form = el(f).querySelector('form.add')!;
    const add = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const group = form.querySelector<HTMLSelectElement>('[formcontrolname="groupId"]')!;
    expect([...group.options].map((o) => o.value)).not.toContain('letheri-army-1');

    set(group, 'bridgeburners');
    set(form.querySelector<HTMLInputElement>('.reason')!, 'Sappers and a Marauder: nothing stands.', 'input');
    await f.whenStable();
    expect(add.disabled).toBe(true); // changes nothing yet
    set(form.querySelectorAll<HTMLSelectElement>('.effects select')[0], '4: 1'); // Power: -3..3, so +1 is the fifth option
    await f.whenStable();
    expect(add.disabled).toBe(false);
    add.click();
    await f.whenStable();
    expect(bond('bridgeburners')).toMatchObject({ power: 1, morale: 0, losses: 0 });

    const row = [...el(f).querySelectorAll('.bonds li')].find((r) => r.textContent!.includes('Bridgeburners'))!;
    row.querySelector<HTMLButtonElement>('.remove')!.click();
    await f.whenStable();
    expect(bond('bridgeburners')).toBeUndefined();
    el(f).querySelector<HTMLButtonElement>('.restore')!.click();
    expect(bondsOf(store.state()!, 'uruk', RULES)).toEqual(RULES.bonds['uruk']);
  });
});
