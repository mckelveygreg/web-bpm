/**
 * Stands in for the browser's AudioContext, which jsdom lacks. Its clock
 * follows Date.now(), so fake timers drive it.
 */
export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  readonly destination = {};
  readonly oscillators: FakeOscillator[] = [];
  readonly gains: FakeGain[] = [];
  closed = false;
  /** Loudest gain still sounding at the moment the context closed. */
  levelAtClose: number | null = null;
  private readonly createdAt = Date.now();

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  get currentTime() {
    return (Date.now() - this.createdAt) / 1000;
  }

  createOscillator() {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }

  createGain() {
    const gain = new FakeGain(this);
    this.gains.push(gain);
    return gain;
  }

  async close() {
    this.levelAtClose = Math.max(0, ...this.gains.map((g) => g.gain.value));
    this.closed = true;
  }
}

class FakeOscillator {
  type = "sine";
  readonly frequency = { value: 440 };
  connect<T>(node: T) {
    return node;
  }
  start() {}
  stop() {}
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
