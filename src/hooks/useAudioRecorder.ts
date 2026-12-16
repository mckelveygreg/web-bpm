import { useCallback, useRef, useState } from "react";

const AUDIO_BITRATE = 32000; // ~32kbps — reference quality, not studio

function getPreferredMimeType(): string {
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
    return "audio/webm;codecs=opus";
  }
  if (MediaRecorder.isTypeSupported("audio/mp4")) {
    return "audio/mp4";
  }
  if (MediaRecorder.isTypeSupported("audio/webm")) {
    return "audio/webm";
  }
  return "";
}

export interface AudioRecorderState {
  isRecording: boolean;
}

export interface AudioRecorderActions {
  startRecording: (stream: MediaStream) => void;
  stopRecording: () => Promise<Blob | null>;
}

export function useAudioRecorder(): AudioRecorderState & AudioRecorderActions {
  const [isRecording, setIsRecording] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef("");
  const stopResolveRef = useRef<((blob: Blob | null) => void) | null>(null);

  const takeRecording = useCallback((): Blob | null => {
    const chunks = chunksRef.current;
    chunksRef.current = [];
    if (chunks.length === 0) return null;
    return new Blob(chunks, { type: mimeTypeRef.current || "audio/webm" });
  }, []);

  const startRecording = useCallback((stream: MediaStream) => {
    chunksRef.current = [];

    const mimeType = getPreferredMimeType();
    mimeTypeRef.current = mimeType;
    const options: MediaRecorderOptions = {
      audioBitsPerSecond: AUDIO_BITRATE,
    };
    if (mimeType) {
      options.mimeType = mimeType;
    }

    const recorder = new MediaRecorder(stream, options);
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        chunksRef.current.push(e.data);
      }
    };

    recorder.onstop = () => {
      if (stopResolveRef.current) {
        stopResolveRef.current(takeRecording());
        stopResolveRef.current = null;
      } else if (recorderRef.current === recorder) {
        // It ended by itself, as when the microphone is unplugged. What it has waits for the stop.
        setIsRecording(false);
      }
    };

    recorder.start(1000); // collect chunks every second
    setIsRecording(true);
  }, [takeRecording]);

  const stopRecording = useCallback((): Promise<Blob | null> => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      setIsRecording(false);
      return new Promise((resolve) => {
        stopResolveRef.current = resolve;
        recorderRef.current!.stop();
        recorderRef.current = null;
      });
    }
    setIsRecording(false);
    return Promise.resolve(takeRecording());
  }, [takeRecording]);

  return { isRecording, startRecording, stopRecording };
}
