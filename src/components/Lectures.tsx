import { useReducedMotion } from 'motion/react';
import { marksUnit } from '../lib/arabic';
import { sectionProgress } from '../lib/sections';
import type { Lecture, Priority, Section } from '../store';
import { Burst } from './Burst';

const PRIORITY: Record<Priority, { label: string; className: string }> = {
  must: { label: 'لازم', className: 'bg-ink text-paper font-semibold' },
  important: { label: 'مهمة', className: 'bg-[var(--tag)] font-semibold' },
  last: { label: 'للآخر', className: 'text-muted' },
};

interface LecturesProps {
  sections: Section[];
  done: Record<string, boolean>;
  celebrating: string | null;
  onToggle: (section: Section, lecture: Lecture, box: HTMLInputElement) => void;
}

export function Lectures({ sections, done, celebrating, onToggle }: LecturesProps) {
  const reduce = useReducedMotion();

  return (
    <div>
      {sections.map((section) => {
        const progress = sectionProgress(section.lectures, done);
        return (
          <section
            key={section.id}
            id={`section-${section.id}`}
            aria-labelledby={`heading-${section.id}`}
            className="grid scroll-mt-6 gap-x-10 gap-y-3 border-t-2 border-ink py-6 lg:grid-cols-[300px_minmax(0,1fr)]"
          >
            <div className="relative flex items-start gap-4 lg:block">
              {celebrating === section.id && !reduce && <Burst />}
              {section.marks !== null && (
                <p className="flex min-w-16 flex-col items-center gap-1 lg:flex-row lg:items-baseline lg:gap-2">
                  <span className="figure text-[44px] font-extrabold leading-none lg:text-[56px]">
                    {section.marks}
                  </span>
                  <span className="text-base font-medium">{marksUnit(section.marks)}</span>
                  {section.marksEstimated && (
                    <span className="rounded-full border-[1.5px] border-current px-2 text-sm leading-6 text-muted">
                      تقدير
                    </span>
                  )}
                </p>
              )}
              <div className="min-w-0">
              <h3
                id={`heading-${section.id}`}
                tabIndex={-1}
                className="font-display text-xl font-bold leading-snug lg:mt-1 lg:text-[22px]"
              >
                <bdi>{section.title}</bdi>
              </h3>
              <p className="mt-1 flex items-center gap-2 text-sm">
                {progress.total === 0 ? (
                  <span className="text-muted">مفيش محاضرات هنا لسه</span>
                ) : progress.complete ? (
                  <span className="rounded-full bg-subject px-3 py-0.5 font-semibold text-on-subject">
                    خلصته
                  </span>
                ) : (
                  <span className="text-muted">
                    خلصت {progress.done} من {progress.total}
                  </span>
                )}
              </p>
              </div>
            </div>

            <ul className="m-0 list-none p-0">
              {section.lectures.map((lecture) => {
                const checked = done[lecture.id] ?? false;
                const priority = lecture.priority ? PRIORITY[lecture.priority] : null;
                return (
                  <li key={lecture.id} className="border-b border-rule last:border-b-0">
                    <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2 lg:gap-4">
                      <input
                        type="checkbox"
                        className="check"
                        data-lecture={lecture.id}
                        checked={checked}
                        onChange={(e) => onToggle(section, lecture, e.currentTarget)}
                      />
                      {priority && (
                        <span
                          className={`w-14 flex-none rounded-full py-0.5 text-center text-sm leading-6 ${priority.className}`}
                        >
                          {priority.label}
                        </span>
                      )}
                      <span
                        className={`min-w-0 flex-1 text-[17px] font-medium ${
                          checked ? 'text-muted line-through decoration-2' : ''
                        }`}
                      >
                        <bdi>{lecture.title}</bdi>
                        {lecture.marksLabel && (
                          <span className="block text-sm text-muted">{lecture.marksLabel}</span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
