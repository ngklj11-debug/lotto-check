import { useSyncExternalStore } from 'preact/compat';

const read = () => location.hash.replace(/^#\/?/, '');

export function useRoute(): string[] {
  const path = useSyncExternalStore((fn) => {
    window.addEventListener('hashchange', fn);
    return () => window.removeEventListener('hashchange', fn);
  }, read);
  return path.split('/').map(decodeURIComponent);
}

export function go(path: string, replace = false): void {
  if (replace) location.replace(`#/${path}`);
  else location.hash = `#/${path}`;
}
