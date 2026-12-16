// Plain JS, not TypeScript: the browser loads this file directly as a worklet module.
const CHUNK_SAMPLES = 2048;

/** Passes raw microphone samples to the main thread in chunks. */
class AudioTap extends AudioWorkletProcessor {
  chunk = new Float32Array(CHUNK_SAMPLES);
  filled = 0;

  process([input]) {
    const samples = input[0];
    if (!samples) return true;
    for (const sample of samples) {
      this.chunk[this.filled++] = sample;
      if (this.filled === CHUNK_SAMPLES) {
        this.port.postMessage(this.chunk);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("audio-tap", AudioTap);
