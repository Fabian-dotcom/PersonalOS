/**
 * modules/core/storage.ts – Plattform-Adapter für lokale Persistenz.
 *
 * G4: Der Core ist die einzige Datenschnittstelle – auch für Storage.
 * React Native: @react-native-async-storage/async-storage
 * Web (Dashboard/PWA): localStorage (Wrapper mit gleicher API)
 *
 * So bleiben api.ts/registry.ts plattformneutral und der Web-Build
 * schlägt nicht fehl, weil RN-Module nicht auflösbar sind.
 */

export interface KVStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  multiGet(keys: string[]): Promise<[string, string | null][]>;
  multiSet(pairs: [string, string][]): Promise<void>;
}

/** React Native? (nicht Window, nicht document) */
const isNative =
  typeof window === 'undefined' ||
  typeof document === 'undefined' ||
  (globalThis as any).__expo !== undefined ||
  (typeof navigator !== 'undefined' && navigator.product === 'ReactNative');

function webStorage(): KVStorage {
  const ls = typeof localStorage !== 'undefined' ? localStorage : undefined;
  return {
    async getItem(key) { return ls?.getItem(key) ?? null; },
    async setItem(key, value) { ls?.setItem(key, value); },
    async multiGet(keys) {
      return keys.map(k => [k, ls?.getItem(k) ?? null] as [string, string | null]);
    },
    async multiSet(pairs) { pairs.forEach(([k, v]) => ls?.setItem(k, v)); },
  };
}

function nativeStorage(): KVStorage {
  // Lazy: nur in RN importieren (Web-Bundle zieht das Modul nicht an)
  const dynRequire = (globalThis as any).require;
  const AsyncStorage = dynRequire('@react-native-async-storage/async-storage').default;
  return {
    getItem: (k) => AsyncStorage.getItem(k),
    setItem: (k, v) => AsyncStorage.setItem(k, v),
    multiGet: (keys) => AsyncStorage.multiGet(keys),
    multiSet: (pairs) => AsyncStorage.multiSet(pairs),
  };
}

export const storage: KVStorage = (() => {
  try {
    return isNative ? nativeStorage() : webStorage();
  } catch {
    return webStorage();
  }
})();
