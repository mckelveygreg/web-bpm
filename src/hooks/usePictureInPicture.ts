import { useCallback, useEffect, useRef, useState } from "react";
import {
  drawBackground,
  drawFloatingWindow,
  FLOATING_WINDOW_HEIGHT,
  FLOATING_WINDOW_WIDTH,
  loadFloatingWindowFont,
  type FloatingWindowState,
} from "../draw-floating-window";

interface PipState extends FloatingWindowState {
  /** Not drawn. It changes with every piece of audio, which shows that sound is still arriving. */
  audioLevel: number;
}

/** With no new audio for this long, the last tempo is out of date. */
const STALE_AFTER_MS = 3000;
/** Once hidden, the browser may allow a little more audio before it stops the app. */
const HIDDEN_GRACE_MS = 1000;

export function usePictureInPicture() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stateRef = useRef<PipState>({
    isSessionActive: false,
    bpm: null,
    targetBpm: null,
    isSteady: false,
    audioLevel: 0,
  });
  const staleTimerRef = useRef(0);
  const hiddenAtRef = useRef(0);
  const isPausedRef = useRef(false);
  const isFontReadyRef = useRef(false);
  const isOpeningRef = useRef(false);
  const [isActive, setIsActive] = useState(false);

  const isSupported =
    typeof document !== "undefined" &&
    "pictureInPictureEnabled" in document &&
    document.pictureInPictureEnabled;

  // Set up hidden canvas + video on mount
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = FLOATING_WINDOW_WIDTH;
    canvas.height = FLOATING_WINDOW_HEIGHT;
    canvasRef.current = canvas;

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    videoRef.current = video;

    return () => {
      window.clearTimeout(staleTimerRef.current);
      // Tells a window that is still opening that nothing would draw in it.
      videoRef.current = null;
      if (document.pictureInPictureElement === video) {
        document.exitPictureInPicture().catch(() => {});
      }
    };
  }, []);

  const draw = useCallback((isPaused = false) => {
    isPausedRef.current = isPaused;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    if (isFontReadyRef.current) drawFloatingWindow(ctx, stateRef.current, isPaused);
    else drawBackground(ctx);
  }, []);

  // Opening doesn't wait for this, because it has to follow the tap closely.
  useEffect(() => {
    void loadFloatingWindowFont().then(() => {
      isFontReadyRef.current = true;
      if (videoRef.current?.srcObject) draw(isPausedRef.current);
    });
  }, [draw]);

  // Some browsers stop everything once the app is hidden, so this may be the
  // last drawing. New audio replaces it where the browser keeps going.
  useEffect(() => {
    const handler = () => {
      if (!document.hidden || !stateRef.current.isSessionActive) return;
      hiddenAtRef.current = Date.now();
      draw(true);
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [draw]);

  const toggle = useCallback(async () => {
    if (!isSupported) return;

    // Exit PiP
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      return;
    }

    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || isOpeningRef.current) return;

    const turnOff = () => {
      setIsActive(false);
      video.pause();
      video.srcObject = null;
    };
    const isLeft = () => videoRef.current !== video;

    isOpeningRef.current = true;
    try {
      // Capture canvas as a video stream
      video.srcObject = canvas.captureStream(30);
      draw();
      await video.play();
      if (isLeft()) return turnOff();

      // Enter PiP
      await video.requestPictureInPicture();
      video.addEventListener("leavepictureinpicture", turnOff, { once: true });
      if (isLeft()) await document.exitPictureInPicture();
      else setIsActive(true);
    } catch {
      turnOff();
    } finally {
      isOpeningRef.current = false;
    }
  }, [isSupported, draw]);

  const update = useCallback((state: PipState) => {
    stateRef.current = state;
    if (!document.pictureInPictureElement) return;
    const justHidden = document.hidden && Date.now() - hiddenAtRef.current < HIDDEN_GRACE_MS;
    if (state.isSessionActive && justHidden) return;

    draw();
    window.clearTimeout(staleTimerRef.current);
    if (state.isSessionActive) {
      staleTimerRef.current = window.setTimeout(() => draw(true), STALE_AFTER_MS);
    }
  }, [draw]);

  return { isSupported, isActive, toggle, update };
}
