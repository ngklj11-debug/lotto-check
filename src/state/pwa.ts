import { useSyncExternalStore } from 'preact/compat';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
interface PwaState {
  updateReady: boolean;
  canInstall: boolean;
  installed: boolean;
}

let state: PwaState = { updateReady: false, canInstall: false, installed: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true };
let prompt: InstallPrompt | null = null;
let registration: ServiceWorkerRegistration | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};

export const usePwa = () =>
  useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, () => state);

export async function startPwa(): Promise<void> {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    prompt = event as InstallPrompt;
    set({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => set({ canInstall: false, installed: true }));
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;

  registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null);
  if (!registration) return;
  const check = () => {
    if (registration?.waiting && navigator.serviceWorker.controller) set({ updateReady: true });
  };
  check();
  registration.addEventListener('updatefound', () => registration?.installing?.addEventListener('statechange', check));
}

/** 새 버전이 있으면 true */
export async function checkUpdate(): Promise<boolean> {
  if (!registration) return false;
  await registration.update();
  const installing = registration.installing;
  if (installing) {
    await new Promise<void>((resolve) =>
      installing.addEventListener('statechange', () => {
        if (installing.state !== 'installing') resolve();
      }),
    );
  }
  return Boolean(registration.waiting);
}

export function applyUpdate(): void {
  if (!registration?.waiting) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  registration.waiting.postMessage('SKIP_WAITING');
}

export async function install(): Promise<void> {
  await prompt?.prompt();
  await prompt?.userChoice;
  prompt = null;
  set({ canInstall: false });
}
