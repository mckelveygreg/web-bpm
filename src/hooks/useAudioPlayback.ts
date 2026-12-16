import { useCallback, useEffect, useRef, useState } from "react";

export interface AudioPlayback {
  isPlaying: boolean;
  /** Seconds from the start of the audio. */
  position: number;
  togglePlay: () => void;
  seek: (seconds: number) => void;
}

/** Plays a saved recording, and stops it when the component goes away. */
export function useAudioPlayback(blob: Blob | undefined): AudioPlayback {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);

  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    const listeners = new AbortController();
    const { signal } = listeners;
    audio.addEventListener("play", () => setIsPlaying(true), { signal });
    audio.addEventListener("pause", () => setIsPlaying(false), { signal });
    audio.addEventListener("timeupdate", () => setPosition(audio.currentTime), { signal });
    audioRef.current = audio;

    return () => {
      listeners.abort();
      audio.pause();
      URL.revokeObjectURL(url);
      audioRef.current = null;
      setIsPlaying(false);
      setPosition(0);
    };
  }, [blob]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, []);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setPosition(seconds);
  }, []);

  return { isPlaying, position, togglePlay, seek };
}
