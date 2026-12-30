import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { tenantStorageKey } from './tenantStorage';

export function usePersistentState<T>(
  key: string,
  initialValue: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const storageKey = tenantStorageKey(key);
  const [value, setValue] = useState<T>(() => {
    const fallback = typeof initialValue === 'function'
      ? (initialValue as () => T)()
      : initialValue;
    try {
      const stored = localStorage.getItem(storageKey);
      return stored === null ? fallback : JSON.parse(stored) as T;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Continue with in-memory state when browser storage is unavailable.
    }
  }, [key, storageKey, value]);

  return [value, setValue];
}
