declare module "fft.js" {
  export default class FFT {
    constructor(size: number);
    createComplexArray(): number[];
    /** Fills the first half of `out` with interleaved re/im values. */
    realTransform(out: number[], input: ArrayLike<number>): void;
  }
}
