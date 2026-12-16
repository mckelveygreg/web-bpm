import { vi } from "vitest";

/** Stands in for the canvas, video and floating window, which jsdom lacks. */
export function installFakePictureInPicture() {
  let drawn: string[] = [];
  let drawings = 0;
  let video: HTMLVideoElement | null = null;

  const canvas = new Proxy({} as Record<string, unknown>, {
    get: (target, name) => {
      if (name === "fillText" || name === "strokeText") return (text: string) => drawn.push(text);
      if (name === "measureText") return (text: string) => ({ width: text.length * 100 });
      if (name === "fillRect") {
        // Painting the background starts a new drawing.
        return () => {
          drawn = [];
          drawings++;
        };
      }
      return target[name as string] ?? (() => {});
    },
    set: (target, name, value) => {
      target[name as string] = value;
      return true;
    },
  });

  const setVideo = (value: HTMLVideoElement | null) => {
    video = value;
    Object.defineProperty(document, "pictureInPictureElement", { configurable: true, value });
  };
  const close = () => {
    const closing = video;
    setVideo(null);
    closing?.dispatchEvent(new Event("leavepictureinpicture"));
  };

  setVideo(null);
  Object.defineProperty(document, "pictureInPictureEnabled", { configurable: true, value: true });
  Object.defineProperty(document, "exitPictureInPicture", {
    configurable: true,
    value: async () => close(),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
    configurable: true,
    value: () => ({}),
  });
  Object.defineProperty(HTMLVideoElement.prototype, "requestPictureInPicture", {
    configurable: true,
    async value(this: HTMLVideoElement) {
      setVideo(this);
      return new EventTarget();
    },
  });
  const spies = [
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as never),
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(),
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue(),
  ];
  // Browsers stop these callbacks while the page is hidden.
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    window.setTimeout(() => {
      if (!document.hidden) callback(performance.now());
    }, 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));

  return {
    /** Everything written in the latest drawing. */
    text: () => drawn.join(" "),
    drawings: () => drawings,
    /** The user closes the floating window. */
    close,
    uninstall() {
      for (const spy of spies) spy.mockRestore();
      for (const name of ["pictureInPictureEnabled", "pictureInPictureElement", "exitPictureInPicture"]) {
        Reflect.deleteProperty(document, name);
      }
    },
  };
}
