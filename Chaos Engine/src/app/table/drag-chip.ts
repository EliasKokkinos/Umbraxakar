import { Turn } from '../shared/turn';

/**
 * The browser draws a dragged card as it would look unturned, so on a turned TV picture the
 * card in hand would hang sideways or upside down. While turned, a small chip drawn already
 * turned (its name and Power) is held instead. Upright, the browser's own picture of the card is kept.
 */
export function setTurnedDragImage(ev: DragEvent, name: string, detail: string, turn: Turn): void {
  if (turn === 0 || !ev.dataTransfer?.setDragImage) return;
  const canvas = turnedChip(name, detail, turn);
  if (!canvas) return;
  // The browser takes its picture from an element in the page; off screen will do, briefly.
  canvas.style.cssText = 'position: fixed; left: -10000px; top: -10000px; pointer-events: none;';
  document.body.append(canvas);
  const scale = window.devicePixelRatio || 1;
  ev.dataTransfer.setDragImage(canvas, canvas.width / scale / 2, canvas.height / scale / 2);
  setTimeout(() => canvas.remove());
}

/** The chip on a canvas, turned by `turn`. Null where there is no canvas (tests). */
export function turnedChip(name: string, detail: string, turn: Turn): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  const scale = window.devicePixelRatio || 1;
  const css = getComputedStyle(document.documentElement);
  const color = (token: string, fallback: string) => css.getPropertyValue(token).trim() || fallback;
  const titleFont = `600 26px ${color('--font', 'sans-serif')}`;
  const detailFont = `20px ${color('--font', 'sans-serif')}`;

  ctx.font = titleFont;
  const titleW = ctx.measureText(name).width;
  ctx.font = detailFont;
  const detailW = ctx.measureText(detail).width;
  const w = Math.ceil(Math.max(titleW, detailW) + 40);
  const h = 82;
  const quarter = turn === 90 || turn === 270;
  canvas.width = (quarter ? h : w) * scale;
  canvas.height = (quarter ? w : h) * scale;
  canvas.style.width = `${canvas.width / scale}px`;
  canvas.style.height = `${canvas.height / scale}px`;

  ctx.scale(scale, scale);
  ctx.translate(canvas.width / scale / 2, canvas.height / scale / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);

  ctx.fillStyle = color('--night-card', '#111114');
  ctx.strokeStyle = color('--night-text', '#ececef');
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(1, 1, w - 2, h - 2, 12);
  else ctx.rect(1, 1, w - 2, h - 2);
  ctx.fill();
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color('--night-text', '#ececef');
  ctx.font = titleFont;
  ctx.fillText(name, 20, 36);
  ctx.fillStyle = color('--night-text-2', '#a1a1aa');
  ctx.font = detailFont;
  ctx.fillText(detail, 20, 66);
  return canvas;
}
