import { useMemo, useSyncExternalStore } from 'react';
import { emptyState, type Theme } from '../shared/state';
import { buildCatalogue } from './catalogue';
import { content } from './content';
import { createStudyStore } from './store';
import { load, startSync, syncInfo } from './sync';

export const store = createStudyStore(content, emptyState());

export const useStudy = () => useSyncExternalStore(store.subscribe, store.getState);

/** The live subjects in the user's order. */
export function useCatalogue() {
  const state = useStudy();
  return useMemo(() => buildCatalogue(content, state), [state]);
}

export const useSync = () => useSyncExternalStore(syncInfo.subscribe, syncInfo.get);

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

export function useTheme(): Theme {
  const system = useSyncExternalStore(
    (listener) => {
      darkQuery.addEventListener('change', listener);
      return () => darkQuery.removeEventListener('change', listener);
    },
    () => (darkQuery.matches ? 'dark' : 'light'),
  );
  return useStudy().theme ?? system;
}

let booting: Promise<void> | null = null;

/** Loads once. Saving only starts after the saved state has been read. */
export function boot(): Promise<void> {
  booting ??= load().then(
    (loaded) => {
      store.replace(loaded.state);
      startSync(store, loaded);
    },
    (error) => {
      booting = null;
      throw error;
    },
  );
  return booting;
}

export { content, syncInfo };
export type { Lecture, Priority, Section } from './content';
export type { Entry, Subject, SubjectState } from './catalogue';
export type { Theme };
