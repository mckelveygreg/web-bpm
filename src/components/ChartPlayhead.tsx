import type { MouseEvent } from "react";
import { useTheme } from "@mui/material";
import { ChartsReferenceLine } from "@mui/x-charts/ChartsReferenceLine";
import { useDrawingArea, useXScale } from "@mui/x-charts/hooks";

interface ChartPlayheadProps {
  /** In the units of the x axis. */
  position: number;
  onSeek: (position: number) => void;
}

/**
 * Marks where the audio is on a chart, and moves it where the chart is tapped.
 * The chart's own `onAxisClick` snaps to the nearest reading, which would make
 * the first seconds, before any reading, unreachable.
 */
export default function ChartPlayhead({ position, onSeek }: ChartPlayheadProps) {
  const theme = useTheme();
  const { left, top, width, height } = useDrawingArea();
  const xScale = useXScale<"linear">();
  const [start = 0, end = start] = xScale.domain();

  const handleClick = (event: MouseEvent<SVGRectElement>) => {
    const area = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - area.left) / area.width;
    onSeek(Math.max(start, xScale.invert(left + fraction * width)));
  };

  return (
    <>
      <ChartsReferenceLine
        x={Math.min(position, end)}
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
