import type { EvenAppBridge } from '@evenrealities/even_hub_sdk';

const KEYS = ['hevy_api_key', 'tutorial_seen'] as const;
export type StorageKey = typeof KEYS[number];

const cache = new Map<string, string>();
let boundBridge: EvenAppBridge | null = null;

export async function initStorage(bridge: EvenAppBridge | null): Promise<void> {
  boundBridge = bridge;
  if (bridge) {
    for (const k of KEYS) {
      try {
        const v = await bridge.getLocalStorage(k);
        if (v) cache.set(k, v);
      } catch {
        // bridge storage not yet ready — fall through to window.localStorage
      }
    }
  }
  for (const k of KEYS) {
    if (!cache.has(k)) {
      const fallback = window.localStorage.getItem(k);
      if (fallback) cache.set(k, fallback);
    }
  }
}

export function getItem(key: StorageKey): string | null {
  return cache.get(key) ?? null;
}

export async function setItem(key: StorageKey, value: string): Promise<void> {
  cache.set(key, value);
  window.localStorage.setItem(key, value);
  if (boundBridge) {
    try {
      await boundBridge.setLocalStorage(key, value);
    } catch {
      // ignore — localStorage fallback remains
    }
  }
}

export async function clearItem(key: StorageKey): Promise<void> {
  cache.delete(key);
  window.localStorage.removeItem(key);
  if (boundBridge) {
    try {
      await boundBridge.setLocalStorage(key, '');
    } catch {
      // ignore
    }
  }
}
