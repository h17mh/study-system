/** Deletions that can still be taken back. */
export const UNDO_MS = 6000;

interface Toast {
  id: number;
  name: string;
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
  offer(name: string, undo: () => void) {
    const id = ++next;
    set([...toasts, { id, name, undo }]);
    setTimeout(() => remove(id), UNDO_MS);
  },
  run(id: number) {
    toasts.find((t) => t.id === id)?.undo();
    remove(id);
  },
};
