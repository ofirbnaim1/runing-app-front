/**
 * Sets one query parameter of the current address in place (null removes it): no new history entry and no
 * re-render. A screen keeps what it shows (the week, an open card) there, so the browser's back button returns to it.
 */
export function replaceAddressParam(name: string, value: string | null): void {
  const location = globalThis.window?.location;
  const history = globalThis.window?.history;
  if (!location || !history) return;
  const url = new URL(location.href);
  if (url.searchParams.get(name) === value) return;
  if (value == null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

/** One query parameter of the current address, read as it is now (also after `replaceAddressParam`). */
export function readAddressParam(name: string): string | null {
  const href = globalThis.window?.location?.href;
  return href ? new URL(href).searchParams.get(name) : null;
}
