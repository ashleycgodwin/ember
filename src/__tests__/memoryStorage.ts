/**
 * Newer Node versions ship their own half-working localStorage that hides the
 * one jsdom provides, so tests swap in this simple in-memory stand-in.
 * (Real browsers are not affected.)
 */
export function installMemoryStorage(): void {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
    setItem: (key: string, value: string) => void data.set(key, String(value)),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
  });
}
