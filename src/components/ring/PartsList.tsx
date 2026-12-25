import type { GradePart, GradeSummary } from '../../lib/grades';
import { formatNumber } from '../../lib/numbers';
import { arcPath, arcSpans, type ArcSpan } from '../../lib/ring';

interface PartsListProps {
  parts: GradePart[];
  summary: GradeSummary;
  highlighted: string | null;
  onOpen: (partId: string) => void;
  onHover: (partId: string | null) => void;
}

/** A thumbnail of the ring with one arc picked out, to tie a row to its arc. */
function WhereOnRing({ spans, id }: { spans: ArcSpan[]; id: string }) {
  return (
    <svg viewBox="0 0 32 32" className="size-6 flex-none lg:size-8" aria-hidden="true">
      {spans
        .filter((s) => s.length > 0)
        .map((s) => (
          <path
            key={s.part.id}
            d={arcPath(s.from + 0.025, s.from + s.length - 0.025, 12, 16)}
            fill="none"
            stroke="currentColor"
            strokeWidth={s.part.id === id ? 7 : 2}
          />
        ))}
    </svg>
  );
}

export function PartsList({ parts, summary, highlighted, onOpen, onHover }: PartsListProps) {
  const spans = arcSpans(parts, summary);
  const active = parts.filter((p) => p.enabled);
  const finals = active.filter((p) => p.kind === 'final');
  const { outcome } = summary;

  const figure = (part: GradePart): { lead: string; value: string } => {
    if (part.got !== null) return { lead: '', value: formatNumber(part.got, 'down') };
    // Only a single open final can carry the need as its own figure.
    if (part.kind === 'final' && finals.length === 1 && outcome.type === 'need') {
      return { lead: 'محتاج', value: formatNumber(outcome.needed, 'up') };
    }
    return { lead: '', value: '؟' };
  };

  return (
    <ul
      className="m-0 grid list-none gap-x-2 p-0 lg:flex lg:flex-col"
      style={{
        gridTemplateColumns: `repeat(${active.length > 3 ? 2 : active.length}, minmax(0, 1fr))`,
      }}
    >
      {active.map((part) => {
        const { lead, value } = figure(part);
        return (
          <li key={part.id} className="border-t-2 border-current lg:last:border-b-2">
            <button
              type="button"
              className="flex min-h-11 w-full flex-col items-center gap-1 border-0 px-1 py-2 lg:flex-row lg:gap-4 lg:py-3.5"
              style={{
                background:
                  highlighted === part.id
                    ? 'color-mix(in srgb, currentColor 12%, transparent)'
                    : 'transparent',
              }}
              onClick={() => onOpen(part.id)}
              onPointerEnter={() => onHover(part.id)}
              onPointerLeave={() => onHover(null)}
              onFocus={() => onHover(part.id)}
              onBlur={() => onHover(null)}
            >
              <span className="hidden lg:block">
                <WhereOnRing spans={spans} id={part.id} />
              </span>
              <span className="flex min-w-0 items-center gap-1 text-sm font-semibold lg:flex-1 lg:gap-1.5 lg:text-start lg:text-base">
                <span className="lg:hidden">
                  <WhereOnRing spans={spans} id={part.id} />
                </span>
                {part.label}
              </span>
              {/* stacked on a phone, one line beside the name on a laptop */}
              <span className="flex flex-col items-center whitespace-nowrap lg:flex-row lg:items-baseline lg:gap-1">
                {lead && <span className="hidden text-sm font-semibold lg:inline">{lead}</span>}
                <span className="figure text-[28px] font-extrabold leading-tight lg:text-4xl lg:leading-none">
                  {value}
                </span>
                <span className="text-sm">
                  {lead && <span className="font-semibold lg:hidden">{lead} </span>}
                  من {formatNumber(part.outOf)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
