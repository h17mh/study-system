import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Notices } from './components/Notices';
import { HomePage } from './pages/HomePage';
import { SubjectPage } from './pages/SubjectPage';
import { boot, useTheme } from './store';

const RETRY_MS = 2000;

export function App() {
  const theme = useTheme();
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Counts failed loads, so that each failure schedules the next try.
  const [failures, setFailures] = useState(0);

  const start = useCallback(() => {
    boot().then(
      () => setStatus('ready'),
      () => {
        setStatus('failed');
        setFailures((n) => n + 1);
      },
    );
  }, []);

  useEffect(() => {
    if (status === 'ready') return;
    const timer = setTimeout(start, failures === 0 ? 0 : RETRY_MS);
    return () => clearTimeout(timer);
  }, [failures, status, start]);

  if (status === 'loading') return null;
  if (status === 'failed') {
    return (
      <main role="alert" className="mx-auto max-w-md px-4 pt-[20vh] text-center">
        <h1 className="font-display text-[28px] font-extrabold leading-snug">
          مش قادر أقرا اللي متحفظ
        </h1>
        <p className="mt-3">
          اتأكد إن الشاشة السودا بتاعة <bdi dir="ltr">start.bat</bdi> مفتوحة. بحاول تاني لوحدي.
        </p>
        <button type="button" className="quiet-btn mt-5" onClick={start}>
          حاول دلوقتي
        </button>
      </main>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/s/:subjectId" element={<SubjectPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Notices />
    </MotionConfig>
  );
}
