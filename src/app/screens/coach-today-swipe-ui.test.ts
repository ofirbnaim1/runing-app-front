import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

// Owner 2026-12-20 (athlete cards on Today): the phone closes a card by swipe only, with no ✓ on the card;
// the computer shows the ✓ on every card that can close, always (never waiting for hover).
test('the ✓: none on a phone card, always there on a computer card', () => {
  const css = read('src/styles/glass.css');
  assert.match(css, /\.g-cm-athlete \.g-cm-handle \{ display: none; \}/);
  const desktop = css.slice(css.indexOf('/* Today, athlete cards on the computer'));
  assert.match(desktop, /\.g-cm-athlete \.g-cm-handle \{ display: inline-grid; \}/);
  assert.doesNotMatch(css, /\.g-cm-handle\s*\{[^}]*opacity:\s*0/);
  assert.doesNotMatch(css, /g-cm-swipe-hint/);
  // A late payment's ✓ means "paid": it is not the card's handle and stays on the phone.
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(inbox, /className="g-icon-btn g-cm-mini g-cm-handle" data-today-handle/);
  assert.match(inbox, /className="g-icon-btn g-cm-mini"\s+data-today-handle\s+data-testid="late-payment-paid"/);
});

test('a swipe closes only through the left-swipe rule, and a cancelled touch closes nothing', () => {
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(inbox, /const armed = swipeCloses\(dx, tone\)/);
  assert.match(inbox, /if \(closes\) onSwipe\(\)/);
  assert.match(inbox, /onPointerCancel=\{reset\}/);
  assert.doesNotMatch(inbox, /Math\.abs\(dx\) >= SWIPE_PX/);
});

test('rows that close only by review or approval say so', () => {
  const he = read('src/app/i18n/he/today.ts');
  assert.match(he, /"Closes only on review": "נסגר רק בבדיקה"/);
  assert.match(he, /"Closes only on approval": "נסגר רק באישור"/);
  assert.match(he, /"Handled · \{count\}": "טופל · \{count\}"/);
});
