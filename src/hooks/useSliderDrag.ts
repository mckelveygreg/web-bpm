import { useRef, type KeyboardEvent, type PointerEvent } from "react";

interface SliderDragOptions {
  value: number;
  /** How far each key moves it. */
  keySteps: Record<string, number>;
  onStep: (step: number) => void;
  onGrab?: () => void;
  /** Called with the value it was grabbed at, and how far the finger is below there. */
  onDrag: (from: number, pixelsDown: number, slider: Element) => void;
  onLetGo?: (from: number) => void;
}

/** Props for a slider that is dragged up and down by one finger, or moved with keys. */
export function useSliderDrag({ value, keySteps, onStep, onGrab, onDrag, onLetGo }: SliderDragOptions) {
  const dragRef = useRef<{ pointerId: number; fromY: number; from: number } | null>(null);

  const letGo = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    onLetGo?.(drag.from);
  };

  return {
    role: "slider",
    tabIndex: 0,
    "aria-orientation": "vertical",
    onPointerDown(e: PointerEvent) {
      if (dragRef.current || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { pointerId: e.pointerId, fromY: e.clientY, from: value };
      onGrab?.();
    },
    onPointerMove(e: PointerEvent) {
      const drag = dragRef.current;
      if (drag?.pointerId !== e.pointerId) return;
      onDrag(drag.from, e.clientY - drag.fromY, e.currentTarget);
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onKeyDown(e: KeyboardEvent) {
      const step = keySteps[e.key];
      if (step === undefined) return;
      e.preventDefault();
      onStep(step);
    },
  } as const;
}
