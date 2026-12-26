import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { syncInfo, useSync } from '../store';
import { undoToasts } from './undo';

/** Saving trouble, recovery news and undo offers, stacked at the top. */
export function Notices() {
  const { status, notice, conflict } = useSync();
  const toasts = useSyncExternalStore(undoToasts.subscribe, undoToasts.get);
  const newest = useRef<HTMLButtonElement>(null);
  const last = toasts[toasts.length - 1]?.id;

  // A deleted row takes the focus with it; hand it to the way back.
  useEffect(() => {
    if (last !== undefined) newest.current?.focus({ preventScroll: true });
  }, [last]);

  return (
    <div className="pointer-events-none fixed inset-x-3 top-3 z-[60] mx-auto flex max-w-[520px] flex-col items-stretch gap-2">
      {status === 'unsaved' && (
        <p role="status" className="note" data-notice="unsaved">
          في تعديلات لسه متحفظتش. بحاول تاني، سيب الصفحة مفتوحة.
        </p>
      )}
      {notice && (
        <div role="alert" className="note" data-notice={notice.kind}>
          <p>
            {notice.kind === 'recovered'
              ? 'ملف الحفظ كان بايظ، فرجّعت آخر نسخة احتياطية.'
              : 'ملف الحفظ كان بايظ ومفيش نسخة سليمة، فبدأت من جديد.'}{' '}
            الملف القديم موجود باسم <bdi dir="ltr">{notice.aside}</bdi>
          </p>
          <button type="button" className="note-btn" onClick={syncInfo.dismiss}>
            تمام
          </button>
        </div>
      )}
      {conflict && (
        <div role="alert" className="note" data-notice="conflict">
          <p>نفس الحاجة اتعدلت في تاب تاني. خدت اللي هنا.</p>
          <button type="button" className="note-btn" onClick={syncInfo.dismiss}>
            تمام
          </button>
        </div>
      )}
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            role="status"
            className="note"
            data-notice="undo"
            initial={{ y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <p className="min-w-0 [overflow-wrap:anywhere]">
              {toast.verb} <bdi>{toast.name}</bdi>
            </p>
            <button
              ref={toast.id === last ? newest : undefined}
              type="button"
              className="note-btn"
              onClick={() => undoToasts.run(toast.id)}
            >
              تراجع
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
