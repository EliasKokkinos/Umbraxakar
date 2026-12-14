import { TURNS, Turn, localFraction, resolveOrientation, screenFrame, turnedSize } from './turn';

/** Where the point (fx, fy) of a w × h element lands on screen once turned: the forward map. */
function onScreen(rect: { left: number; top: number; width: number; height: number }, fx: number, fy: number, turn: Turn) {
  const { left, top, width, height } = rect;
  switch (turn) {
    case 90:
      return { x: left + width - fy * width, y: top + fx * height };
    case 180:
      return { x: left + width - fx * width, y: top + height - fy * height };
    case 270:
      return { x: left + fy * width, y: top + height - fx * height };
    default:
      return { x: left + fx * width, y: top + fy * height };
  }
}

describe('the turned TV picture', () => {
  it('swaps width and height for a quarter turn', () => {
    expect(turnedSize(1920, 1080, 0)).toEqual({ width: 1920, height: 1080 });
    expect(turnedSize(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
    expect(turnedSize(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
    expect(turnedSize(1920, 1080, 270)).toEqual({ width: 1080, height: 1920 });
  });

  it('takes portrait on Auto when turned a quarter, and keeps a chosen layout', () => {
    expect(resolveOrientation('auto', 1920, 1080, 0)).toBe('landscape');
    expect(resolveOrientation('auto', 1920, 1080, 90)).toBe('portrait');
    expect(resolveOrientation('auto', 1920, 1080, 180)).toBe('landscape');
    expect(resolveOrientation('auto', 1080, 1920, 0)).toBe('portrait');
    expect(resolveOrientation('landscape', 1920, 1080, 270)).toBe('landscape');
    expect(resolveOrientation('portrait', 1920, 1080, 0)).toBe('portrait');
  });

  it('fills the screen at every turn when the layout matches its shape', () => {
    expect(screenFrame(1920, 1080, 0, 'landscape')).toMatchObject({ width: 1920, height: 1080, letterboxed: false });
    expect(screenFrame(1920, 1080, 90, 'portrait')).toMatchObject({
      width: 1080,
      height: 1920,
      transform: 'translate(1920px, 0px) rotate(90deg) translate(0px, 0px)',
    });
    expect(screenFrame(1920, 1080, 180, 'landscape').transform).toBe('translate(1920px, 1080px) rotate(180deg) translate(0px, 0px)');
    expect(screenFrame(1920, 1080, 270, 'portrait').transform).toBe('translate(0px, 1080px) rotate(270deg) translate(0px, 0px)');
  });

  it('stands a layout of the other shape between bars, centred', () => {
    // Upright landscape screen, portrait layout: 9:16 across the full height.
    const p = screenFrame(1920, 1080, 0, 'portrait');
    expect(p).toMatchObject({ width: 607.5, height: 1080, letterboxed: true });
    expect(p.transform).toBe('translate(0px, 0px) rotate(0deg) translate(656.25px, 0px)');
    // Turned a quarter (a portrait box), landscape layout: 16:9 across the full width.
    const l = screenFrame(1920, 1080, 90, 'landscape');
    expect(l).toMatchObject({ width: 1080, height: 607.5, letterboxed: true });
    expect(l.transform).toBe('translate(1920px, 0px) rotate(90deg) translate(0px, 656.25px)');
  });

  it('maps a pointer back to the same point of the map at every turn', () => {
    // A board of 1000 × 500 in the picture; turned a quarter it stands 500 wide and 1000 tall on screen.
    for (const turn of TURNS) {
      const size = turnedSize(1000, 500, turn);
      const rect = { left: 40, top: 30, ...size };
      for (const [fx, fy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [0.25, 0.8],
      ]) {
        const p = onScreen(rect, fx, fy, turn);
        const back = localFraction(rect, p.x, p.y, turn);
        expect(back.x).toBeCloseTo(fx, 9);
        expect(back.y).toBeCloseTo(fy, 9);
      }
    }
  });

  it('agrees with the turn the CSS applies: the picture\'s top left lands where the transform puts it', () => {
    // At a quarter right, the picture's own top left is the screen's top right.
    const rect = { left: 0, top: 0, width: 1080, height: 1920 };
    expect(localFraction(rect, 1080, 0, 90)).toEqual({ x: 0, y: 0 });
    // Upside down, it is the screen's bottom right; a quarter left, the bottom left.
    expect(localFraction({ left: 0, top: 0, width: 1920, height: 1080 }, 1920, 1080, 180)).toEqual({ x: 0, y: 0 });
    expect(localFraction(rect, 0, 1920, 270)).toEqual({ x: 0, y: 0 });
  });
});
