// Ensure Web Storage is available under Node 26+ when jsdom does not override
// Node's experimental localStorage stub without --localstorage-file.
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(String(key)) ? store.get(String(key))! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

if (typeof window !== 'undefined' && !window.localStorage) {
  const memLocal = createMemoryStorage();
  Object.defineProperty(window, 'localStorage', {
    value: memLocal,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: memLocal,
    configurable: true,
    writable: true,
  });
}

if (typeof window !== 'undefined' && !window.sessionStorage) {
  const memSession = createMemoryStorage();
  Object.defineProperty(window, 'sessionStorage', {
    value: memSession,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: memSession,
    configurable: true,
    writable: true,
  });
}
