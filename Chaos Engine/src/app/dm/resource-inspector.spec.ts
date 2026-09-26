import { TestBed } from '@angular/core/testing';
import { GameStore } from '../data/game-store';
import { PERSISTENCE, memoryChosen } from '../data/persistence';
import { RULES, SEED } from '../engine/testing';
import { ResourceInspector } from './resource-inspector';

describe('ResourceInspector bonds', () => {
  let store: GameStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ResourceInspector], providers: [{ provide: PERSISTENCE, useFactory: memoryChosen }] });
    store = TestBed.inject(GameStore);
    store.start(SEED, RULES, 5);
  });

  const mount = async (id: string) => {
    const f = TestBed.createComponent(ResourceInspector);
    f.componentRef.setInput('resourceId', id);
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  };

  it('gives a hero their bond editor', async () => {
    const el = await mount('uruk');
    expect(el.querySelectorAll('ce-bond-editor .bonds li').length).toBeGreaterThan(0);
  });

  it('shows a group every hero bonded to it, and what attaching would mean', async () => {
    const el = await mount('bluerose-1');
    expect(el.querySelector('.bond-list')!.textContent).toContain('Korlat');
    const hero = await mount('uruk');
    const option = [...hero.querySelectorAll('option')].find((o) => o.textContent!.includes('Northern Host'))!;
    expect(option.textContent).toContain('Power +2, Morale −1 a turn, More losses');
  });
});
