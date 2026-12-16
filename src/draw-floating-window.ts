import { beatStatus } from "./beat-status";
import { driftFrom, driftInWords } from "./drift";

export interface FloatingWindowState {
  isSessionActive: boolean;
  bpm: number | null;
  targetBpm: number | null;
  isStable: boolean;
}

export const FLOATING_WINDOW_WIDTH = 960;
export const FLOATING_WINDOW_HEIGHT = 540;

// A canvas can't use the variables in poster.css, so these repeat them.
const OXBLOOD = "#560d1c";
const PINK = "#ffcdbd";
const POSTER_FONT = '"League Gothic", Impact, sans-serif';
/** Height of a capital or a digit, in ems. */
const CAP_HEIGHT = 0.72;
/** Heavier than on the page, so it survives being shrunk to a small window. */
const OUTLINE = 0.02;

const MARGIN = 48;
const INNER_WIDTH = FLOATING_WINDOW_WIDTH - 2 * MARGIN;
const INNER_HEIGHT = FLOATING_WINDOW_HEIGHT - 2 * MARGIN;
const TEMPO_WIDTH = 480;
const WORDS_LEFT = MARGIN + TEMPO_WIDTH + 44;
const WORDS_WIDTH = FLOATING_WINDOW_WIDTH - MARGIN - WORDS_LEFT;
const WORDS_MAX_SIZE = 240;
const WORDS_GAP = 36;

/** Resolves once the window's type can be drawn, or can't be loaded at all. */
export async function loadFloatingWindowFont(): Promise<void> {
  await document.fonts?.load('1em "League Gothic"').catch(() => {});
}

export function drawBackground(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = OXBLOOD;
  ctx.fillRect(0, 0, FLOATING_WINDOW_WIDTH, FLOATING_WINDOW_HEIGHT);
}

/** Needs the font loaded first: a canvas doesn't redraw itself when a font arrives. */
export function drawFloatingWindow(
  ctx: CanvasRenderingContext2D,
  { isSessionActive, bpm, targetBpm, isStable }: FloatingWindowState,
  isPaused: boolean,
) {
  drawBackground(ctx);
  if (!isSessionActive) return drawAlone(ctx, "Stopped");
  if (isPaused) return drawAlone(ctx, "Paused");

  const status = beatStatus(bpm, isStable).label;
  const isSteady = status === "Steady";
  // Sized for the widest tempo, so that it doesn't jump as the digits change.
  const tempoSize = sizeToFit(ctx, "000", TEMPO_WIDTH, INNER_HEIGHT / CAP_HEIGHT);
  const baseline = centredBaseline(tempoSize);
  const tempo = bpm === null ? "Play" : String(Math.round(bpm));
  const size = sizeToFit(ctx, tempo, TEMPO_WIDTH, tempoSize);
  drawBigWord(ctx, tempo, MARGIN + TEMPO_WIDTH / 2, baseline, size, !isSteady);

  // A guess can be far off, so it gets no drift.
  const drift = isSteady ? driftFrom(bpm, targetBpm) : null;
  // The drift stays on one line: a tall 3 beside 123 reads as 1233.
  drawLines(ctx, drift ? [driftInWords(drift)] : status.split(" "), baseline);
}

/** Outlined, so that it never passes for a steady tempo. */
function drawAlone(ctx: CanvasRenderingContext2D, word: string) {
  const size = sizeToFit(ctx, word, INNER_WIDTH, INNER_HEIGHT / CAP_HEIGHT);
  drawBigWord(ctx, word, FLOATING_WINDOW_WIDTH / 2, centredBaseline(size), size, true);
}

function drawBigWord(
  ctx: CanvasRenderingContext2D,
  word: string,
  centre: number,
  baseline: number,
  size: number,
  isOutlined: boolean,
) {
  setFont(ctx, size);
  ctx.textAlign = "center";
  if (isOutlined) {
    ctx.strokeStyle = PINK;
    ctx.lineWidth = size * OUTLINE;
    ctx.strokeText(word, centre, baseline);
  } else {
    ctx.fillStyle = PINK;
    ctx.fillText(word, centre, baseline);
  }
}

/** Beside the tempo, each line as wide as the column, stacked up from the baseline. */
function drawLines(ctx: CanvasRenderingContext2D, lines: string[], baseline: number) {
  const sized = lines.map((text) => ({
    text,
    size: sizeToFit(ctx, text, WORDS_WIDTH, WORDS_MAX_SIZE),
  }));
  const gaps = (lines.length - 1) * WORDS_GAP;
  let top = baseline - sized.reduce((sum, { size }) => sum + size * CAP_HEIGHT, gaps);

  ctx.fillStyle = PINK;
  ctx.textAlign = "left";
  for (const { text, size } of sized) {
    setFont(ctx, size);
    ctx.fillText(text, WORDS_LEFT, top + size * CAP_HEIGHT);
    top += size * CAP_HEIGHT + WORDS_GAP;
  }
}

function centredBaseline(size: number) {
  return (FLOATING_WINDOW_HEIGHT + size * CAP_HEIGHT) / 2;
}

function sizeToFit(ctx: CanvasRenderingContext2D, text: string, width: number, maxSize: number) {
  setFont(ctx, 100);
  return Math.min(maxSize, (100 * width) / ctx.measureText(text).width);
}

function setFont(ctx: CanvasRenderingContext2D, size: number) {
  ctx.font = `${size}px ${POSTER_FONT}`;
}
