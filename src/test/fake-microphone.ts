import { act } from "@testing-library/react";
import { vi } from "vitest";
import { FakeAudioContext as FakeSpeaker } from "./fake-audio-context";

type State = "running" | "suspended" | "closed";
/** What a session's audio waits for once it has the microphone. */
type AudioStep = "resume" | "worklet";

class FakeTrack {
  readyState: "live" | "ended" = "live";
  stop() {
    this.readyState = "ended";
  }
}

class FakeStream {
  tracks = [new FakeTrack()];
  getTracks() {
    return this.tracks;
  }
  get active() {
    return isLive(this);
  }
}

const isLive = (stream: FakeStream) => stream.tracks.every((t) => t.readyState === "live");

/** Stands in for the browser's microphone, Web Audio and recorder, which jsdom lacks. */
export function installFakeMicrophone(sampleRate: number) {
  const taps: { stream: FakeStream; ctx: FakeAudioContext; tap: FakeWorkletNode }[] = [];
  const recorders = new Set<FakeRecorder>();
  const speakers: FakeAudioContext[] = [];
  const held = new Map<AudioStep, Promise<void>>();
  let isWarmingUp = false;
  let heldNote = 0;

  const waitIfHeld = (step: AudioStep) => {
    const wait = held.get(step);
    held.delete(step);
    return wait;
  };

  /** The held note, and any tone the app plays, which the microphone hears too. */
  const hearRoom = (buffer: Float32Array) => {
    const start = Date.now() / 1000 - buffer.length / sampleRate;
    buffer.forEach((_, i) => {
      const time = start + i / sampleRate;
      const note = 0.1 * Math.sin(2 * Math.PI * heldNote * (time % 1000));
      buffer[i] = speakers.reduce((sum, speaker) => sum + speaker.sampleAt(time), note);
    });
  };

  class FakeWorkletNode {
    port: { onmessage: ((e: { data: Float32Array }) => void) | null } = { onmessage: null };
  }

  class FakeAudioContext extends FakeSpeaker {
    constructor() {
      super();
      speakers.push(this);
    }
    sampleRate = sampleRate;
    state: State = isWarmingUp ? "suspended" : "running";
    onstatechange: (() => void) | null = null;
    audioWorklet = { addModule: async () => waitIfHeld("worklet") };
    /** Its clock stands still until it has warmed up. */
    get currentTime() {
      return this.state === "suspended" && isWarmingUp ? 0 : super.currentTime;
    }
    warmUp() {
      if (this.state !== "suspended") return;
      this.createdAt = Date.now();
      this.changeState("running");
    }
    async resume() {
      const wait = waitIfHeld("resume");
      if (wait) await wait;
      // Closed meanwhile. A start has to notice that by itself.
      if (this.state !== "closed") this.changeState("running");
    }
    async suspend() {
      this.changeState("suspended");
    }
    private changeState(state: State) {
      if (this.state === state) return;
      this.state = state;
      this.onstatechange?.();
    }
    async close() {
      await super.close();
      this.state = "closed";
    }
    createMediaStreamSource(stream: FakeStream) {
      return {
        connect: (node: unknown) => {
          if (node instanceof FakeWorkletNode) taps.push({ stream, ctx: this, tap: node });
        },
        disconnect() {},
      };
    }
    createAnalyser() {
      return {
        fftSize: 2048,
        frequencyBinCount: 1024,
        getByteTimeDomainData: (buffer: Uint8Array) => buffer.fill(128),
        getFloatTimeDomainData: hearRoom,
        disconnect() {},
      };
    }
  }

  /** Records one byte for every `play` it hears. */
  class FakeRecorder {
    static isTypeSupported = () => true;
    state: "inactive" | "recording" = "inactive";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    stream: FakeStream;
    constructor(stream: FakeStream) {
      this.stream = stream;
    }
    start() {
      this.state = "recording";
      recorders.add(this);
    }
    stop() {
      this.state = "inactive";
      recorders.delete(this);
      queueMicrotask(() => this.onstop?.());
    }
  }

  const getUserMedia = vi.fn(async () => new FakeStream());
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });

  return {
    getUserMedia,
    /** Someone in the room holds this pitch, or nothing at 0. */
    holdNote(hz: number) {
      heldNote = hz;
    },
    /** Holds the permission prompt open until `allow` answers it. */
    async holdPrompt() {
      const stream = await getUserMedia();
      getUserMedia.mockClear();
      let allow = () => {};
      getUserMedia.mockReturnValueOnce(
        new Promise((resolve) => {
          allow = () => resolve(stream);
        }),
      );
      return { stream, allow: () => act(async () => allow()) };
    },
    /** Holds the next start's audio at this step until `finish`. */
    holdAudio(step: AudioStep) {
      let finish = () => {};
      held.set(step, new Promise((resolve) => (finish = resolve)));
      return { finish: () => act(async () => finish()) };
    },
    /** How many audio contexts are still to be closed. */
    openContexts: () => speakers.filter(({ state }) => state !== "closed").length,
    /** Speakers from now on are silent, with their clock at 0, until `finish`. */
    holdWarmUp() {
      isWarmingUp = true;
      return {
        finish: () =>
          act(async () => {
            for (const speaker of speakers) speaker.warmUp();
            isWarmingUp = false;
          }),
      };
    },
    /** Whether anything would hear the room right now. */
    isListening: () => taps.some(({ stream, ctx }) => isLive(stream) && ctx.state === "running"),
    /** How many sounds the app has played so far. */
    soundsPlayed: () => speakers.reduce((sum, speaker) => sum + speaker.soundsPlayed, 0),
    /** Whether the app is making a sound right now. */
    isSounding: () => speakers.some((speaker) => speaker.level > 0),
    /** The room makes this sound: everything still listening hears it. */
    play(samples: Float32Array) {
      for (const { stream, ctx, tap } of taps) {
        if (ctx.state !== "running") continue;
        // As in Chromium, a stopped microphone sends silence until its context closes.
        const data = isLive(stream) ? samples : new Float32Array(samples.length);
        tap.port.onmessage?.({ data });
      }
      for (const recorder of recorders) {
        if (isLive(recorder.stream)) recorder.ondataavailable?.({ data: new Blob(["x"]) });
      }
    },
  };
}
