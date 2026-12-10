import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the notifications card renders each support state with the right controls', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  // The Vite-loaded module graph has its own i18n instance, so the language is set through it.
  const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  i18n.setLang('he');
  try {
    const mod = await server.ssrLoadModule('/src/app/components/PushNotificationsCard.tsx');
    const noop = () => undefined;
    const render = (state: string, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(mod.PushNotificationsCardView as never, {
      state, audience: 'coach', busy: false, error: '', message: '',
      preferences: { workoutCompleted: true, workoutChanges: true, tomorrowReminder: true, workoutComments: true },
      onEnable: noop, onDisable: noop, onTest: noop, onTogglePreference: noop, ...extra,
    } as never));

    const can = render('can-enable');
    assert.match(can, /התראות לטלפון/);
    assert.match(can, /הפעלת התראות/);
    assert.match(can, /min-h-11/);
    assert.doesNotMatch(can, /role="switch"/);

    const on = render('enabled');
    assert.match(on, /שליחת התראת בדיקה/);
    assert.match(on, /כיבוי במכשיר הזה/);
    assert.match(on, /כשספורטאי מסיים אימון משובץ/);
    assert.doesNotMatch(on, /דו״ח ערב/);
    assert.match(on, /name="workoutCompleted"/);
    assert.match(on, /name="workoutComments"/);
    assert.doesNotMatch(on, /name="eveningReport"/);
    assert.doesNotMatch(on, /name="workoutChanges"/);
    assert.doesNotMatch(on, /name="tomorrowReminder"/);
    assert.match(on, /role="switch"[^>]*checked=""/);
    const allOff = { workoutCompleted: false, workoutChanges: false, tomorrowReminder: false, workoutComments: false, birthdays: false };
    const off = render('enabled', { preferences: allOff });
    assert.doesNotMatch(off, /checked=""/);
    // Every type off: the test cannot be sent, and the card says why.
    assert.match(off, /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*שליחת התראת בדיקה/);
    assert.match(off, /כל סוגי ההתראות כבויים/);
    assert.doesNotMatch(on, /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*שליחת התראת בדיקה/);
    assert.doesNotMatch(on, /כל סוגי ההתראות כבויים/);
    // Only the other audience's types on still counts as all off.
    assert.match(render('enabled', { audience: 'athlete', preferences: { ...allOff, workoutCompleted: true } }), /כל סוגי ההתראות כבויים/);
    // Each switch follows its own preference.
    const onlyMessages = render('enabled', { preferences: { ...allOff, workoutComments: true } });
    assert.match(onlyMessages, /name="workoutComments"[^>]*checked=""|checked=""[^>]*name="workoutComments"/);
    assert.doesNotMatch(onlyMessages, /name="workoutCompleted"[^>]*checked=""|checked=""[^>]*name="workoutCompleted"/);

    // Athletes get their own toggles and copy.
    const athlete = render('enabled', { audience: 'athlete' });
    assert.match(athlete, /שינויים באימונים/);
    assert.match(athlete, /תזכורת ערב לאימון של מחר/);
    assert.match(athlete, /name="workoutChanges"/);
    assert.match(athlete, /name="tomorrowReminder"/);
    assert.doesNotMatch(athlete, /name="workoutCompleted"/);
    assert.doesNotMatch(athlete, /כשספורטאי מסיים/);
    // The birthday push reaches every athlete by default: no switch on the athlete's card.
    assert.doesNotMatch(athlete, /name="birthdays"/);
    assert.doesNotMatch(athlete, /יום ההולדת שלך|ברכת יום הולדת/);
    assert.match(render('can-enable', { audience: 'athlete' }), /המאמן משנה את התוכנית/);
    assert.match(athlete, /min-h-12/);
    assert.doesNotMatch(on, /הפעלת התראות/);

    const ios = render('ios-install');
    assert.match(ios, /מסך הבית/);
    assert.match(ios, /<ol/);
    assert.doesNotMatch(ios, /<button/);

    assert.match(render('denied'), /חסומות/);
    assert.doesNotMatch(render('denied'), /<button/);
    assert.match(render('unsupported'), /data-push-state="unsupported"/);
    assert.match(render('server-disabled'), /עדיין לא זמינות/);
    assert.doesNotMatch(render('server-disabled'), /<button/);

    assert.match(render('can-enable', { error: 'boom' }), /role="alert"[^>]*>boom</);
    assert.match(render('enabled', { message: 'ok' }), /role="status"[^>]*>ok</);
  } finally {
    i18n.setLang('en');
    await server.close();
  }
});

test('You shows the card to coaches and athletes, each with their own toggles', () => {
  const settings = readFileSync('src/app/screens/Me.tsx', 'utf8');
  assert.match(settings, /<PushNotificationsCard audience="athlete" collapsible defaultOpen=\{false\} \/>/);
  // Coaches: a row with the device status chip (phone opens a sheet, computer folds the card, closed by default).
  assert.match(settings, /<PushNotificationsCard audience="coach" layout="row" \/>/);
  const card = readFileSync('src/app/components/PushNotificationsCard.tsx', 'utf8');
  assert.match(card, /tone="actual">\{t\('On on this device'\)\}/);
  assert.match(card, /tone="missed">\{t\('Off'\)\}/);
  assert.match(card, /data-testid="me-push-row"/);
  assert.match(card, /data-testid="me-push-sheet"/);
  assert.match(card, /storageId="settings\.notifications\.coach"[\s\S]*?defaultOpen=\{false\}/);
  assert.match(card, /\{t\('Always sent'\)\}/);
});

test('toggling sends only the changed preference', () => {
  const card = readFileSync('src/app/components/PushNotificationsCard.tsx', 'utf8');
  assert.match(card, /updateNotificationPreferences\(\{ \[key\]: next \}\)/);
});
