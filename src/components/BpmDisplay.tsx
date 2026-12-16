import { Box, LinearProgress, Typography } from "@mui/material";
import { keyframes } from "@emotion/react";
import { beatStatus } from "../beat-status";
import { drift } from "../drift";

interface BpmDisplayProps {
  isActive: boolean;
  bpm: number | null;
  targetBpm: number | null;
  isStable: boolean;
  audioLevel: number;
}

const pulse = keyframes`
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.02); }
`;

const bigNumber = {
  fontSize: "4.5rem",
  fontWeight: 700,
  lineHeight: 1,
  fontVariantNumeric: "tabular-nums",
};

export default function BpmDisplay({
  isActive,
  bpm,
  targetBpm,
  isStable,
  audioLevel,
}: BpmDisplayProps) {
  const { color, label } = beatStatus(bpm, isStable);
  const difference = drift(bpm, targetBpm);

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        py: 1,
      }}
    >
      <Box sx={{ display: "flex", gap: 3, textAlign: "center" }}>
        <Box>
          <Typography
            variant="h1"
            sx={{
              ...bigNumber,
              color: bpm ? "text.primary" : "text.disabled",
              animation: bpm ? `${pulse} 1s ease-in-out infinite` : "none",
            }}
          >
            {bpm !== null ? bpm.toFixed(1) : "—"}
          </Typography>
          <Typography
            variant="h6"
            sx={{ color: "text.secondary", letterSpacing: 2, mt: 0.5 }}
          >
            BPM
          </Typography>
        </Box>
        {difference && (
          <Box sx={{ color: difference.color, minWidth: 100 }}>
            <Typography sx={bigNumber}>{difference.amount}</Typography>
            <Typography variant="h6" sx={{ mt: 0.5 }}>
              {difference.label}
            </Typography>
          </Box>
        )}
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          mt: 1,
        }}
      >
        <Box
          sx={{
            width: 12,
            height: 12,
            borderRadius: "50%",
            backgroundColor: bpm ? color : "grey.700",
            boxShadow: bpm ? `0 0 8px ${color}` : "none",
          }}
        />
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {isActive ? label : "Idle"}
        </Typography>
      </Box>

      {audioLevel > 0 && (
        <Box sx={{ width: "60%", mt: 2 }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              mb: 0.5,
            }}
          >
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Mic Level
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {Math.round(audioLevel * 100)}%
            </Typography>
          </Box>
          <LinearProgress
            variant="determinate"
            value={audioLevel * 100}
            sx={{
              height: 8,
              borderRadius: 4,
              backgroundColor: "grey.800",
              "& .MuiLinearProgress-bar": {
                borderRadius: 4,
                backgroundColor:
                  audioLevel > 0.7
                    ? "#4caf50"
                    : audioLevel > 0.3
                      ? "#ff9800"
                      : "#f44336",
                transition: "transform 0.1s linear",
              },
            }}
          />
        </Box>
      )}
    </Box>
  );
}
