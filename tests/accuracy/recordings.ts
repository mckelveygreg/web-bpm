import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** How far either side of a moment to look for its true tempo. */
const TRUTH_HALF_SPAN_SECONDS = 3;

export interface Recording {
  name: string;
  sampleRate: number;
  audio: Float32Array;
  /** Reference tempo at a moment, or null too near either end to measure. */
  trueBpmAt: (seconds: number) => number | null;
  medianBpm: number;
}

function readWav(path: string): { sampleRate: number; audio: Float32Array } {
  const file = readFileSync(path);
  let sampleRate = 0;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString("ascii", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === "fmt ") {
      const [format, channels, bits] = [body, body + 2, body + 14].map((p) => file.readUInt16LE(p));
      const isPcm = format === 1 || format === 0xfffe; // afconvert writes the extensible form
      if (!isPcm || channels !== 1 || bits !== 16) {
        throw new Error(`${path} must be 16-bit mono PCM`);
      }
      sampleRate = file.readUInt32LE(body + 4);
    } else if (id === "data") {
      const audio = Float32Array.from({ length: size / 2 }, (_, i) => file.readInt16LE(body + 2 * i) / 32768);
      return { sampleRate, audio };
    }
    at = body + size + (size % 2);
  }
  throw new Error(`${path} has no audio data`);
}

/** Seconds per pulse, from a straight-line fit of pulse time against pulse number. */
function slopeOf(times: number[]): number {
  const n = times.length;
  const meanIndex = (n - 1) / 2;
  const meanTime = times.reduce((a, b) => a + b, 0) / n;
  let top = 0;
  let bottom = 0;
  times.forEach((t, i) => {
    top += (i - meanIndex) * (t - meanTime);
    bottom += (i - meanIndex) ** 2;
  });
  return top / bottom;
}

/** `pulses` are boom and chuck times, two per beat. */
function tempoCurve(pulses: number[]): (seconds: number) => number | null {
  return (seconds) => {
    const from = seconds - TRUTH_HALF_SPAN_SECONDS;
    const to = seconds + TRUTH_HALF_SPAN_SECONDS;
    if (from < pulses[0]! || to > pulses.at(-1)!) return null;
    return 30 / slopeOf(pulses.filter((t) => t >= from && t <= to));
  };
}

/** They aren't in git, so a worktree without its own uses the main checkout's. */
export function findRecordings(checkout: string): string {
  const own = join(checkout, "recordings");
  if (existsSync(own)) return own;
  const gitDir = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: checkout,
    encoding: "utf8",
  }).trim();
  return join(dirname(gitDir), "recordings");
}

export function loadRecordings(root: string): Recording[] {
  const wavDir = join(root, "wav");
  if (!existsSync(wavDir)) return [];
  return readdirSync(wavDir)
    .filter((file) => file.endsWith(".wav"))
    .map((file) => {
      const name = file.slice(0, -".wav".length);
      const pulses = readFileSync(join(root, "beats", `${name}.pulse.txt`), "utf8")
        .trim()
        .split("\n")
        .map(Number);
      const gaps = pulses.slice(1).map((t, i) => t - pulses[i]!);
      const medianGap = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
      return {
        name,
        ...readWav(join(wavDir, file)),
        trueBpmAt: tempoCurve(pulses),
        medianBpm: 30 / medianGap,
      };
    });
}
