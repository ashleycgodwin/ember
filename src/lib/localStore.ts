/**
 * A tiny localStorage-backed store that React can subscribe to
 * (via useSyncExternalStore). Used for contacts and thresholds.
 *
 * - On the server there is no localStorage, so it returns `serverValue`.
 * - Reads are cached, so React gets the same object until something changes.
 * - Broken or unreadable data falls back to `parse(undefined)` (the default)
 *   instead of crashing the app.
 */
export interface LocalStore<T> {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => T;
  getServerSnapshot: () => T;
  set: (value: T) => void;
  /** Forget the cached value so the next read goes back to localStorage */
  invalidate: () => void;
}

export function createLocalStore<T>(
  key: string,
  parse: (raw: unknown) => T,
  serverValue: T
): LocalStore<T> {
  let cache: T | undefined;
  const listeners = new Set<() => void>();

  function read(): T {
    try {
      const text = window.localStorage.getItem(key);
      return parse(text === null ? undefined : JSON.parse(text));
    } catch (error) {
      console.warn(`Ember: could not read "${key}" from localStorage.`, error);
      return parse(undefined);
    }
  }

  function notify() {
    listeners.forEach((listener) => listener());
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      // Pick up changes made in another browser tab
      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) {
          cache = undefined;
          listener();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },

    getSnapshot() {
      if (typeof window === "undefined") return serverValue;
      if (cache === undefined) cache = read();
      return cache;
    },

    getServerSnapshot() {
      return serverValue;
    },

    set(value) {
      cache = value;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (error) {
        // Storage full or blocked: the app keeps working for this visit
        console.warn(`Ember: could not save "${key}" to localStorage.`, error);
      }
      notify();
    },

    invalidate() {
      cache = undefined;
      notify();
    },
  };
}
