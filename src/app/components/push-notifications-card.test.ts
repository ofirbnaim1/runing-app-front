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
      preferences: { workoutCompleted: true, eveningReport: true, workoutChanges: true, tomorrowReminder: true },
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
    assert.match(on, /כשמתאמן מסיים אימון מתוזמן/);
    assert.match(on, /דו״ח ערב יומי/);
    assert.match(on, /name="workoutCompleted"/);
    assert.match(on, /name="eveningReport"/);
    assert.doesNotMatch(on, /name="workoutChanges"/);
    assert.doesNotMatch(on, /name="tomorrowReminder"/);
    assert.match(on, /role="switch"[^>]*checked=""/);
    const allOff = { workoutCompleted: false, eveningReport: false, workoutChanges: false, tomorrowReminder: false };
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
    const onlyReport = render('enabled', { preferences: { ...allOff, eveningReport: true } });
    assert.match(onlyReport, /name="eveningReport"[^>]*checked=""|checked=""[^>]*name="eveningReport"/);
    assert.doesNotMatch(onlyReport, /name="workoutCompleted"[^>]*checked=""|checked=""[^>]*name="workoutCompleted"/);

    // The weekly suggestions push: day chips and a half-hour stepper, only while it is on.
    const withSchedule = render('enabled', { preferences: { ...allOff, suggestionsReady: true, suggestionsReadyDay: 2, suggestionsReadyTime: '07:30' } });
    assert.match(withSchedule, /ההצעות לשבוע הבא מוכנות/);
    assert.match(withSchedule, /data-suggestions-schedule/);
    assert.match(withSchedule, /aria-checked="true"[^>]*>ג׳</);
    assert.match(withSchedule, /data-suggestions-time="">07:30</);
    assert.doesNotMatch(render('enabled', { preferences: { ...allOff, suggestionsReady: false } }), /data-suggestions-schedule/);
    assert.doesNotMatch(render('enabled', { audience: 'athlete', preferences: { ...allOff, suggestionsReady: true } }), /ההצעות לשבוע הבא/);

    // Athletes get their own toggles and copy.
    const athlete = render('enabled', { audience: 'athlete' });
    assert.match(athlete, /שינויים באימונים/);
    assert.match(athlete, /תזכורת ערב לאימון של מחר/);
    assert.match(athlete, /name="workoutChanges"/);
    assert.match(athlete, /name="tomorrowReminder"/);
    assert.doesNotMatch(athlete, /name="workoutCompleted"/);
    assert.doesNotMatch(athlete, /כשמתאמן מסיים/);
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
  assert.match(settings, /<PushNotificationsCard audience=\{isAthlete \? 'athlete' : 'coach'\} collapsible defaultOpen=\{false\} \/>/);
  assert.doesNotMatch(settings, /!isAthlete \? <PushNotificationsCard/);
});

test('toggling sends only the changed preference', () => {
  const card = readFileSync('src/app/components/PushNotificationsCard.tsx', 'utf8');
  assert.match(card, /updateNotificationPreferences\(\{ \[key\]: next \}\)/);
});
