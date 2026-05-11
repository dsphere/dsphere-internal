import { useEffect, useRef } from 'react';

type HotkeyMap = Record<string, () => void>;

const isInputFocused = () => {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable === true;
};

const isPaletteOpen = () => !!document.getElementById('quick-command-input');

export function useHotkeys(keymap: HotkeyMap, deps: unknown[] = []) {
  const keymapRef = useRef(keymap);
  keymapRef.current = keymap;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.repeat || isInputFocused() || isPaletteOpen()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const fn = keymapRef.current[e.key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
     
  }, deps);
}
