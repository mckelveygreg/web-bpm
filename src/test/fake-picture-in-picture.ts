import { act } from "@testing-library/react";
import { vi } from "vitest";

type OpeningStep = "play" | "open";

/** Stands in for the canvas, video and floating window, which jsdom lacks. */
export function installFakePictureInPicture() {
  let drawn: string[] = [];
  let drawings = 0;
  let video: HTMLVideoElement | null = null;
  const held = new Map<OpeningStep, Promise<void>>();

  const waitIfHeld = async (step: OpeningStep) => {
    const wait = held.get(step);
    held.delete(step);
    await wait;
  };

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
      await waitIfHeld("open");
      // Only one can be open, so another video's window closes.
      if (video !== this) close();
      setVideo(this);
      return new EventTarget();
    },
  });
  const spies = [
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as never),
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => waitIfHeld("play")),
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
    isOpen: () => video !== null,
    /** Holds the next window at this step of opening until `finish` or `fail`. */
    hold(step: OpeningStep) {
      let finish = () => {};
      let fail = () => {};
      held.set(
        step,
        new Promise((resolve, reject) => {
          finish = resolve;
          fail = () => reject(new DOMException("Not now", "NotAllowedError"));
        }),
      );
      return { finish: () => act(async () => finish()), fail: () => act(async () => fail()) };
    },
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
