/**
 * The control screen's keyboard shortcuts, as a pure function of a key press.
 *
 * The DM has one hand on the laptop and is looking at the table. The keys that matter most —
 * send, hold, black — are single letters with no modifier, and they never fire while the DM
 * is typing into a field.
 *
 * Enter sends only from the page itself. On a focused button, link, field or select it does
 * that control's own job, as a keyboard user expects; the arrow keys likewise belong to a
 * focused slider. Clicking a map in the library leaves focus on the list, so the library
 * hands focus back to the page after opening a map (see the control screen).
 */

export type Command =
  | 'send'
  | 'hold'
  | 'black'
  | 'turn-right'
  | 'turn-left'
  | 'whole-map'
  | 'grid'
  | 'measure'
  | 'escape'
  | 'search'
  | 'next-scene'
  | 'previous-scene'
  | { scene: number };

export interface KeyPress {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** The DM is typing: a text field, a select, a textarea, an editable region. */
  typing: boolean;
  /** Focus is on a control with its own Enter or arrow behaviour: a button, link, input. */
  onControl: boolean;
}

/** Input types that take keystrokes as text. A slider or a colour well does not. */
const TEXT_INPUTS = new Set(['text', 'search', 'number', 'email', 'url', 'tel', 'password', '']);

/** Whether a focused element is one the DM types into. */
export function isTypingTarget(tag: string, type: string, editable: boolean): boolean {
  if (editable) return true;
  const t = tag.toLowerCase();
  if (t === 'textarea' || t === 'select') return true;
  return t === 'input' && TEXT_INPUTS.has(type.toLowerCase());
}

/** Whether a focused element answers Enter or the arrow keys itself. */
export function isControlTarget(tag: string, editable: boolean): boolean {
  if (editable) return true;
  return ['button', 'a', 'input', 'select', 'textarea', 'summary'].includes(tag.toLowerCase());
}

export function commandFor(press: KeyPress): Command | null {
  if (press.key === 'Escape') return 'escape';
  if (press.typing || press.ctrlKey || press.metaKey || press.altKey) return null;
  if (press.key === 'Enter') return press.onControl ? null : 'send';
  if (press.key === 'ArrowRight') return press.onControl ? null : 'next-scene';
  if (press.key === 'ArrowLeft') return press.onControl ? null : 'previous-scene';
  if (/^[1-9]$/.test(press.key)) return { scene: Number(press.key) - 1 };
  switch (press.key.toLowerCase()) {
    case 'h':
      return 'hold';
    case 'b':
      return 'black';
    case 'r':
      return press.shiftKey ? 'turn-left' : 'turn-right';
    case 'f':
      return 'whole-map';
    case 'g':
      return 'grid';
    case 'm':
      return 'measure';
    case '/':
      return 'search';
    default:
      return null;
  }
}

/** The bottom bar: every shortcut the screen answers to, in the order a DM reaches for them. */
export const SHORTCUT_BAR: ReadonlyArray<{ keys: readonly string[]; label: string }> = [
  { keys: ['Enter'], label: 'send' },
  { keys: ['B'], label: 'black' },
  { keys: ['H'], label: 'hold' },
  { keys: ['←', '→'], label: 'scenes' },
  { keys: ['1', '9'], label: 'prepare scene' },
  { keys: ['R'], label: 'turn' },
  { keys: ['Shift', 'R'], label: 'turn back' },
  { keys: ['F'], label: 'whole map' },
  { keys: ['G'], label: 'grid' },
  { keys: ['M'], label: 'measure' },
  { keys: ['Esc'], label: 'clear overlay' },
  { keys: ['/'], label: 'search' },
];
