import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { SubjectEditor } from '../components/edit/SubjectEditor';
import { ExamMap } from '../components/ExamMap';
import { Flight, type FlightInfo } from '../components/Flight';
import { GradeHero } from '../components/GradeHero';
import { Lectures } from '../components/Lectures';
import { Mixed } from '../components/Mixed';
import { ProgressLine } from '../components/ProgressLine';
import { Summary } from '../components/Summary';
import { TopBar } from '../components/TopBar';
import { undoToasts } from '../components/undo';
import { daysUntil } from '../lib/dates';
import { progressFor } from '../lib/progress';
import { sectionProgress } from '../lib/sections';
import { worldProps } from '../lib/world';
import { store, useCatalogue, useTheme, type Lecture, type Section } from '../store';

const CELEBRATION_MS = 900;
const TITLE = 'mb-8 font-display text-[28px] font-extrabold leading-tight lg:mb-10 lg:text-[40px]';

export function SubjectPage() {
  const { subjectId = '' } = useParams();
  const entries = useCatalogue();
  const theme = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const reduce = useReducedMotion();
  const [flight, setFlight] = useState<FlightInfo | null>(null);
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [shown, setShown] = useState('');
  const entry = entries.find((e) => e.subject.id === subjectId);
  const endFlight = useCallback(() => setFlight(null), []);
  const wantsEdit = (location.state as { edit?: boolean } | null)?.edit === true;

  // The page stays mounted from one subject to the next so colours can morph.
  if (shown !== subjectId) {
    setShown(subjectId);
    setFlight(null);
    setCelebrating(null);
    setEditing(wantsEdit);
  }

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [subjectId]);

  const name = entry?.subject.name;
  useEffect(() => {
    if (name) document.title = `${name} · المذاكرة`;
  }, [name]);

  useEffect(() => {
    if (!celebrating) return;
    const timer = setTimeout(() => setCelebrating(null), CELEBRATION_MS);
    return () => clearTimeout(timer);
  }, [celebrating]);

  if (!entry) return <Navigate to="/" replace />;
  const { subject, state } = entry;

  const lectures = subject.sections.flatMap((s) => s.lectures);
  const progress = progressFor(
    sectionProgress(lectures, state.done).done,
    lectures.length,
    daysUntil(state.examDate, new Date()),
  );

  const toggle = (section: Section, lecture: Lecture, box: HTMLInputElement) => {
    const checked = box.checked;
    store.setLectureDone(subject.id, lecture.id, checked);
    if (!checked) {
      setCelebrating(null);
      return;
    }
    const after = sectionProgress(section.lectures, { ...state.done, [lecture.id]: true });
    if (after.complete) setCelebrating(section.id);
    if (section.marks !== null && !reduce) {
      const at = box.getBoundingClientRect();
      setFlight({
        key: performance.now(),
        sectionId: section.id,
        title: section.shortTitle,
        done: after.done,
        total: after.total,
        from: { x: at.left + at.width / 2, y: at.top + at.height / 2 },
      });
    }
  };

  const goToSection = (sectionId: string) => {
    const section = document.getElementById(`section-${sectionId}`);
    section?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    document.getElementById(`heading-${sectionId}`)?.focus({ preventScroll: true });
  };

  const remove = () => {
    navigate('/');
    undoToasts.offer(subject.name, store.deleteSubject(subject.id));
  };

  const hasMap = subject.sections.some((s) => (s.marks ?? 0) > 0);
  const world = worldProps(subject.color);

  return (
    <div className="world" {...world}>
      <GradeHero
        subject={subject}
        state={state}
        nav={<TopBar entries={entries} current={subject.id} theme={theme} onTheme={store.setTheme} />}
      />

      {/* the sheet of paper rising over the colour */}
      <motion.main
        className="relative -mt-10 rounded-t-[36px] bg-paper px-3 pb-10 pt-8 text-ink sm:px-6 lg:rounded-t-[56px] lg:px-10 lg:pt-12"
        initial={{ y: 48 }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 90, damping: 18 }}
      >
        <div className="mx-auto max-w-[1120px]">
          {hasMap && !editing && (
            <section aria-labelledby="map-title" className="mb-16">
              <h2 id="map-title" className={TITLE}>
                خريطة الامتحان
              </h2>
              <ExamMap sections={subject.sections} done={state.done} onSelect={goToSection} />
              {subject.sectionsNote && (
                <p className="mt-8 text-[15px] text-muted">
                  <Mixed text={subject.sectionsNote} />
                </p>
              )}
            </section>
          )}

          <section aria-labelledby="lectures-title">
            <div className="flex items-start justify-between gap-3">
              <h2 id="lectures-title" className={TITLE}>
                {editing ? 'تعديل المادة' : 'المحاضرات'}
              </h2>
              <button type="button" className="quiet-btn" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                {editing ? 'خلصت التعديل' : 'تعديل'}
              </button>
            </div>

            {editing ? (
              <SubjectEditor key={subject.id} subject={subject} onDelete={remove} />
            ) : (
              <>
                {subject.sections.length === 0 ? (
                  <p className="border-t-2 border-ink py-8 text-muted">
                    مفيش محاضرات لسه. دوس «تعديل» وضيف أقسام ومحاضرات.
                  </p>
                ) : (
                  <Lectures
                    sections={subject.sections}
                    done={state.done}
                    celebrating={celebrating}
                    onToggle={toggle}
                  />
                )}
                {subject.note && (
                  <p className="mt-4 text-[15px] text-muted">
                    <Mixed text={subject.note} />
                  </p>
                )}
                {lectures.length > 0 && <ProgressLine progress={progress} />}
              </>
            )}
          </section>

          <Summary key={subject.id} subjectId={subject.id} titleClass={TITLE} />
        </div>
      </motion.main>

      {flight && <Flight key={flight.key} flight={flight} onDone={endFlight} />}
    </div>
  );
}
