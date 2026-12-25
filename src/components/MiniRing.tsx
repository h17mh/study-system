import { summarize } from '../lib/grades';
import { formatNumber } from '../lib/numbers';
import { arcSpans } from '../lib/ring';
import type { SubjectState } from '../store';
import { dashed, slice } from './ring/Arc';
import { VIEW } from './ring/geometry';

/** The grades ring at card size: what is in hand, and what the target asks. */
export function MiniRing({ state, className }: { state: SubjectState; className?: string }) {
  const summary = summarize(state.grades, state.targetPercent);
  const value = summary.anyEntered ? formatNumber(summary.earned, 'down') : '؟';

  return (
    <div className={`mini-ring ${className ?? ''}`}>
      <svg viewBox={`30 30 ${VIEW - 60} ${VIEW - 60}`} aria-hidden="true">
        {arcSpans(state.grades, summary).map((s) => (
          <g key={s.part.id}>
            <path className="arc-track" d={slice(s.from, s.length, 1)} />
            <path className="arc-fill" d={slice(s.from, s.length, s.filled)} />
            <path className="arc-dash" d={dashed(s.from, s.length, s.needed)} />
          </g>
        ))}
      </svg>
      <p>
        <span className="sr-only">
          {summary.anyEntered ? `معاك ${value} من ${formatNumber(summary.total)}` : 'لسه من غير درجات'}
        </span>
        <span aria-hidden="true" className="figure mini-value" style={{ fontSize: value.length > 3 ? '17cqw' : undefined }}>
          <bdi>{value}</bdi>
        </span>
        <span aria-hidden="true" className="mini-of">
          من {formatNumber(summary.total)}
        </span>
      </p>
    </div>
  );
}
