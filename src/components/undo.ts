/** Deletions that can still be taken back. */
export const UNDO_MS = 6000;

interface Toast {
  id: number;
  name: string;
  /** What happened to it. */
  verb: string;
  /** A newer offer with the same key replaces this one. */
  key?: string;
  undo: () => void;
}

let toasts: Toast[] = [];
let next = 0;
const listeners = new Set<() => void>();

const set = (value: Toast[]) => {
  toasts = value;
  listeners.forEach((listener) => listener());
};

const remove = (id: number) => set(toasts.filter((t) => t.id !== id));

export const undoToasts = {
  get: () => toasts,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  offer(name: string, undo: () => void, { verb = 'اتمسح', key }: { verb?: string; key?: string } = {}) {
    const id = ++next;
    const others = key ? toasts.filter((t) => t.key !== key) : toasts;
    set([...others, { id, name, verb, key, undo }]);
    setTimeout(() => remove(id), UNDO_MS);
  },
  dismiss(key: string) {
    if (toasts.some((t) => t.key === key)) set(toasts.filter((t) => t.key !== key));
  },
  run(id: number) {
    toasts.find((t) => t.id === id)?.undo();
    remove(id);
  },
};
