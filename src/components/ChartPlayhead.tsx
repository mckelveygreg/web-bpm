import type { MouseEvent } from "react";
import { useTheme } from "@mui/material";
import { ChartsReferenceLine } from "@mui/x-charts/ChartsReferenceLine";
import { useDrawingArea } from "@mui/x-charts/hooks";

interface ChartPlayheadProps {
  position: number;
  /** The x axis must run from 0 to this many seconds. */
  endSeconds: number;
  onSeek: (seconds: number) => void;
}

/**
 * Marks where the audio is on a chart, and moves it where the chart is tapped.
 * The chart's own `onAxisClick` snaps to the nearest reading, which would make
 * the first seconds, before any reading, unreachable.
 */
export default function ChartPlayhead({ position, endSeconds, onSeek }: ChartPlayheadProps) {
  const theme = useTheme();
  const { left, top, width, height } = useDrawingArea();

  const handleClick = (event: MouseEvent<SVGRectElement>) => {
    const area = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - area.left) / area.width;
    onSeek(Math.min(Math.max(fraction, 0), 1) * endSeconds);
  };

  return (
    <>
      <ChartsReferenceLine
        x={Math.min(position, endSeconds)}
        lineStyle={{ stroke: theme.palette.text.primary, strokeWidth: 2 }}
      />
      <rect
        x={left}
        y={top}
        width={width}
        height={height}
        fill="transparent"
        cursor="pointer"
        onClick={handleClick}
      />
    </>
  );
}
