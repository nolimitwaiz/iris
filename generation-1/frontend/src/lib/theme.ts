'use client';
import { useEffect, useState, useCallback } from 'react';

/**
 * Theme.
 *
 * Three settings, two outcomes. `system` is the default and is not a third look — it
 * resolves to light or dark and keeps resolving as the OS changes, including while the app
 * is open. Only an explicit choice is stored; picking `system` clears the key rather than
 * writing "system", so a device that later changes preference is followed rather than
 * pinned to whatever it happened to be on the day the user opened settings.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'iris_theme';

/** Kept in sync with the inline boot script in app/layout.tsx — see the note there. */
export function applyTheme(resolved: ResolvedTheme) {
  document.documentElement.setAttribute('data-theme', resolved);
  // Native form controls, scrollbars and the mobile URL bar read this.
  document.documentElement.style.colorScheme = resolved;
}

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readChoice(): ThemeChoice {
  const v = localStorage.getItem(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

/**
 * The theme actually in force, for code that cannot use CSS — the canvas surfaces.
 *
 * They paint with explicit rgba, so they need the resolved value rather than a variable,
 * and they must repaint when it changes. Watches the attribute the boot script and
 * useTheme both write, so a toggle anywhere updates every canvas.
 */
export function useResolvedTheme(): ResolvedTheme {
  const [theme, setTheme] = useState<ResolvedTheme>('dark');

  useEffect(() => {
    const read = (): ResolvedTheme =>
      document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    setTheme(read());
    const obs = new MutationObserver(() => setTheme(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  return theme;
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>('system');
  const [resolved, setResolved] = useState<ResolvedTheme>('dark');

  useEffect(() => {
    const c = readChoice();
    setChoice(c);
    setResolved(c === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : c);

    // Follow the OS live. Without this, "system" only tracks the OS at page load, which is
    // exactly when a scheduled light/dark switch would fail to show.
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      if (readChoice() !== 'system') return;
      const next: ResolvedTheme = mq.matches ? 'dark' : 'light';
      setResolved(prev => (prev === next ? prev : next));
      applyTheme(next);
    };

    mq.addEventListener('change', sync);
    // macOS switches at sunset, often while the tab is in the background — and a page
    // restored from bfcache never sees the change event at all. Re-resolving whenever the
    // tab comes forward catches both.
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const choose = useCallback((next: ThemeChoice) => {
    if (next === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);

    const r: ResolvedTheme = next === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : next;
    setChoice(next);
    setResolved(r);
    applyTheme(r);
  }, []);

  return { choice, resolved, choose };
}
