import { useCallback, useEffect, useRef, useState } from "react";

const PAST_ANY_END = 1e101;

export interface AudioPlayback {
  isPlaying: boolean;
  /** Seconds from the start of the audio. */
  position: number;
  /** In seconds, or null until it is known. */
  duration: number | null;
  /** The browser can't play this audio. */
  hasFailed: boolean;
  togglePlay: () => void;
  seek: (seconds: number) => void;
}

interface Player {
  togglePlay: () => void;
  seek: (seconds: number) => void;
}

/** Plays a saved recording, and stops it when the component goes away. */
export function useAudioPlayback(blob: Blob | undefined): AudioPlayback {
  const playerRef = useRef<Player | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    const listeners = new AbortController();
    const { signal } = listeners;

    // A recording is saved without its length. Going past its end makes the
    // browser find it, and what is asked for meanwhile waits until then.
    let isReady = false;
    let wantedPosition = 0;
    let wantsPlay = false;
    let frame = 0;

    const follow = () => {
      if (isReady && !audio.seeking) setPosition(audio.currentTime);
      frame = requestAnimationFrame(follow);
    };
    const setPlaying = (isOn: boolean) => {
      cancelAnimationFrame(frame);
      if (isOn) frame = requestAnimationFrame(follow);
      wantsPlay = isOn;
      setIsPlaying(isOn);
    };
    const play = () => {
      audio.play().catch(() => {
        if (isReady && !signal.aborted) setPlaying(!audio.paused);
      });
    };
    const getReady = () => {
      if (isReady) return;
      isReady = true;
      if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      audio.currentTime = wantedPosition;
      if (wantsPlay) play();
    };

    audio.addEventListener(
      "loadedmetadata",
      () => {
        if (audio.seekable.length === 0) getReady();
        else audio.currentTime = PAST_ANY_END;
      },
      { signal },
    );
    audio.addEventListener("seeked", getReady, { signal });
    audio.addEventListener(
      "pause",
      () => {
        // At the end, or because something else on the device took over.
        if (!isReady || !audio.paused) return;
        setPlaying(false);
        setPosition(audio.currentTime);
      },
      { signal },
    );
    audio.addEventListener(
      "error",
      () => {
        setPlaying(false);
        setHasFailed(true);
      },
      { signal },
    );

    playerRef.current = {
      togglePlay() {
        setPlaying(!wantsPlay);
        // Even before it is ready, because some browsers only allow it during the tap.
        if (wantsPlay) play();
        else audio.pause();
      },
      seek(seconds) {
        wantedPosition = seconds;
        setPosition(seconds);
        if (isReady) audio.currentTime = seconds;
      },
    };

    return () => {
      listeners.abort();
      cancelAnimationFrame(frame);
      audio.pause();
      URL.revokeObjectURL(url);
      playerRef.current = null;
      setIsPlaying(false);
      setPosition(0);
      setDuration(null);
      setHasFailed(false);
    };
  }, [blob]);

  const togglePlay = useCallback(() => playerRef.current?.togglePlay(), []);
  const seek = useCallback((seconds: number) => {
    if (playerRef.current) playerRef.current.seek(seconds);
    else setPosition(seconds);
  }, []);

  return { isPlaying, position, duration, hasFailed, togglePlay, seek };
}
