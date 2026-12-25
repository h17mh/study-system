/** Shows where the dragged row will land. */
export function DropLine({ at }: { at: { top: number; left: number; width: number } | null }) {
  if (!at) return null;
  return (
    <div
      aria-hidden="true"
      data-dropline=""
      className="pointer-events-none fixed z-40 h-1 rounded-full bg-ink"
      style={{ top: at.top - 2, left: at.left, width: at.width }}
    />
  );
}

export function DragIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="currentColor">
      {[5, 12, 19].map((y) => (
        <g key={y}>
          <circle cx="9" cy={y} r="1.8" />
          <circle cx="15" cy={y} r="1.8" />
        </g>
      ))}
    </svg>
  );
}
