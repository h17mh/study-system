import { useRef } from 'react';
import type { GradePart, GradeSummary } from '../../lib/grades';
import { formatNumber } from '../../lib/numbers';
import { arcSpans, pointAt } from '../../lib/ring';
import { Arc } from './Arc';
import { CENTER, OUTER, VIEW } from './geometry';
import { PartEditor } from './PartEditor';
import { TargetKnob } from './TargetKnob';

interface GradeRingProps {
  parts: GradePart[];
  summary: GradeSummary;
  target: number;
  targetText: string;
  confirmed: boolean;
  editing: GradePart | null;
  highlighted: string | null;
  onOpen: (partId: string) => void;
  onHover: (partId: string | null) => void;
  onTarget: (percent: number) => void;
  onConfirm: () => void;
  onSave: (values: { got: number | null; outOf: number; label: string }) => void;
  onCancel: () => void;
}

export function GradeRing(props: GradeRingProps) {
  const { parts, summary, editing, confirmed } = props;
  const ringRef = useRef<HTMLDivElement>(null);
  const spans = arcSpans(parts, summary);
  const splitFinal = parts.filter((p) => p.kind === 'final').length > 1;

  return (
    <div className="dial" ref={ringRef}>
      <svg viewBox={`0 0 ${VIEW} ${VIEW}`} role="group" aria-label="دايرة الدرجات">
        {/* a quiet dial: one dot every five percent */}
        <g aria-hidden="true" fill="currentColor" opacity="0.45">
          {Array.from({ length: 20 }, (_, i) => {
            const p = pointAt(i / 20, OUTER + 17, CENTER);
            return <circle key={i} cx={p.x} cy={p.y} r={i % 5 === 0 ? 3 : 1.6} />;
          })}
        </g>
        {spans.map((span) => (
          <Arc
            key={span.part.id}
            span={span}
            active={props.highlighted === span.part.id}
            onOpen={props.onOpen}
            onHover={props.onHover}
          />
        ))}
      </svg>

      <div className="dial-hole">
        {editing ? (
          <PartEditor
            key={editing.id}
            part={editing}
            canRename={splitFinal && editing.kind === 'final'}
            onSave={props.onSave}
            onCancel={props.onCancel}
          />
        ) : !confirmed ? (
          <FirstAsk parts={parts} onConfirm={props.onConfirm} onOpen={props.onOpen} />
        ) : (
          <CentreFigure summary={summary} />
        )}
      </div>

      <TargetKnob
        value={props.target}
        valueText={props.targetText}
        ringRef={ringRef}
        onChange={props.onTarget}
      />
    </div>
  );
}

function FirstAsk({
  parts,
  onConfirm,
  onOpen,
}: {
  parts: GradePart[];
  onConfirm: () => void;
  onOpen: (partId: string) => void;
}) {
  const active = parts.filter((p) => p.enabled);
  return (
    <div className="flex flex-col items-center gap-4">
      <h2 className="font-display text-[clamp(19px,5.6cqw,25px)] font-bold leading-snug">
        الدرجات دي صح؟
      </h2>
      <ul className="m-0 flex list-none justify-center gap-4 p-0">
        {active.map((p) => (
          <li key={p.id} className="flex flex-col items-center">
            <span className="figure text-[28px] font-extrabold leading-tight">
              {formatNumber(p.outOf)}
            </span>
            <span className="text-sm">{p.label.replace(/^ال/, '')}</span>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" className="btn btn-solid min-w-20" onClick={onConfirm}>
          صح
        </button>
        <button type="button" className="btn" onClick={() => onOpen(active[0]!.id)}>
          أعدّل
        </button>
      </div>
    </div>
  );
}

function CentreFigure({ summary }: { summary: GradeSummary }) {
  const { outcome, anyEntered, earned, preFinalOut, total, finalOut, finalOpenOut } = summary;

  if (!anyEntered) {
    return (
      <>
        <span className="figure dial-number" aria-hidden="true">
          ؟
        </span>
        <p className="max-w-40 text-base font-medium">دوس على قوس واكتب درجتك</p>
      </>
    );
  }

  const value = formatNumber(earned, 'down');
  const done = outcome.type === 'done';
  const shrink = value.length > 4 ? 0.62 : value.length > 2 ? 0.8 : 1;

  // What the figure is out of depends on which final parts are already in it.
  const outOfText = () => {
    if (finalOpenOut === 0) return `من ${formatNumber(total)}`;
    if (finalOpenOut === finalOut) return `من ${formatNumber(preFinalOut)} قبل الفاينل`;
    return `من ${formatNumber(total - finalOpenOut)} قبل باقي الفاينل`;
  };

  return (
    <>
      <p className="text-base font-medium">{done ? 'النتيجة' : 'معايا'}</p>
      <p className="figure dial-number">
        <bdi style={{ fontSize: `${shrink}em` }}>{value}</bdi>
      </p>
      <p className="font-display text-[clamp(16px,4.6cqw,20px)] font-semibold">
        {outOfText()}
      </p>
      {outcome.type === 'missing' && <p className="text-sm font-medium">لحد دلوقتي</p>}
    </>
  );
}
