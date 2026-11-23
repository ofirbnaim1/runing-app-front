import { useSyncExternalStore } from 'react';

// The title of the screen on show. <PageHeader> publishes it, the coach top bar reads it, so the
// bar always carries the same words as the menu item and the screen (docs/redesign-components.md).
// Plain module state: one screen is on show at a time.

let currentTitle = '';
const listeners = new Set<() => void>();

export function getPageTitle(): string {
  return currentTitle;
}

export function setPageTitle(title: string): void {
  const next = title.trim();
  if (next === currentTitle) return;
  currentTitle = next;
  listeners.forEach((listener) => listener());
}

/** Clears the title, but only if `title` is still the one on show (a newer screen may have replaced it). */
export function clearPageTitle(title: string): void {
  if (currentTitle === title.trim()) setPageTitle('');
}

export function subscribePageTitle(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The plain-text subtitle of the screen on show. On the computer the coach's title row shows it beside the title.
let currentSubtitle = '';

export function getPageSubtitle(): string {
  return currentSubtitle;
}

export function setPageSubtitle(subtitle: string): void {
  const next = subtitle.trim();
  if (next === currentSubtitle) return;
  currentSubtitle = next;
  listeners.forEach((listener) => listener());
}

export function clearPageSubtitle(subtitle: string): void {
  if (currentSubtitle === subtitle.trim()) setPageSubtitle('');
}

export function usePageSubtitle(): string {
  return useSyncExternalStore(subscribePageTitle, getPageSubtitle, () => '');
}

export function usePageTitle(): string {
  return useSyncExternalStore(subscribePageTitle, getPageTitle, () => '');
}
