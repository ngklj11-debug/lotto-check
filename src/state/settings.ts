import { useSyncExternalStore } from 'preact/compat';

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  /** 등록할 때 원본 사진도 저장 */
  keepPhotos: boolean;
  notify: boolean;
}

const KEY = 'lotto-check-settings';
const DEFAULTS: Settings = { theme: 'system', keepPhotos: true, notify: false };
const listeners = new Set<() => void>();
let current = load();

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : DEFAULTS.theme,
      keepPhotos: typeof saved.keepPhotos === 'boolean' ? saved.keepPhotos : DEFAULTS.keepPhotos,
      notify: saved.notify === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export function applyTheme(): void {
  const root = document.documentElement;
  if (current.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = current.theme;
  const color = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

export const getSettings = () => current;

export function setSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  applyTheme();
  listeners.forEach((fn) => fn());
}

export function useSettings(): Settings {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getSettings);
}
