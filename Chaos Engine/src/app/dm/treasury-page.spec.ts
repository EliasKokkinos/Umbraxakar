import { TestBed } from '@angular/core/testing';
import { GameStore } from '../data/game-store';
import { PERSISTENCE, memoryChosen } from '../data/persistence';
import { facilityValue } from '../engine/castle';
import { RULES, SEED } from '../engine/testing';
import { TreasuryPage } from './treasury-page';

describe('TreasuryPage', () => {
  let store: GameStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: PERSISTENCE, useFactory: memoryChosen }] });
    store = TestBed.inject(GameStore);
    store.start(SEED, RULES, 5);
  });

  it('hires a retainer whose work raises a castle number while paid, and says so', async () => {
    const f = TestBed.createComponent(TreasuryPage);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const slots = () => facilityValue(store.state()!, RULES, 'healers-hall', 'healSlots');
    const before = slots();

    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Hire')!.click();
    await f.whenStable();
    const form = el.querySelector('.line-form') as HTMLFormElement;
    (form.querySelector('[name=name]') as HTMLInputElement).value = 'A healer';
    (form.querySelector('[name=amount]') as HTMLInputElement).value = '1500';
    (form.querySelector('[name=boostOn]') as HTMLSelectElement).value = 'healers-hall:healSlots';
    form.dispatchEvent(new Event('submit'));
    await f.whenStable();

    expect(store.state()!.castle.ledger[0]).toMatchObject({ kind: 'wage', name: 'A healer', boost: { facilityId: 'healers-hall', key: 'healSlots', delta: 1 } });
    expect(slots()).toBe(before + 1);
    expect(el.textContent).toContain("while paid, Healers' Hall: healing slots +1");

    // Edited back to nothing, the boost goes.
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Edit')!.click();
    await f.whenStable();
    const edit = el.querySelector('.line-form') as HTMLFormElement;
    expect((edit.querySelector('[name=boostOn]') as HTMLSelectElement).value).toBe('healers-hall:healSlots');
    (edit.querySelector('[name=boostOn]') as HTMLSelectElement).value = '';
    edit.dispatchEvent(new Event('submit'));
    await f.whenStable();
    expect(store.state()!.castle.ledger[0].boost).toBeUndefined();
    expect(slots()).toBe(before);
  });
});
