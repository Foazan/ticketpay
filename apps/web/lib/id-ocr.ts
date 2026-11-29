'use client';

import type { Bbox, Line, RecognizeResult, Worker } from 'tesseract.js';
import { nikProblem } from '@ticketpay/shared';
import { extractNik } from './id-name-match';

/**
 * Reads a photo of an ID card entirely in this browser. The engine and language data are served by
 * TicketPay from /ocr (see scripts/copy-ocr-assets.mjs) and loaded on first use only; the photo is
 * never uploaded, stored or logged.
 *
 * Real KTP photos are hard for OCR: a patterned blue background, glare on the laminate, a tilt, the
 * card small in the frame. So reading takes several passes and stops at the first that yields a
 * well-formed NIK:
 *   1. the whole image, grey and contrast-stretched, with automatic de-skew;
 *   2. the NIK line alone, cut out using the positions from pass 1, enlarged, thresholded and read
 *      as digits only (the NIK is printed large, so this pass is the most reliable);
 *   3. the whole image with a local threshold, which copes better with glare and uneven light;
 *   4. the image turned a quarter turn either way, for a card photographed sideways.
 */

let workerPromise: Promise<Worker> | null = null;
let progressListener: ((p: number) => void) | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import('tesseract.js');
      return createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr/core',
        langPath: '/ocr/lang',
        workerBlobURL: false,
        logger: (m) => {
          if (m.status === 'recognizing text') progressListener?.(m.progress);
        },
      });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/** Starts loading the engine early (for example when the camera opens), so reading starts sooner. */
export function warmUpIdReader() {
  void getWorker().catch(() => undefined);
}

export interface IdCardRead {
  /** All text read; the caller extracts the name and then drops it. */
  text: string;
  /** A well-formed NIK, or null. */
  nik: string | null;
}

/** Thrown when the photo itself cannot be opened (an unsupported format), as opposed to unreadable text. */
export class IdPhotoError extends Error {
  override name = 'IdPhotoError';
}

function canvasOf(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** Grey and contrast-stretched, longest side at most `maxSide` and the card at least ~1600 px wide. */
function greyscale(src: HTMLCanvasElement, maxSide: number, minWidth = 1600): HTMLCanvasElement {
  const scale = Math.min(maxSide / Math.max(src.width, src.height), Math.max(1, minWidth / src.width));
  const c = canvasOf(src.width * scale, src.height * scale);
  const g = ctx2d(c);
  g.filter = 'grayscale(1) contrast(1.35)';
  g.drawImage(src, 0, 0, c.width, c.height);
  g.filter = 'none';
  return c;
}

/**
 * Local (Bradley) threshold: each pixel is compared with the mean of its neighbourhood, so text stays
 * black where glare or shadow changes the background brightness.
 */
function threshold(src: HTMLCanvasElement, windowFrac = 1 / 16, t = 0.15): HTMLCanvasElement {
  const { width: w, height: h } = src;
  const out = canvasOf(w, h);
  const img = ctx2d(src).getImageData(0, 0, w, h);
  const d = img.data;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += d[(y * w + x) * 4];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round((Math.max(w, h) * windowFrac) / 2));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum = integral[(y1 + 1) * (w + 1) + x1 + 1] - integral[y0 * (w + 1) + x1 + 1] - integral[(y1 + 1) * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const i = (y * w + x) * 4;
      const v = d[i] * count < sum * (1 - t) ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }
  ctx2d(out).putImageData(img, 0, 0);
  return out;
}

function rotate(src: HTMLCanvasElement, quarterTurns: 1 | 3): HTMLCanvasElement {
  const out = canvasOf(src.height, src.width);
  const g = ctx2d(out);
  g.translate(out.width / 2, out.height / 2);
  g.rotate((quarterTurns * Math.PI) / 2);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

const lines = (r: RecognizeResult): Line[] => (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));

/** The line that holds the NIK: the one labelled "NIK", or failing that the one with the longest digit run. */
function nikLine(r: RecognizeResult): Bbox | null {
  const all = lines(r);
  const labelled = all.find((l) => /^\W{0,2}N\s?[I1l|!]\s?K\b/i.test(l.text.trim()));
  if (labelled) {
    // Start after the label when it was recognised as its own word.
    const label = labelled.words.find((w) => /^N\s?[I1l|!]\s?K:?$/i.test(w.text));
    return label ? { ...labelled.bbox, x0: label.bbox.x1 } : labelled.bbox;
  }
  const digits = (l: Line) => (l.text.match(/[0-9OoIl|SBZ]{10,}/g) ?? []).join('').length;
  const best = all.reduce<Line | null>((a, l) => (digits(l) > (a ? digits(a) : 9) ? l : a), null);
  return best?.bbox ?? null;
}

async function readText(worker: Worker, image: HTMLCanvasElement): Promise<RecognizeResult> {
  const { PSM } = await import('tesseract.js');
  await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, tessedit_char_whitelist: '' });
  return worker.recognize(image, { rotateAuto: true }, { text: true, blocks: true });
}

/**
 * Cuts out the NIK line, enlarges it and reads it as digits only: thresholded (`binary`) or grey, two
 * different looks at the same digits for the vote below.
 */
async function readNikLine(worker: Worker, image: HTMLCanvasElement, box: Bbox, binary = true): Promise<string | null> {
  const { PSM } = await import('tesseract.js');
  const h = box.y1 - box.y0;
  const x0 = Math.max(0, box.x0 - h * 0.3);
  const y0 = Math.max(0, box.y0 - h * 0.35);
  const x1 = Math.min(image.width, box.x1 + h * 0.6);
  const y1 = Math.min(image.height, box.y1 + h * 0.35);
  const scale = Math.min(4, Math.max(1, 110 / (y1 - y0)));
  const crop = canvasOf((x1 - x0) * scale, (y1 - y0) * scale);
  const g = ctx2d(crop);
  g.filter = 'grayscale(1) contrast(1.6)';
  g.drawImage(image, x0, y0, x1 - x0, y1 - y0, 0, 0, crop.width, crop.height);
  const prepared = binary ? threshold(crop, 1 / 3, 0.12) : crop;
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789' });
  try {
    const r = await worker.recognize(prepared, {}, { text: true });
    const digits = r.data.text.replace(/\D/g, '');
    // The NIK ends the line; a colon or label edge before it is often read as an extra "1", so the
    // last 16 digits come first.
    const last16 = digits.length >= 16 ? digits.slice(-16) : '';
    if (last16 && !nikProblem(last16)) return last16;
    return extractNik(`NIK ${digits}`);
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, tessedit_char_whitelist: '' });
    crop.width = prepared.width = 0;
  }
}

/**
 * The NIK most reads agree on: one that two reads give exactly, otherwise a digit-by-digit majority
 * when that is well formed, otherwise the first read (the digits-only line read).
 */
export function vote(reads: (string | null)[]): string | null {
  const found = reads.filter((r): r is string => !!r);
  if (found.length === 0) return null;
  for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) if (found[i] === found[j]) return found[i];
  if (found.length >= 3) {
    const majority = Array.from({ length: 16 }, (_, k) => {
      const counts = new Map<string, number>();
      for (const r of found) counts.set(r[k], (counts.get(r[k]) ?? 0) + 1);
      return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }).join('');
    if (!nikProblem(majority)) return majority;
  }
  return found[0];
}

/** One full attempt on one version of the image: whole text, then the NIK line on its own. */
async function attempt(worker: Worker, image: HTMLCanvasElement): Promise<IdCardRead & { letters: number }> {
  const r = await readText(worker, image);
  const text = r.data.text;
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  const box = nikLine(r);
  const fromText = extractNik(text);
  const fromLine = box ? await readNikLine(worker, image, box) : null;
  if (fromLine && fromLine === fromText) return { text, nik: fromLine, letters };
  // The two reads differ, or only one found a NIK: a single misread digit still gives a well-formed
  // NIK (3 read as 9 is another province), so read the line once more, differently, and vote.
  const third = box ? await readNikLine(worker, image, box, false) : null;
  return { text, nik: vote([fromLine, fromText, third]), letters };
}

async function load(photo: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  if (photo instanceof HTMLCanvasElement) return photo;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  } catch {
    throw new IdPhotoError('This photo format cannot be opened here. Take the photo again with the camera button.');
  }
  try {
    const c = canvasOf(bitmap.width, bitmap.height);
    ctx2d(c).drawImage(bitmap, 0, 0);
    return c;
  } finally {
    bitmap.close();
  }
}

/**
 * Reads the card. `cropped` says the image is already the card alone (from the in-app camera frame),
 * so the sideways retries are skipped.
 */
export async function readIdCard(photo: Blob | HTMLCanvasElement, opts: { onProgress?: (p: number) => void; cropped?: boolean } = {}): Promise<IdCardRead> {
  const [worker, source] = await Promise.all([getWorker(), load(photo)]);
  progressListener = opts.onProgress ?? null;
  const made: HTMLCanvasElement[] = [];
  const keep = (c: HTMLCanvasElement) => (made.push(c), c);
  try {
    const grey = keep(greyscale(source, 2600));
    let best = await attempt(worker, grey);
    if (best.nik) return { text: best.text, nik: best.nik };

    const local = await attempt(worker, keep(threshold(grey)));
    if (local.nik || local.letters > best.letters) best = local;
    if (best.nik || opts.cropped) return { text: best.text, nik: best.nik };

    for (const turn of [1, 3] as const) {
      const turned = await attempt(worker, keep(rotate(grey, turn)));
      if (turned.nik || turned.letters > best.letters * 1.5) best = turned;
      if (best.nik) break;
    }
    return { text: best.text, nik: best.nik };
  } finally {
    // Clear the pixels so no copy of the card stays in memory longer than needed.
    for (const c of made) c.width = c.height = 0;
    if (!(photo instanceof HTMLCanvasElement)) source.width = source.height = 0;
    progressListener = null;
  }
}

/** Frees the engine (a few MB) when the page closes. */
export async function closeIdReader() {
  const w = workerPromise;
  workerPromise = null;
  if (w) await (await w).terminate().catch(() => undefined);
}
