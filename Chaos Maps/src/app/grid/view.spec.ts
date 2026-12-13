import { describe, expect, it } from 'vitest';
import {
  FILL_SCREEN,
  WHOLE_MAP,
  coverage,
  customFrame,
  describeFrame,
  fillScale,
  fitScale,
  framePlacement,
  inverseTurn,
  normaliseFrame,
  normaliseTurn,
  panFrame,
  resolveFrame,
  sameFrame,
  suggestTurn,
  turnBy,
  turnVector,
  turnedSize,
  zoomFrame,
} from './view';

// A tall cathedral on a 1080p TV: the case quarter turns exist for.
const tall = { width: 2000, height: 3200 };
const tv = { width: 1920, height: 1080 };

describe('turns', () => {
  it('land every value on a quarter turn', () => {
    expect(normaliseTurn(0)).toBe(0);
    expect(normaliseTurn(90)).toBe(90);
    expect(normaliseTurn(-90)).toBe(270);
    expect(normaliseTurn(450)).toBe(90);
    expect(normaliseTurn(100)).toBe(90);
    expect(normaliseTurn(NaN)).toBe(0);
    expect(normaliseTurn('90')).toBe(0);
    expect(normaliseTurn(null)).toBe(0);
  });

  it('step clockwise and anticlockwise, wrapping round', () => {
    expect(turnBy(0, 1)).toBe(90);
    expect(turnBy(270, 1)).toBe(0);
    expect(turnBy(0, -1)).toBe(270);
    expect(inverseTurn(90)).toBe(270);
    expect(inverseTurn(180)).toBe(180);
    expect(inverseTurn(0)).toBe(0);
  });

  it('swap width and height only when sideways', () => {
    expect(turnedSize(tall, 0)).toEqual(tall);
    expect(turnedSize(tall, 180)).toEqual(tall);
    expect(turnedSize(tall, 90)).toEqual({ width: 3200, height: 2000 });
    expect(turnedSize(tall, 270)).toEqual({ width: 3200, height: 2000 });
  });

  it('turn screen vectors clockwise with y pointing down', () => {
    expect(turnVector({ x: 1, y: 0 }, 90)).toEqual({ x: -0, y: 1 });
    expect(turnVector({ x: 1, y: 0 }, 180)).toEqual({ x: -1, y: -0 });
    expect(turnVector({ x: 1, y: 0 }, 270)).toEqual({ x: 0, y: -1 });
    for (const t of [0, 90, 180, 270] as const) {
      const back = turnVector(turnVector({ x: 3, y: -7 }, t), inverseTurn(t));
      expect(back.x).toBeCloseTo(3);
      expect(back.y).toBeCloseTo(-7);
    }
  });
});

describe('fitting', () => {
  it('fits the whole map, turned or not', () => {
    expect(fitScale(tall, tv, 0)).toBeCloseTo(1080 / 3200);
    expect(fitScale(tall, tv, 90)).toBeCloseTo(1080 / 2000);
    expect(fillScale(tall, tv, 0)).toBeCloseTo(1920 / 2000);
  });

  it('is zero until both sizes are known', () => {
    expect(fitScale({ width: 0, height: 0 }, tv, 0)).toBe(0);
    expect(fitScale(tall, { width: 0, height: 400 }, 0)).toBe(0);
  });

  it('measures the screen a tall map covers: a third upright, nine tenths turned', () => {
    expect(coverage(tall, tv, 0)).toBeCloseTo(0.352, 2);
    expect(coverage(tall, tv, 90)).toBeCloseTo(0.9, 2);
  });

  it('suggests a quarter turn only where it clearly helps', () => {
    expect(suggestTurn(tall, tv, 0)).toBe(90);
    expect(suggestTurn(tall, tv, 90)).toBeNull();
    expect(suggestTurn({ width: 3840, height: 2160 }, tv, 0)).toBeNull();
  });
});

describe('frames', () => {
  it('resolve the whole map to its centre at zoom 1', () => {
    expect(resolveFrame(WHOLE_MAP, tall, tv, 90)).toEqual({ cx: 1000, cy: 1600, zoom: 1 });
  });

  it('resolve fill against the box it is shown in', () => {
    const turned = resolveFrame(FILL_SCREEN, tall, tv, 90);
    expect(turned.zoom).toBeCloseTo(1920 / 3200 / (1080 / 2000));
    const upright = resolveFrame(FILL_SCREEN, tall, tv, 0);
    expect(upright.zoom).toBeCloseTo(1920 / 2000 / (1080 / 3200));
  });

  it('keep a custom centre on the map and its zoom inside the limits', () => {
    const f = resolveFrame({ mode: 'custom', cx: -50, cy: 9999, zoom: 40 }, tall, tv, 0);
    expect(f).toEqual({ cx: 0, cy: 3200, zoom: 8 });
    expect(zoomFrame({ cx: 1, cy: 1, zoom: 1 }, 0.1, tall).zoom).toBe(1);
  });

  it('place the chosen point at the centre of the box, at every turn', () => {
    const frame = { cx: 1500, cy: 800, zoom: 2 };
    for (const turn of [0, 90, 180, 270] as const) {
      const fit = fitScale(tall, tv, turn);
      const { pan, zoom } = framePlacement(frame, tall, fit, turn);
      // The point's offset from the map centre, scaled and turned as the element is, then
      // moved by the pan, must land on the box centre.
      const v = turnVector(
        { x: (frame.cx - 1000) * fit * zoom, y: (frame.cy - 1600) * fit * zoom },
        turn,
      );
      expect(v.x + pan.x).toBeCloseTo(0);
      expect(v.y + pan.y).toBeCloseTo(0);
    }
  });

  it('do not move the whole map off centre', () => {
    const fit = fitScale(tall, tv, 90);
    expect(framePlacement({ cx: 1000, cy: 1600, zoom: 1 }, tall, fit, 90).pan).toEqual({ x: 0, y: 0 });
  });

  it('pan so the map follows the pointer, whatever the turn', () => {
    const start = { cx: 1000, cy: 1600, zoom: 2 };
    for (const turn of [0, 90, 180, 270] as const) {
      const fit = fitScale(tall, tv, turn);
      const moved = panFrame(start, { x: 120, y: -40 }, fit, turn, tall);
      const before = framePlacement(start, tall, fit, turn).pan;
      const after = framePlacement(moved, tall, fit, turn).pan;
      expect(after.x - before.x).toBeCloseTo(120);
      expect(after.y - before.y).toBeCloseTo(-40);
    }
  });

  it('survive a turn: the frame is a point on the map, not on the screen', () => {
    const frame = customFrame({ cx: 400, cy: 2900, zoom: 3 });
    expect(resolveFrame(frame, tall, tv, 0)).toEqual(resolveFrame(frame, tall, tv, 270));
  });

  it('treat anything arriving from outside as untrusted', () => {
    expect(normaliseFrame(null)).toEqual(WHOLE_MAP);
    expect(normaliseFrame({ mode: 'fill' })).toEqual(FILL_SCREEN);
    expect(normaliseFrame({ mode: 'custom', cx: 'a', cy: 1, zoom: 1 })).toEqual(WHOLE_MAP);
    expect(normaliseFrame({ mode: 'custom', cx: NaN, cy: 1, zoom: 1 })).toEqual(WHOLE_MAP);
    expect(normaliseFrame({ mode: 'custom', cx: 5, cy: 6, zoom: 99 })).toEqual({
      mode: 'custom',
      cx: 5,
      cy: 6,
      zoom: 8,
    });
    expect(normaliseFrame({ mode: 'sideways' })).toEqual(WHOLE_MAP);
  });

  it('compare and describe', () => {
    expect(sameFrame(WHOLE_MAP, { mode: 'whole' })).toBe(true);
    expect(sameFrame(WHOLE_MAP, FILL_SCREEN)).toBe(false);
    expect(sameFrame(customFrame({ cx: 1, cy: 2, zoom: 2 }), customFrame({ cx: 1, cy: 2, zoom: 2.5 }))).toBe(false);
    expect(describeFrame(WHOLE_MAP)).toBe('whole map');
    expect(describeFrame(customFrame({ cx: 1, cy: 2, zoom: 1.6 }))).toBe('framed, 1.6×');
  });
});
