import { useCallback, useState } from "react";
import { Box } from "@mui/material";
import BpmDisplay from "../components/BpmDisplay";
import RealtimeChart from "../components/RealtimeChart";
import LiveControls from "../components/LiveControls";
import { useCurrentSession } from "../session-context";
import { useMetronome } from "../hooks/useMetronome";
import { usePictureInPicture } from "../hooks/usePictureInPicture";

export interface SessionNotice {
  message: string;
  severity: "success" | "error";
}

interface LivePageProps {
  /** Reports how a start or stop went, even if the page has been left by then. */
  onNotice: (notice: SessionNotice) => void;
}

export default function LivePage({ onNotice }: LivePageProps) {
  const session = useCurrentSession();
  const metronome = useMetronome();
  const pip = usePictureInPicture();

  const [targetBpm, setTargetBpmLocal] = useState<number | null>(() => {
    const stored = localStorage.getItem("targetBpm");
    return stored ? parseInt(stored, 10) : null;
  });

  // Keep PiP canvas in sync with live BPM state
  pip.update({
    bpm: session.currentBpm,
    targetBpm,
    isStable: session.isStable,
    audioLevel: session.audioLevel,
  });

  const setTargetBpm = useCallback(
    (bpm: number | null) => {
      setTargetBpmLocal(bpm);
      if (bpm !== null) {
        localStorage.setItem("targetBpm", String(bpm));
      } else {
        localStorage.removeItem("targetBpm");
      }
      if (bpm && metronome.isPlaying) {
        metronome.setBpm(bpm);
      }
    },
    [metronome.isPlaying, metronome.setBpm],
  );

  const handleStart = useCallback(
    async (recordAudio: boolean) => {
      if (targetBpm === null) return;
      // The microphone would track the metronome instead of the band.
      metronome.stop();
      try {
        await session.start(recordAudio, targetBpm);
      } catch (err) {
        onNotice({
          message:
            err instanceof Error
              ? err.message
              : "Microphone access is required",
          severity: "error",
        });
      }
    },
    [session, targetBpm, metronome.stop, onNotice],
  );

  const handleStop = useCallback(async () => {
    try {
      const saved = await session.stop();
      onNotice({
        message: `Session "${saved.name}" saved`,
        severity: "success",
      });
    } catch {
      onNotice({
        message: "Failed to save session",
        severity: "error",
      });
    }
  }, [session, onNotice]);

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "auto",
        pb: 2,
      }}
    >
      <BpmDisplay
        isActive={session.isActive}
        bpm={session.currentBpm}
        targetBpm={targetBpm}
        isStable={session.isStable}
        audioLevel={session.audioLevel}
      />

      <Box sx={{ px: 2, flex: 1 }}>
        <RealtimeChart data={session.timeSeries} targetBpm={targetBpm} />
      </Box>

      <Box sx={{ px: 2, mt: 2 }}>
        <LiveControls
          isActive={session.isActive}
          isStarting={session.isStarting}
          elapsed={session.elapsed}
          isRecordingAudio={session.isRecordingAudio}
          targetBpm={targetBpm}
          onTargetBpmChange={setTargetBpm}
          metronomeActive={metronome.isPlaying}
          metronomeBeat={metronome.beat}
          onMetronomeToggle={() => {
            if (metronome.isPlaying) {
              metronome.stop();
            } else if (targetBpm) {
              metronome.start(targetBpm);
            }
          }}
          metadata={session.metadata}
          onMetadataChange={session.setMetadata}
          onStart={handleStart}
          onStop={handleStop}
          pipSupported={pip.isSupported}
          pipActive={pip.isActive}
          onPipToggle={pip.toggle}
        />
      </Box>
    </Box>
  );
}
