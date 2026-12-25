import { motion } from 'motion/react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Link } from 'react-router';
import { MiniRing } from '../components/MiniRing';
import { ThemeToggle } from '../components/ThemeToggle';
import { AddRow } from '../components/edit/fields';
import { addSubject, SubjectListEditor } from '../components/edit/SubjectListEditor';
import { dayCount } from '../lib/arabic';
import { daysUntil, formatExamDate } from '../lib/dates';
import { worldProps } from '../lib/world';
import { store, useCatalogue, useTheme, type Entry } from '../store';
import { byExam, todayPick } from '../store/catalogue';

export function HomePage() {
  const entries = useCatalogue();
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const now = new Date();
  const sorted = byExam(entries, now);

  useEffect(() => {
    document.title = 'المذاكرة';
  }, []);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="mx-auto max-w-[1280px] px-3 pb-12 pt-3 text-ink sm:px-6 lg:px-10 lg:pt-6">
      <header className="flex items-center gap-2">
        <h1 className="flex-1 font-display text-lg font-bold">المذاكرة</h1>
        {(entries.length > 0 || editing) && (
          <button type="button" className="quiet-btn" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? 'خلصت التعديل' : 'تعديل'}
          </button>
        )}
        <ThemeToggle theme={theme} onChange={store.setTheme} />
      </header>

      {editing ? (
        <main className="mt-6">
          <SubjectListEditor entries={entries} />
        </main>
      ) : entries.length === 0 ? (
        <main className="mx-auto mt-24 max-w-md text-center">
          <p className="font-display text-[32px] font-extrabold leading-snug">مفيش مواد لسه</p>
          <p className="mb-4 mt-2 text-muted">اكتب اسم أول مادة وابدأ.</p>
          <AddRow label="اسم المادة" action="أضف مادة" maxLength={60} onAdd={(name) => addSubject(entries, name)} />
        </main>
      ) : (
        <main>
          <Today entries={entries} now={now} />
          <ul className="home-grid" data-count={Math.min(sorted.length, 4)}>
            {sorted.map((entry, i) => (
              <Card key={entry.subject.id} entry={entry} rank={i} now={now} />
            ))}
          </ul>
        </main>
      )}
    </div>
  );
}

function Today({ entries, now }: { entries: Entry[]; now: Date }) {
  const pick = todayPick(entries, now);
  const lectures = entries.flatMap((e) =>
    e.subject.sections.flatMap((s) => s.lectures.map((l) => !!e.state.done[l.id])),
  );
  const line = 'mb-5 mt-6 font-display text-[24px] font-bold leading-snug lg:mb-8 lg:mt-8 lg:text-[36px]';

  if (!pick) {
    return (
      <p className={line} data-today="">
        {lectures.length === 0
          ? 'ضيف محاضرات عشان أقولك تذاكر إيه.'
          : lectures.every(Boolean)
            ? 'خلصت كل المحاضرات. برافو عليك.'
            : 'مفيش امتحان جاي فيه محاضرات ناقصة.'}
      </p>
    );
  }

  return (
    <p className={line} data-today="">
      النهارده ذاكر:{' '}
      <Link to={`/s/${pick.entry.subject.id}`} className="today-link inline-block">
        <bdi>{pick.lecture.title}</bdi>
      </Link>{' '}
      <span className="whitespace-nowrap text-muted">
        في <bdi>{pick.entry.subject.name}</bdi>
      </span>
    </p>
  );
}

function Card({ entry, rank, now }: { entry: Entry; rank: number; now: Date }) {
  const { subject, state } = entry;
  const lectures = subject.sections.flatMap((s) => s.lectures);
  const done = lectures.filter((l) => state.done[l.id]).length;
  const percent = lectures.length ? Math.floor((done / lectures.length) * 100) : 0;
  const days = daysUntil(state.examDate, now);
  const world = worldProps(subject.color);
  const longest = Math.max(3, ...subject.name.split(/\s+/).map((w) => w.length));

  const left =
    days === null
      ? 'لسه من غير ميعاد'
      : days < 0
        ? 'الامتحان عدّى'
        : days === 0
          ? 'الامتحان النهارده'
          : `باقي ${dayCount(days)}`;

  return (
    <li className="home-item" data-rank={rank}>
      <Link
        to={`/s/${subject.id}`}
        {...world}
        data-card={subject.id}
        className="world field bare home-card"
      >
        <motion.span
          layoutId={`field-${subject.id}`}
          className="backdrop"
          style={{ borderRadius: 32 }}
          aria-hidden="true"
        />
        <motion.div layoutId={`ring-${subject.id}`} className="home-ring">
          <MiniRing state={state} />
        </motion.div>
        <div className="home-name">
          <h2
            className="font-display font-extrabold leading-none tracking-tight [overflow-wrap:anywhere]"
            style={{ fontSize: `min(var(--name-size), ${(155 / longest).toFixed(1)}cqw)` }}
          >
            <bdi>{subject.name}</bdi>
          </h2>
          {subject.fullName && (
            <p className="home-full text-sm font-medium">
              <bdi>{subject.fullName}</bdi>
            </p>
          )}
        </div>
        <div className="home-foot">
          <p className="home-left mb-1 font-display font-bold leading-snug">{left}</p>
          {days !== null && days >= 0 && (
            <p className="text-sm font-medium">{formatExamDate(state.examDate!)}</p>
          )}
          <p className="mt-3 flex items-baseline justify-between gap-2 text-sm font-semibold">
            <span>
              {lectures.length === 0
                ? 'مفيش محاضرات لسه'
                : done === lectures.length
                  ? 'خلصت كل المحاضرات'
                  : `خلصت ${done} من ${lectures.length} محاضرة`}
            </span>
            {lectures.length > 0 && <bdi dir="ltr">{percent}%</bdi>}
          </p>
          <span className="meter" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </span>
        </div>
      </Link>
    </li>
  );
}
