import { useCallback, useEffect, useRef, useState } from "react";
import { beatStatus } from "../beat-status";
import { driftFrom } from "../drift";

interface PipState {
  isSessionActive: boolean;
  bpm: number | null;
  targetBpm: number | null;
  isStable: boolean;
  audioLevel: number;
}

/** With no new audio for this long, the last tempo is out of date. */
const STALE_AFTER_MS = 3000;
/** Once hidden, the browser may allow a little more audio before it stops the app. */
const HIDDEN_GRACE_MS = 1000;

const CANVAS_WIDTH = 480;
const CANVAS_HEIGHT = 270;
const BG_COLOR = "#121212";
const TEXT_COLOR = "#ffffff";
const SECONDARY_COLOR = "#aaaaaa";
const PURPLE = "#863bff";
const BIG_FONT_BESIDE_DRIFT = "bold 100px Roboto, Helvetica, Arial, sans-serif";

function drawFrame(ctx: CanvasRenderingContext2D, state: PipState, isPaused: boolean) {
  const { targetBpm, isStable } = state;
  const bpm = isPaused ? null : state.bpm;
  const audioLevel = isPaused ? 0 : state.audioLevel;
  const w = CANVAS_WIDTH;
  const h = CANVAS_HEIGHT;

  // Background
  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, w, h);

  // Subtle border
  ctx.strokeStyle = PURPLE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, h - 4, 16);
  ctx.stroke();

  // BPM number
  const drift = driftFrom(bpm, targetBpm);
  const bpmX = drift ? w * 0.34 : w / 2;
  const bpmText = bpm ? bpm.toFixed(1) : "—";
  ctx.fillStyle = bpm ? TEXT_COLOR : "#666666";
  ctx.font = drift ? BIG_FONT_BESIDE_DRIFT : "bold 120px Roboto, Helvetica, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(bpmText, bpmX, h / 2 - 20);

  // "BPM" label
  ctx.fillStyle = SECONDARY_COLOR;
  ctx.font = "32px Roboto, Helvetica, Arial, sans-serif";
  ctx.fillText("BPM", bpmX, h / 2 + 50);

  if (drift) {
    ctx.fillStyle = drift.color;
    ctx.fillText(drift.label, w * 0.8, h / 2 + 50);
    ctx.font = BIG_FONT_BESIDE_DRIFT;
    ctx.fillText(drift.amount, w * 0.8, h / 2 - 20);
  }

  // Stability indicator dot + label
  const status = beatStatus(bpm, isStable);
  const statusColor = bpm ? status.color : "#555555";
  const statusLabel = isPaused ? "Paused" : status.label;

  ctx.beginPath();
  ctx.arc(w / 2 - 50, h / 2 + 90, 8, 0, Math.PI * 2);
  ctx.fillStyle = statusColor;
  ctx.fill();

  // Glow effect on dot
  if (bpm) {
    ctx.beginPath();
    ctx.arc(w / 2 - 50, h / 2 + 90, 12, 0, Math.PI * 2);
    ctx.fillStyle = statusColor + "44";
    ctx.fill();
  }

  ctx.fillStyle = SECONDARY_COLOR;
  ctx.font = "24px Roboto, Helvetica, Arial, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(statusLabel, w / 2 - 34, h / 2 + 97);

  // Audio level bar at bottom
  if (audioLevel > 0) {
    const barWidth = w - 60;
    const barHeight = 8;
    const barX = 30;
    const barY = h - 25;

    // Background track
    ctx.fillStyle = "#333333";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barWidth, barHeight, 4);
    ctx.fill();

    // Fill
    const fillColor =
      audioLevel > 0.7 ? "#4caf50" : audioLevel > 0.3 ? "#ff9800" : "#f44336";
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barWidth * audioLevel, barHeight, 4);
    ctx.fill();
  }
}

export function usePictureInPicture() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stateRef = useRef<PipState>({
    isSessionActive: false,
    bpm: null,
    targetBpm: null,
    isStable: false,
    audioLevel: 0,
  });
  const staleTimerRef = useRef(0);
  const hiddenAtRef = useRef(0);
  const [isActive, setIsActive] = useState(false);

  const isSupported =
    typeof document !== "undefined" &&
    "pictureInPictureEnabled" in document &&
    document.pictureInPictureEnabled;

  // Set up hidden canvas + video on mount
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    canvasRef.current = canvas;

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    videoRef.current = video;

    return () => {
      window.clearTimeout(staleTimerRef.current);
      if (document.pictureInPictureElement) {
        document.exitPictureInPicture().catch(() => {});
      }
    };
  }, []);

  const draw = useCallback((isPaused = false) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawFrame(ctx, stateRef.current, isPaused);
  }, []);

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
    if (!canvas || !video) return;

    // Capture canvas as a video stream
    const stream = canvas.captureStream(30);
    video.srcObject = stream;
    draw();
    await video.play();

    // Enter PiP
    try {
      await video.requestPictureInPicture();
      setIsActive(true);

      video.addEventListener(
        "leavepictureinpicture",
        () => {
          setIsActive(false);
          video.pause();
          video.srcObject = null;
        },
        { once: true },
      );
    } catch {
      setIsActive(false);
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
