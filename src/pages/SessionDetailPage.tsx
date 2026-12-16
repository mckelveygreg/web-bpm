import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PauseIcon from "@mui/icons-material/Pause";
import { LineChart } from "@mui/x-charts/LineChart";
import { ChartsReferenceLine } from "@mui/x-charts/ChartsReferenceLine";
import { useTheme, useMediaQuery } from "@mui/material";
import ChartPlayhead from "../components/ChartPlayhead";
import { useAudioPlayback } from "../hooks/useAudioPlayback";
import { getSession } from "../services/db";
import { graphRange } from "../session-graph";
import type { Session } from "../types";

interface SessionDetailPageProps {
  sessionId: string;
  onBack: () => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

export default function SessionDetailPage({
  sessionId,
  onBack,
}: SessionDetailPageProps) {
  const [session, setSession] = useState<Session | null>(null);
  const { isPlaying, position, togglePlay, seek } = useAudioPlayback(session?.audioBlob);
  const theme = useTheme();
  const isSmall = useMediaQuery(theme.breakpoints.down("sm"));

  useEffect(() => {
    void getSession(sessionId).then((s) => setSession(s ?? null));
  }, [sessionId]);

  const { xData, yData, avgBpm, minBpm, maxBpm } = useMemo(() => {
    if (!session || session.bpmTimeSeries.length === 0) {
      return { xData: [0], yData: [0], avgBpm: 0, minBpm: 0, maxBpm: 0 };
    }
    const x = session.bpmTimeSeries.map((d) => d.timestamp / 1000);
    const y: (number | null)[] = session.bpmTimeSeries.map((d) => d.bpm ?? null);
    const valid = y.filter((v): v is number => v !== null);
    if (valid.length === 0) {
      return { xData: x, yData: y, avgBpm: 0, minBpm: 0, maxBpm: 0 };
    }
    const avg = Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
    return {
      xData: x,
      yData: y,
      avgBpm: avg,
      minBpm: Math.min(...valid),
      maxBpm: Math.max(...valid),
    };
  }, [session]);

  if (!session) {
    return (
      <Box sx={{ p: 2 }}>
        <Typography color="text.secondary">Loading…</Typography>
      </Box>
    );
  }

  const { endSeconds, minBpm: graphMin, maxBpm: graphMax } = graphRange(session);

  return (
    <Box sx={{ px: 2, py: 1, overflow: "auto", height: "100%" }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 2 }}>
        <IconButton onClick={onBack} size="small">
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h6" noWrap sx={{ flex: 1 }}>
          {session.name}
        </Typography>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", mb: 2 }}>
        <Chip label={`Avg ${avgBpm} BPM`} color="primary" />
        {session.targetBpm && (
          <Chip label={`Target ${session.targetBpm}`} color="secondary" />
        )}
        <Chip label={`${minBpm}–${maxBpm}`} variant="outlined" />
        <Chip label={formatDuration(session.duration)} variant="outlined" />
        {session.genre && <Chip label={session.genre} variant="outlined" />}
        {session.venue && <Chip label={session.venue} variant="outlined" />}
      </Stack>

      {session.bpmTimeSeries.length > 0 && (
        <Box sx={{ width: "100%", height: isSmall ? 200 : 280, mb: 2 }}>
          <LineChart
            xAxis={[
              {
                data: xData,
                label: "Time (s)",
                scaleType: "linear",
                min: 0,
                max: endSeconds,
                valueFormatter: (v: number) => `${Math.round(v * 10) / 10}s`,
              },
            ]}
            yAxis={[
              {
                min: graphMin,
                max: graphMax,
                label: "BPM",
              },
            ]}
            series={[
              {
                data: yData,
                showMark: false,
                color: theme.palette.primary.main,
                curve: "monotoneX",
              },
            ]}
            margin={{ top: 20, right: 20, bottom: 0, left: 0 }}
          >
            {session.targetBpm && (
              <ChartsReferenceLine
                y={session.targetBpm}
                label={`Target: ${session.targetBpm}`}
                lineStyle={{
                  stroke: theme.palette.secondary.main,
                  strokeDasharray: "6 4",
                  strokeWidth: 2,
                }}
                labelStyle={{ fill: theme.palette.secondary.main, fontSize: 12 }}
              />
            )}
            {session.audioBlob && (
              <ChartPlayhead position={position} endSeconds={endSeconds} onSeek={seek} />
            )}
          </LineChart>
        </Box>
      )}

      {session.audioBlob && (
        <Button
          variant="outlined"
          startIcon={isPlaying ? <PauseIcon /> : <PlayArrowIcon />}
          onClick={togglePlay}
          fullWidth
          sx={{ mb: 2 }}
        >
          {isPlaying ? "Pause Audio" : "Play Audio"}
        </Button>
      )}

      {session.notes && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="subtitle2" color="text.secondary" gutterBottom>
            Notes
          </Typography>
          <Typography variant="body2">{session.notes}</Typography>
        </Box>
      )}

      <Typography variant="caption" color="text.disabled">
        {new Date(session.createdAt).toLocaleString()}
      </Typography>
    </Box>
  );
}
