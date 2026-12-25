import { Fragment } from 'react';
import { joinArabic } from '../../lib/arabic';
import { isUnusualTotal, type GradeSummary } from '../../lib/grades';
import { formatNumber } from '../../lib/numbers';

export interface VerdictText {
  headline: string;
  detail: string | null;
}

/** The one sentence that says where the target stands. */
export function verdictText(summary: GradeSummary, splitFinal: boolean): VerdictText {
  const { outcome, total, finalOut } = summary;
  const say = (headline: string, detail: string | null = null) => ({ headline, detail });

  switch (outcome.type) {
    case 'missing':
      return say(
        `ناقص درجة ${joinArabic(outcome.parts.map((p) => p.label))}`,
        'اكتبها وأقولك محتاج كام',
      );
    case 'reached':
      return say('وصلت للهدف قبل الفاينل');
    case 'impossible': {
      const max = formatNumber(outcome.max, 'down');
      const of = isUnusualTotal(total) ? ` من ${formatNumber(total)}` : '';
      return say('الهدف ده مش ممكن', `أقصى حاجة توصلها ${max}${of}`);
    }
    case 'need': {
      const where = !splitFinal
        ? 'الفاينل'
        : outcome.outOf < finalOut
          ? 'باقي الفاينل'
          : 'الفاينل كله';
      return say(
        `محتاج ${formatNumber(outcome.needed, 'up')} من ${formatNumber(outcome.outOf)} في ${where}`,
        `(${formatNumber(outcome.percent, 'up', 1)}%)`,
      );
    }
    case 'done': {
      // Rounded toward the target's side so a near miss is never shown as a hit.
      if (Math.abs(outcome.delta) < 1e-9) return say('جبت هدفك بالظبط');
      return outcome.delta > 0
        ? say(`فوق هدفك بـ ${formatNumber(outcome.delta, 'down')}`)
        : say(`أقل من هدفك بـ ${formatNumber(-outcome.delta, 'up')}`);
    }
  }
}

export function Verdict({
  summary,
  target,
  splitFinal,
}: {
  summary: GradeSummary;
  target: number;
  splitFinal: boolean;
}) {
  const { headline, detail } = verdictText(summary, splitFinal);
  return (
    <div className="text-center" aria-live="polite" aria-atomic="true">
      <p className="text-base font-semibold">
        هدفك <bdi dir="ltr">{target}%</bdi>
      </p>
      <p className="font-display text-[22px] font-bold leading-snug sm:text-[28px]">
        {/* "X من Y" and "في ..." each stay whole when the line has to break */}
        {headline.split(/ (?=في )/).map((phrase) => (
          <Fragment key={phrase}>
            <span className="inline-block">{phrase}</span>{' '}
          </Fragment>
        ))}
      </p>
      {detail && (
        <p className="text-base font-medium">
          <bdi>{detail}</bdi>
        </p>
      )}
      {isUnusualTotal(summary.total) && (
        <p className="mt-1 text-sm">المجموع {formatNumber(summary.total)}، مش 100</p>
      )}
    </div>
  );
}
