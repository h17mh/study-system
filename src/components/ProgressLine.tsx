import { Fragment } from 'react';
import type { Progress } from '../lib/progress';

/** Stays at the bottom of the screen while the lectures are on it. */
export function ProgressLine({ progress }: { progress: Progress }) {
  return (
    <div className="sticky bottom-3 z-20 mt-8 rounded-3xl bg-ink px-5 py-3 text-paper">
      <p className="font-display text-base font-bold sm:text-lg" role="status">
        {/* each sentence wraps as a unit */}
        {progress.message.split(/(?<=\.) /).map((sentence) => (
          <Fragment key={sentence}>
            <span className="inline-block">{sentence}</span>{' '}
          </Fragment>
        ))}
      </p>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {Array.from({ length: progress.total }, (_, i) => (
          <span
            key={i}
            className="h-2 flex-1 rounded-full transition-colors"
            style={{
              background:
                i < progress.done
                  ? 'var(--bar)'
                  : 'color-mix(in srgb, var(--paper) 28%, var(--ink))',
            }}
          />
        ))}
      </div>
    </div>
  );
}
