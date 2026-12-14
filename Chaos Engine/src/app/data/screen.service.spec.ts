import { TestBed } from '@angular/core/testing';
import { LAYOUT_KEY, ScreenService, TURN_KEY } from './screen.service';

describe('ScreenService', () => {
  beforeEach(() => localStorage.clear());
  const make = () => TestBed.inject(ScreenService);

  it('starts upright with every view on Auto', () => {
    const s = make();
    expect(s.turn()).toBe(0);
    expect(s.layouts()).toEqual({ field: 'auto', table: 'auto', treasury: 'auto' });
  });

  it('remembers the turn and each view\'s layout in this browser', () => {
    const s = make();
    s.setTurn(90);
    s.setLayout('treasury', 'portrait');
    expect(localStorage.getItem(TURN_KEY)).toBe('90');
    expect(localStorage.getItem(LAYOUT_KEY + 'treasury')).toBe('portrait');

    TestBed.resetTestingModule();
    const again = make();
    expect(again.turn()).toBe(90);
    expect(again.layouts().treasury).toBe('portrait');
    expect(again.layouts().field).toBe('auto');
  });

  it('ignores what it cannot read', () => {
    localStorage.setItem(TURN_KEY, '45');
    localStorage.setItem(LAYOUT_KEY + 'field', 'sideways');
    const s = make();
    expect(s.turn()).toBe(0);
    expect(s.layouts().field).toBe('auto');
  });

  it('lays a view out by the turned screen\'s shape on Auto', () => {
    const s = make();
    s.viewport.set({ width: 1920, height: 1080 });
    expect(s.orientation('field')).toBe('landscape');
    s.setTurn(270);
    expect(s.orientation('field')).toBe('portrait');
    expect(s.frame('field')).toMatchObject({ width: 1080, height: 1920, letterboxed: false });
    s.setLayout('field', 'landscape');
    expect(s.frame('field').letterboxed).toBe(true);
  });
});
