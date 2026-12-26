import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  addSummaries,
  dismissFailed,
  fileAddress,
  fileSize,
  loadSummaries,
  removeSummary,
  replaceSummary,
  useSummaries,
} from '../lib/summaries';
import { MAX_PDF_BYTES } from '../shared/summary';

/** A sheet with a folded corner. */
function Sheet({ className }: { className: string }) {
  return (
    <svg
      className={`flex-none ${className}`}
      viewBox="0 0 44 56"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 2h22l14 14v34a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" />
      <path d="M28 2v14h14M11 28h22M11 37h22M11 45h13" />
    </svg>
  );
}

const hasFiles = (event: { dataTransfer: DataTransfer | null }) =>
  event.dataTransfer?.types.includes('Files') ?? false;

/** A subject's PDF summaries. Mount it keyed by subject. */
export function Summary({ subjectId, titleClass }: { subjectId: string; titleClass: string }) {
  const { files, upload, failed, problem } = useSummaries(subjectId);
  const adder = useRef<HTMLInputElement>(null);
  const changer = useRef<HTMLInputElement>(null);
  /** The file the next choice in `changer` takes the place of. */
  const replacing = useRef('');
  const [over, setOver] = useState(false);
  const first = useRef<HTMLAnchorElement>(null);
  const fromEmpty = useRef(false);
  const some = !!files?.length;

  // The button that started a first upload is gone once it succeeds.
  useEffect(() => {
    if (!some || !fromEmpty.current) return;
    fromEmpty.current = false;
    first.current?.focus({ preventScroll: true });
  }, [some]);

  // A file dropped just beside the target must not replace the app with it.
  useEffect(() => {
    const hold = (event: globalThis.DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    window.addEventListener('dragover', hold);
    window.addEventListener('drop', hold);
    return () => {
      window.removeEventListener('dragover', hold);
      window.removeEventListener('drop', hold);
    };
  }, []);

  const add = (chosen: FileList | null) => {
    if (chosen && files !== undefined) void addSummaries(subjectId, Array.from(chosen));
  };
  const dragOver = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setOver(true);
  };
  const progress =
    upload && (upload.total > 1 ? `بيترفع ${upload.at} من ${upload.total}...` : 'بيترفع...');

  return (
    <section
      aria-labelledby="summary-title"
      className="mt-16"
      data-summary
      onDragEnter={dragOver}
      onDragOver={dragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        add(e.dataTransfer.files);
      }}
    >
      <h2 id="summary-title" className={titleClass}>
        الملخص
      </h2>
      <input
        ref={adder}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        data-add
        onChange={(e) => {
          add(e.currentTarget.files);
          // so that choosing the same file again counts
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={changer}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        data-change
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) void replaceSummary(subjectId, replacing.current, file);
          e.currentTarget.value = '';
        }}
      />

      <div className="summary-zone" data-over={over}>
        {files === undefined ? (
          !problem && <p className="py-8 text-muted">ثواني</p>
        ) : files.length === 0 ? (
          <button
            type="button"
            className="summary-empty"
            onClick={() => {
              fromEmpty.current = true;
              adder.current?.click();
            }}
          >
            <Sheet className="h-14 w-11" />
            <span className="min-w-0">
              <span className="block font-display text-xl font-bold">
                {progress ?? 'ارفع ملخص المادة'}
              </span>
              <span className="mt-1 block text-[15px] text-muted">
                دوس هنا، أو اسحب ملفات <bdi>PDF</bdi> وسيبها.{' '}
                <span className="inline-block">
                  الملف لحد {MAX_PDF_BYTES / 1024 / 1024} ميجا.
                </span>
              </span>
            </span>
          </button>
        ) : (
          <>
            <ul className="field summary-list">
              {files.map((file, index) => (
                <li key={file.v} className="summary-row">
                  <a
                    ref={index === 0 ? first : undefined}
                    className="summary-file"
                    href={fileAddress(subjectId, file)}
                    target="_blank"
                    rel="noopener"
                  >
                    <Sheet className="h-10 w-8" />
                    <span className="min-w-0 flex-1">
                      <span className="summary-name">
                        <bdi>{file.name}</bdi>
                      </span>
                      <span className="block text-[15px]">
                        {fileSize(file.size)}
                        <span className="sr-only"> · بيفتح في تاب جديد</span>
                      </span>
                    </span>
                    <span className="btn btn-solid" aria-hidden="true">
                      افتح
                    </span>
                  </a>
                  <span className="ms-auto flex flex-none gap-2">
                    <button
                      type="button"
                      className="btn summary-act"
                      aria-label={`غيّر ${file.name}`}
                      onClick={() => {
                        replacing.current = file.v;
                        changer.current?.click();
                      }}
                    >
                      غيّر
                    </button>
                    <button
                      type="button"
                      className="btn summary-act"
                      aria-label={`امسح ${file.name}`}
                      onClick={() => void removeSummary(subjectId, file)}
                    >
                      امسح
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className="summary-more" onClick={() => adder.current?.click()}>
              <svg className="h-5 w-5 flex-none" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  d="M10 3v14M3 10h14"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
              <span className="font-display text-lg font-bold">ضيف ملف كمان</span>
              <span className="text-[15px] text-muted">
                أو اسحب ملفات <bdi>PDF</bdi> هنا
              </span>
            </button>
          </>
        )}
      </div>

      <p role="status" className="text-[15px] font-semibold [&:not(:empty)]:mt-3">
        {some && progress}
      </p>

      {failed.length > 0 && (
        <div role="alert" className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {failed.length > 1 ? 'الملفات دي مترفعتش:' : 'الملف ده مترفعش:'}
            </p>
            <ul className="mt-1">
              {failed.map((f, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  <bdi>{f.name}</bdi>: {f.why}
                </li>
              ))}
            </ul>
          </div>
          <button type="button" className="quiet-btn" onClick={() => dismissFailed(subjectId)}>
            تمام
          </button>
        </div>
      )}

      {problem && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3">
          <p className="font-semibold">{problem}</p>
          {files === undefined && (
            <button type="button" className="quiet-btn" onClick={() => void loadSummaries(subjectId)}>
              جرّب تاني
            </button>
          )}
        </div>
      )}
    </section>
  );
}
