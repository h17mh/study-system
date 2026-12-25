import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { followDrag, pointAt, turnOf } from '../../lib/ring';
import { CENTER, KNOB_RADIUS, VIEW } from './geometry';

interface TargetKnobProps {
  value: number;
  valueText: string;
  ringRef: RefObject<HTMLDivElement | null>;
  onChange: (percent: number) => void;
}

export function TargetKnob({ value, valueText, ringRef, onChange }: TargetKnobProps) {
  /** Unclamped drag position, in turns. Null while not dragging. */
  const drag = useRef<number | null>(null);
  const { x, y } = pointAt(value / 100, KNOB_RADIUS, CENTER);

  const pointerTurn = (event: PointerEvent) => {
    const box = ringRef.current!.getBoundingClientRect();
    return turnOf(
      event.clientX - (box.left + box.width / 2),
      event.clientY - (box.top + box.height / 2),
    );
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = value / 100;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (drag.current === null) return;
    drag.current = followDrag(drag.current, pointerTurn(event));
    onChange(Math.min(1, Math.max(0, drag.current)) * 100);
  };

  const stop = () => {
    drag.current = null;
  };

  // Right-to-left slider keys: left and up raise the target.
  const onKeyDown = (event: KeyboardEvent) => {
    const next: Record<string, number> = {
      ArrowLeft: value + 1,
      ArrowUp: value + 1,
      ArrowRight: value - 1,
      ArrowDown: value - 1,
      PageUp: value + 10,
      PageDown: value - 10,
      Home: 0,
      End: 100,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onChange(target);
  };

  return (
    <div
      className="knob"
      role="slider"
      tabIndex={0}
      aria-label="الهدف"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={valueText}
      style={{ left: `${(x / VIEW) * 100}%`, top: `${(y / VIEW) * 100}%` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={onKeyDown}
    >
      <bdi dir="ltr">{value}%</bdi>
    </div>
  );
}
