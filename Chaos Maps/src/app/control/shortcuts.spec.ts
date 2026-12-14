import { describe, expect, it } from 'vitest';
import { KeyPress, commandFor, isControlTarget, isTypingTarget } from './shortcuts';

function press(key: string, extra: Partial<KeyPress> = {}): KeyPress {
  return { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, typing: false, onControl: false, ...extra };
}

describe('commandFor', () => {
  it('maps the table keys', () => {
    expect(commandFor(press('Enter'))).toBe('send');
    expect(commandFor(press('h'))).toBe('hold');
    expect(commandFor(press('B'))).toBe('black');
    expect(commandFor(press('r'))).toBe('turn-right');
    expect(commandFor(press('R', { shiftKey: true }))).toBe('turn-left');
    expect(commandFor(press('f'))).toBe('whole-map');
    expect(commandFor(press('g'))).toBe('grid');
    expect(commandFor(press('m'))).toBe('measure');
    expect(commandFor(press('/'))).toBe('search');
    expect(commandFor(press('x'))).toBeNull();
  });

  it('stays out of the way while the DM is typing, except for Escape', () => {
    expect(commandFor(press('b', { typing: true }))).toBeNull();
    expect(commandFor(press('Enter', { typing: true }))).toBeNull();
    expect(commandFor(press('Escape', { typing: true }))).toBe('escape');
  });

  it('lets a focused control keep Enter and the arrows', () => {
    expect(commandFor(press('Enter', { onControl: true }))).toBeNull();
    expect(commandFor(press('ArrowRight', { onControl: true }))).toBeNull();
    expect(commandFor(press('ArrowLeft', { onControl: true }))).toBeNull();
    // The single-letter keys still work from a focused button: they have no native job there.
    expect(commandFor(press('h', { onControl: true }))).toBe('hold');
  });

  it('steps and picks scenes from the page', () => {
    expect(commandFor(press('ArrowRight'))).toBe('next-scene');
    expect(commandFor(press('ArrowLeft'))).toBe('previous-scene');
    expect(commandFor(press('1'))).toEqual({ scene: 0 });
    expect(commandFor(press('9'))).toEqual({ scene: 8 });
    expect(commandFor(press('0'))).toBeNull();
    expect(commandFor(press('3', { typing: true }))).toBeNull();
  });

  it('leaves the browser its own modified keys', () => {
    expect(commandFor(press('r', { ctrlKey: true }))).toBeNull();
    expect(commandFor(press('f', { metaKey: true }))).toBeNull();
    expect(commandFor(press('h', { altKey: true }))).toBeNull();
  });
});

describe('commandFor in combat', () => {
  const fight = (key: string, extra: Partial<KeyPress> = {}) => commandFor(press(key, { combat: true, ...extra }));

  it('toggles combat from either mode', () => {
    expect(commandFor(press('c'))).toBe('combat');
    expect(fight('C')).toBe('combat');
    expect(fight('c', { typing: true })).toBeNull();
  });

  it('rolls with the number keys instead of preparing scenes', () => {
    expect(fight('1')).toEqual({ action: 0 });
    expect(fight('9')).toEqual({ action: 8 });
    expect(fight('0')).toBeNull();
  });

  it('runs the turn, advantage and the TV', () => {
    expect(fight('n')).toBe('next-turn');
    expect(fight('N', { shiftKey: true })).toBe('previous-turn');
    expect(fight('a')).toBe('advantage');
    expect(fight('d')).toBe('disadvantage');
    expect(fight('t')).toBe('show-roll');
  });

  it('keeps send, hold, black and escape, and rests the keys for the hidden monitor', () => {
    expect(fight('Enter')).toBe('send');
    expect(fight('h')).toBe('hold');
    expect(fight('b')).toBe('black');
    expect(fight('Escape')).toBe('escape');
    for (const key of ['r', 'f', 'g', 'm', '/', 'ArrowRight', 'ArrowLeft']) expect(fight(key)).toBeNull();
  });

  it('never rolls while the DM is typing a number', () => {
    expect(fight('3', { typing: true })).toBeNull();
    expect(fight('n', { typing: true })).toBeNull();
  });
});

describe('isControlTarget', () => {
  it('knows which elements answer Enter themselves', () => {
    for (const tag of ['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA']) {
      expect(isControlTarget(tag, false)).toBe(true);
    }
    expect(isControlTarget('BODY', false)).toBe(false);
    expect(isControlTarget('DIV', false)).toBe(false);
    expect(isControlTarget('DIV', true)).toBe(true);
  });
});

describe('isTypingTarget', () => {
  it('knows a text field from a slider', () => {
    expect(isTypingTarget('INPUT', 'search', false)).toBe(true);
    expect(isTypingTarget('INPUT', 'number', false)).toBe(true);
    expect(isTypingTarget('INPUT', 'range', false)).toBe(false);
    expect(isTypingTarget('INPUT', 'color', false)).toBe(false);
    expect(isTypingTarget('TEXTAREA', '', false)).toBe(true);
    expect(isTypingTarget('SELECT', '', false)).toBe(true);
    expect(isTypingTarget('BUTTON', 'button', false)).toBe(false);
    expect(isTypingTarget('DIV', '', true)).toBe(true);
  });
});
