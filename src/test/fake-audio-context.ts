/**
 * Stands in for the browser's AudioContext, which jsdom lacks. Its clock
 * follows Date.now(), so fake timers drive it.
 */
export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  readonly destination = {};
  readonly oscillators: FakeOscillator[] = [];
  closed = false;
  /** Output level at the moment the context closed. */
  levelAtClose: number | null = null;
  private closedAt = Infinity;
  /** When its clock began. */
  protected createdAt = Date.now();

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  get currentTime() {
    return (Date.now() - this.createdAt) / 1000;
  }

  /** How loud the output is right now. */
  get level() {
    if (this.closed) return 0;
    return Math.max(
      0,
      ...this.oscillators
        .filter((osc) => osc.startTime <= this.currentTime && osc.stopTime > this.currentTime)
        .map((osc) => osc.output?.gain.value ?? 0),
    );
  }

  /** How many sounds have begun so far. */
  get soundsPlayed() {
    const until = Math.min(this.currentTime, this.closedAt);
    return this.oscillators.filter((osc) => osc.startTime <= until).length;
  }

  /** What the speaker puts out at a moment on the `Date.now()` clock, in seconds. */
  sampleAt(seconds: number) {
    const time = seconds - this.createdAt / 1000;
    return this.oscillators
      .filter((osc) => osc.startTime <= time && time < osc.stopTime)
      .reduce((sum, osc) => sum + 0.3 * Math.sin(2 * Math.PI * osc.frequency.value * time), 0);
  }

  createOscillator() {
    const osc = new FakeOscillator(this);
    this.oscillators.push(osc);
    return osc;
  }

  createGain() {
    return new FakeGain(this);
  }

  async close() {
    this.levelAtClose = this.level;
    this.closed = true;
    this.closedAt = this.currentTime;
  }
}

class FakeOscillator {
  type = "sine";
  readonly frequency = { value: 440 };
  output: FakeGain | null = null;
  startTime = Infinity;
  stopTime = Infinity;
  private readonly ctx: FakeAudioContext;
  constructor(ctx: FakeAudioContext) {
    this.ctx = ctx;
  }
  connect(gain: FakeGain) {
    this.output = gain;
    return gain;
  }
  start(time = this.ctx.currentTime) {
    this.startTime = time;
  }
  stop(time: number) {
    this.stopTime = time;
  }
}

class FakeGain {
  readonly gain: FakeParam;
  constructor(ctx: FakeAudioContext) {
    this.gain = new FakeParam(ctx);
  }
  connect<T>(node: T) {
    return node;
  }
}

/** Every ramp is treated as linear, which is close enough to tell sound from silence. */
class FakeParam {
  private events: { time: number; value: number; ramp: boolean }[] = [];
  private readonly ctx: FakeAudioContext;

  constructor(ctx: FakeAudioContext) {
    this.ctx = ctx;
  }

  get value() {
    const now = this.ctx.currentTime;
    let last = { time: 0, value: 1 };
    for (const event of this.events) {
      if (event.time > now) {
        if (!event.ramp) break;
        const progress = (now - last.time) / (event.time - last.time);
        return last.value + (event.value - last.value) * progress;
      }
      last = event;
    }
    return last.value;
  }

  setValueAtTime(value: number, time: number) {
    this.events.push({ time, value, ramp: false });
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.events.push({ time, value, ramp: true });
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.linearRampToValueAtTime(value, time);
  }
  cancelScheduledValues(from: number) {
    this.events = this.events.filter((e) => e.time < from);
  }
}
