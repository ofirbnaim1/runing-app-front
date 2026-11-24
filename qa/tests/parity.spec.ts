import fs from 'node:fs';
import { test, expect, devices, type Browser, type Locator, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { athlete, authFile, seed, PARITY_SCREENS } from './qa-env';

// Owner rule (2026-10-31): every capability on the phone must exist on the computer, and the other way round.
// Each screen is opened on both and explored the same way: every tab, every menu, and the second layer a user
// opens from it (an athlete's peek, a board workout, a Library workout). Then what a user can do and see there
// is compared: the screens its links lead to, the actions its buttons, tabs and menu items offer, and the words
// it shows. Layout may differ: an action counts as present on the other side when its words are visible
// anywhere there, in any explored state. Two more checks: content a responsive class hides on one side only
// (a table column, a badge), and text only a mouse reaches (a title tooltip has no tap on a phone).
// Read-only: tabs, menus and peeks are opened, nothing is saved.

// Labels that are only how a platform shows the same thing, not a capability of their own.
const PLATFORM_ONLY: RegExp[] = [
  /^(סגירה|סגור|חזרה|חזור|ביטול|הבא|הקודם|תפריט|עוד|יותר|פעולות נוספות|⋯|…|×|‹|›|<|>)$/,
  /^(הצג|הסתר) (תפריט|סרגל)/,
  // Panes the computer shows side by side and the phone stacks; tiles or a list on the phone, one table on the computer.
  /^(כיווץ|הרחבה|קיפול הרשימה|פתיחת הרשימה|פתיחה בחלון|תצוגת (רשימה|כרטיסים|אריחים))$/,
  // The computer's table picks its columns; the phone's tile peek shows every one of them.
  /^עמודות$/,
  // A loading state one read caught and the other did not: the same button ("רענון").
  /^(מרענן|טוען|שומר|שולח|מעדכן)(\.\.\.|…)$/,
  // A peek steps between athletes; on the computer every row is on the screen.
  /^הספורטאי\/ת (הקודם\/ת|הבא\/ה)$/,
];
// Hints for a gesture of one platform ("החלקה לצדדים…").
const GESTURE_HINT = /החלק|גרור|גרירה|רחפו|ריחוף|הקישו/;

// Same capability, other words or another gesture, either way round. Each entry names where the other side has it.
const SAME_CAPABILITY: { screen: RegExp; action: RegExp; where: string }[] = [
  { screen: /^athlete-run-planned$/, action: /^(תגובה .+|תשובה|העתקה|אפשרויות הודעה)$/, where: 'long-press on a chat bubble' },
  { screen: /^coach-athletes$/, action: /^(פתיחה|פתיחת הספורטאי\/ת)$/, where: 'row menu "פתיחה" = peek "פתיחת הספורטאי/ת"' },
  // The computer's board has the Library beside it; the phone reaches it from a day ("אימון נוסף ביום הזה") and its own tab.
  { screen: /^coach-assignments$/, action: /^(משפחות|כל האימונים|אחרונים|ריצה-הליכה|קל|התאוששות|טמפו|אינטרוולים|Repetitions|פארטלק|פרוגרשיין|עליות|Strides|מבחן|תחרות|סינון|נפח|א׳–ת׳|שלי|שימוש|ריצה ארוכה|שיבוץ אימון|אימון נוסף ביום הזה)$/, where: 'the Library pane = the phone Library tab' },
];

// The second layer of a screen, opened the way each platform opens it. A step that finds nothing is skipped
// (an empty week has no workout to open): a drill never fails the test, it only adds what it found.
type Step = (page: Page) => Promise<unknown>;
const tap = (selector: string): Step => (page) => page.locator(selector).first().click({ timeout: 3000 });
const rightClick = (selector: string): Step => (page) => page.locator(selector).first().click({ button: 'right', timeout: 3000 });
const longPressTile = (key: string): Step => async (page) => {
  const tile = page.locator('.g-athlete-tile', { hasText: athlete(key).name }).first();
  const box = await tile.boundingBox({ timeout: 3000 });
  if (!box) throw new Error('no tile');
  const at = { pointerType: 'touch', isPrimary: true, button: 0, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  await tile.dispatchEvent('pointerdown', at);
  await page.waitForTimeout(800);
  await tile.dispatchEvent('pointerup', at);
};
const PLANNED_CHIP = '[aria-haspopup="menu"]:has([data-testid="board-chip-code"]):has-text("מתוכנן")';
const DRILLS: Record<string, { phone?: Step[]; desktop?: Step[] }[]> = {
  'coach-athletes': [
    // The phone's peek holds what the computer's row and row menu hold.
    { phone: [(page) => page.locator('.g-athlete-tile', { hasText: athlete('noa').name }).first().click({ timeout: 3000 })] },
    // An athlete without Garmin has her own actions (a reminder to connect): her peek against her row menu.
    {
      phone: [(page) => page.locator('.g-athlete-tile', { hasText: athlete('maya').name }).first().click({ timeout: 3000 })],
      desktop: [(page) => page.locator('tr', { hasText: athlete('maya').name }).first().locator('[aria-haspopup="menu"]').first().click({ timeout: 3000 })],
    },
    // Payments is a tab on both (2026-11-01: the phone's header ⋯ is gone).
    { phone: [(page) => page.getByRole('radio', { name: 'תשלומים' }).click({ timeout: 3000 })], desktop: [(page) => page.getByRole('radio', { name: 'תשלומים' }).click({ timeout: 3000 })] },
  ],
  'coach-assignments': [
    // A planned workout on both (a done one is locked, so its menu is shorter).
    { phone: [tap('[data-testid="mboard-cell"][aria-label*="מתוכנן"]')], desktop: [tap(PLANNED_CHIP)] },
    { desktop: [rightClick(PLANNED_CHIP)] },
    { phone: [tap('[data-testid="board-more-menu"]')], desktop: [tap('[data-testid="board-more-menu"]')] },
  ],
  'coach-library': [
    // Computer (2026-11-23): a row opens a quick look, and "שיבוץ אימון" there opens the same assign flow.
    { phone: [tap('[data-testid="lr-row"]')], desktop: [tap('[data-testid="lr-row"]'), tap('[data-testid="library-quick-look-assign"]')] },
  ],
};

type Capabilities = {
  routes: Set<string>; allRoutes: Set<string>; actions: Set<string>; corpus: string;
  // Links and text fields: not an action of their own (a link is a route), but clickable, not plain text.
  controls: Set<string>;
  // Text a responsive class hides on this platform.
  hidden: { text: string; header: boolean }[];
  // Text only a hover shows here (title tooltips, chart <title>s).
  hoverOnly: string[];
};
type Read = { routes: string[]; allRoutes: string[]; actions: string[]; controls: string[]; corpus: string; hidden: { text: string; header: boolean }[]; hoverOnly: string[]; base: string };

const norm = (label: string) => label.replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
// Per-row labels ("בחירת נועה בדיקה", "INT · 5×1K@I, בוצע") are the seeded data, not a capability.
const FIRST_NAMES = seed.athletes.map((a) => a.name.split(' ')[0]);
const isData = (label: string) => /\d/.test(label) || label.length > 40 || FIRST_NAMES.some((n) => label.includes(n));
const routeOf = (href: string, base: string) => {
  const u = new URL(href, base);
  // Ids differ by row, the screen they open does not.
  return u.origin === new URL(base).origin ? u.pathname.replace(/\/[^/]*\d[^/]*(?=\/|$)/g, '/:id') : null;
};

const readPage = (page: Page): Promise<Read> => page.evaluate(() => {
  // Hover-revealed controls (opacity 0) are the computer's long-press: not counted on either side.
  const visible = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const label = (e: Element) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('title') || '').trim();
  const anchors = [...document.querySelectorAll('a[href]')] as HTMLAnchorElement[];
  // The run page's section bar only scrolls to the cards the computer shows one under the other.
  const actions = [...document.querySelectorAll('button, [role=button], [role=tab], [role=menuitem], [role=menuitemradio], [role=option], [role=radio], select, input[type=checkbox], input[type=radio]')]
    .filter((e) => visible(e) && !e.closest('[data-testid="activity-anchor-bar"]')).map(label).filter(Boolean);
  const controls = [...anchors, ...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]), textarea')].filter(visible)
    .map((e) => (e.getAttribute('aria-label') || e.getAttribute('placeholder') || (e as HTMLElement).innerText || '').trim()).filter(Boolean);
  // What the screen shows right now: its visible text and the names of its visible controls. A closed sheet or
  // a collapsed row counts once a tab, menu or drill opens it.
  const names = [...document.querySelectorAll('[aria-label],[title],[placeholder]')].filter(visible)
    .map((e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''} ${e.getAttribute('placeholder') ?? ''}`);
  const corpus = [document.body.innerText ?? '', ...names].join(' ');

  // "hidden sm:table-cell", "max-lg:hidden", "lg:hidden": hidden here by the width, shown at the other one.
  const responsive = /(^|\s)((max-)?(sm|md|lg|xl):hidden|hidden(?=\s.*\b(sm|md|lg|xl):(flex|block|grid|inline|inline-flex|inline-block|table-cell|table|contents)\b))/;
  const hidden = [...document.querySelectorAll('[class*="hidden"]')]
    .filter((e) => responsive.test(` ${e.getAttribute('class') ?? ''} `) && !e.checkVisibility()
      && (!e.parentElement || e.parentElement.checkVisibility()))
    .map((e) => ({ text: (e.textContent ?? '').replace(/\s+/g, ' ').trim(), header: e.tagName === 'TH' }))
    .filter((h) => h.text.length >= 3 && h.text.length <= 60 && /\p{L}{2}/u.test(h.text));

  // Text only a hover shows: a title on something that is not a control, or an SVG <title> (chart points).
  const interactive = 'a,button,[role=button],[role=tab],[role=menuitem],input,select,textarea,label,summary';
  const hoverOnly = [
    ...[...document.querySelectorAll('[title]')].filter((e) => visible(e) && !e.closest(interactive))
      .map((e) => e.getAttribute('title') ?? ''),
    ...[...document.querySelectorAll('svg title')].filter((e) => e.parentElement && visible(e.parentElement))
      .map((e) => e.textContent ?? ''),
  ].map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length >= 3 && /\p{L}{2}/u.test(s));

  return { routes: anchors.filter(visible).map((a) => a.href), allRoutes: anchors.map((a) => a.href), actions, controls, corpus, hidden, hoverOnly, base: location.href };
});

const merge = (into: Read, more: Read) => {
  into.routes.push(...more.routes);
  into.allRoutes.push(...more.allRoutes);
  into.actions.push(...more.actions);
  into.controls.push(...more.controls);
  into.corpus += ' ' + more.corpus;
  into.hidden.push(...more.hidden);
  into.hoverOnly.push(...more.hoverOnly);
};

// Open each menu once (with a sheet open, only that sheet's menus), collect what is inside, close it.
async function openMenus(page: Page, found: Read) {
  const dialog = page.locator('[role=dialog]:visible');
  const scope = (await dialog.count()) ? dialog.last() : page.locator('body');
  const menus = scope.locator('[aria-haspopup="menu"]:visible, [aria-haspopup="true"]:visible, [aria-haspopup="listbox"]:visible');
  for (let i = 0; i < Math.min(await menus.count(), 8); i++) {
    if (!(await menus.nth(i).click({ timeout: 2000 }).then(() => true).catch(() => false))) continue;
    await page.waitForTimeout(300);
    merge(found, await readPage(page));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
}

// Every tab and segmented choice of the screen, one after the other, with its menus: the phone's tabs often
// hold what the computer shows side by side.
async function openTabs(page: Page, found: Read) {
  const tabs = page.locator('[role=tab]:visible, [role=radio]:visible');
  const count = Math.min(await tabs.count(), 12);
  for (let i = 0; i < count; i++) {
    // A click can change the screen's tabs (a sheet's own tabs go with it).
    if (i >= await tabs.count()) break;
    const tab = tabs.nth(i);
    const on = await tab.evaluate((e) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-checked') === 'true', null, { timeout: 1000 }).catch(() => true);
    if (on) continue;
    if (!(await tab.click({ timeout: 2000 }).then(() => true).catch(() => false))) continue;
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(500);
    merge(found, await readPage(page));
    // A tab's own menus (the Payments tab's "⋯") count with it.
    await openMenus(page, found);
  }
}

async function capabilitiesOf(page: Page, path: string, settle: () => Promise<unknown>, drills: Step[][]): Promise<Capabilities> {
  const found = await readPage(page);
  await openMenus(page, found);
  await openTabs(page, found);
  for (const steps of drills) {
    await page.goto(path);
    await settle();
    let opened = true;
    for (const step of steps) {
      opened = await step(page).then(() => true).catch(() => false);
      if (!opened) break;
      await page.waitForTimeout(600);
    }
    if (!opened) continue;
    merge(found, await readPage(page));
    await openMenus(page, found);
  }
  const routes = (hrefs: string[]) => new Set(hrefs.map((h) => routeOf(h, found.base)).filter((r): r is string => !!r));
  const corpus = norm(found.corpus);
  return {
    routes: routes(found.routes),
    allRoutes: routes(found.allRoutes),
    actions: new Set(found.actions.map(norm).filter((l) => !isData(l) && !PLATFORM_ONLY.some((p) => p.test(l)))),
    controls: new Set(found.controls.map(norm)),
    corpus,
    // A hidden column header always counts (the column's values go with it); other text only when this side
    // shows it nowhere else.
    hidden: [...new Map(found.hidden.map((h) => [h.text, h])).values()]
      .filter((h) => !isData(h.text) && !GESTURE_HINT.test(h.text) && (h.header || !corpus.includes(h.text))),
    hoverOnly: [...new Set(found.hoverOnly)].filter((t) => !corpus.includes(norm(t))),
  };
}

async function phonePage(browser: Browser, who: string, baseURL: string | undefined) {
  const context = await browser.newContext({
    ...devices['iPhone 15'], viewport: { width: 390, height: 844 },
    baseURL, storageState: authFile(who), locale: 'he-IL', timezoneId: 'Asia/Jerusalem',
  });
  return context.newPage();
}

const missingRoutes = (from: Capabilities, other: Capabilities) => [...from.routes].filter((r) => !other.allRoutes.has(r));
const missingActions = (from: Capabilities, other: Capabilities) => [...from.actions].filter((a) => !other.corpus.includes(a));
// A button on one side whose words the other side shows only as text (a column header "סטטוס" is not the
// phone's "סטטוס" button). An action, link or field there that contains the words, or is contained in them,
// counts as present.
const textOnlyActions = (from: Capabilities, other: Capabilities) => [...from.actions].filter((a) =>
  other.corpus.includes(a) && ![...other.actions, ...other.controls].some((o) => o.includes(a) || (o.length >= 3 && a.includes(o))));

// The Library's row menu is on saved workouts only, and the seed plans are not saved rows: L1 saves one of its own.
const API_URL = 'http://localhost:5080';
const SAVED_NAME = 'QA parity saved';
function coachApi() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, owner: { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') } };
}
async function removeSaved() {
  const { headers, owner } = coachApi();
  const list = await (await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers })).json() as { items: { templateId: string; name?: string }[] };
  for (const item of list.items.filter((x) => x.name === SAVED_NAME)) await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${new URLSearchParams(owner)}`, { method: 'DELETE', headers });
}
async function saveOne() {
  await removeSaved();
  const { headers, owner } = coachApi();
  const run = { stepKey: 'qa1', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1, durationUnit: 'km', notes: 'vdot_interval' };
  const response = await fetch(`${API_URL}/api/coach/workout-templates`, { method: 'POST', headers, body: JSON.stringify({ ...owner, notes: '', name: SAVED_NAME, code: 'INT · 1K@I', workoutType: 'intervals', steps: [run] }) });
  if (!response.ok) throw new Error(`save ${response.status} ${await response.text()}`);
}

// The gaps fixed on 2026-10-31 (report PBpvVX4o…), each checked where the user reaches it on the side the fix added
// it to (or both): one that comes back fails here, not only as a parity warning above.
type Reach = { steps?: Step[]; sees: (page: Page) => Locator };
const rowMenu = (who: string): Step => (page) =>
  page.locator('tr', { hasText: athlete(who).name }).first().getByRole('button', { name: `פעולות עבור ${athlete(who).name}` }).click({ timeout: 3000 });
const FIXED: { gap: string; who: string; path: string; phone?: Reach; desktop?: Reach }[] = [
  {
    gap: 'P1 the plan is ready', who: 'coach', path: '/planning/assignments',
    phone: { steps: [tap('[data-testid="board-more-menu"]')], sees: (p) => p.getByRole('menuitem', { name: 'התכנית מוכנה' }) },
    desktop: { sees: (p) => p.getByRole('button', { name: 'התכנית מוכנה' }) },
  },
  { gap: 'P2 status in the row menu', who: 'coach', path: '/planning/athletes', desktop: { steps: [rowMenu('noa')], sees: (p) => p.getByRole('menuitem', { name: /סטטוס/ }) } },
  { gap: 'P15 schedule in the row menu', who: 'coach', path: '/planning/athletes', desktop: { steps: [rowMenu('noa')], sees: (p) => p.getByRole('menuitem', { name: 'שיבוץ', exact: true }) } },
  { gap: 'P3 Garmin reminder in the row menu', who: 'coach', path: '/planning/athletes', desktop: { steps: [rowMenu('maya')], sees: (p) => p.getByRole('menuitem', { name: 'שליחת תזכורת' }) } },
  {
    gap: 'P16 one sort list', who: 'coach', path: '/planning/athletes',
    phone: { sees: (p) => p.locator('[data-testid="athletes-sort"]:visible') }, desktop: { sees: (p) => p.locator('[data-testid="athletes-sort"]:visible') },
  },
  {
    gap: 'P17 select all athletes shown', who: 'coach', path: '/planning/athletes',
    // A long press starts selecting; the selection bar offers "select all shown" (the header ⋯ is gone).
    phone: { steps: [longPressTile('noa')], sees: (p) => p.getByTestId('athletes-select-all') },
  },
  // One Library (2026-11-02): every saved workout row has the ⋯ menu with duplicate, move and delete, on both sides.
  ...(['שכפול', 'העברה לתיקייה', 'מחיקה'] as const).map((name) => ({
    gap: `L1 Library row menu: ${name}`, who: 'coach', path: '/planning/templates',
    phone: { steps: [tap('[data-testid="lr-row-menu"]')], sees: (p: Page) => p.getByRole('menuitem', { name }) },
    desktop: { steps: [tap('[data-testid="lr-row-menu"]')], sees: (p: Page) => p.getByRole('menuitem', { name }) },
  })),
  {
    // Picking every free athlete of the focused day offers "the whole group" in the pick bar, as the computer's selection bar does.
    gap: 'P2 the whole group in the selection bar', who: 'coach', path: '/planning/assignments',
    phone: { steps: [tap('[data-testid="mboard-day"].is-focused')], sees: (p) => p.getByTestId('day-pick-group') },
  },
  {
    // The workout card (phone and computer share it) moves a workout from a day picker; the sheet that shows the
    // load warnings (move-load-warning, the drag tooltip's text) opens from it.
    gap: 'P4 move sheet of the workout card', who: 'coach', path: '/planning/assignments',
    // A done workout has no move, so the last day of the week (Saturday's planned long run) is the one tapped.
    phone: { steps: [(p) => p.locator('[data-testid="mboard-day"]').last().click({ timeout: 3000 }), tap('[data-testid="mboard-cell"]'), tap('[data-testid="board-workout-card-move"]')], sees: (p) => p.getByTestId('board-workout-move') },
  },
  {
    gap: 'P23 health declarations refresh', who: 'coach', path: '/planning/athletes?tab=health',
    phone: { sees: (p) => p.getByRole('button', { name: 'רענון' }) }, desktop: { sees: (p) => p.getByRole('button', { name: 'רענון' }) },
  },
  {
    // 2026-11-02: the history list groups by month on the computer table as the phone does, and the phone row carries duration and HR.
    gap: 'P7 month rows in the history table', who: 'noa', path: '/workouts?view=list',
    desktop: { sees: (p) => p.getByTestId('workouts-table-month') },
    phone: { sees: (p) => p.getByTestId('workouts-months') },
  },
  {
    gap: 'P8 history sort chip on the phone', who: 'noa', path: '/workouts?view=list',
    phone: { steps: [tap('[data-testid="workouts-sort"]')], sees: (p) => p.getByRole('menuitemradio', { name: 'משך' }) },
    desktop: { sees: (p) => p.getByRole('button', { name: /משך/ }) },
  },
  {
    gap: 'health declarations tab in Athletes', who: 'coach', path: '/planning/athletes?tab=health',
    phone: { sees: (p) => p.getByTestId('health-declarations-screen') }, desktop: { sees: (p) => p.getByTestId('health-declarations-screen') },
  },
  {
    gap: 'old health declarations route redirects to the tab', who: 'coach', path: '/planning/health-declarations',
    phone: { sees: (p) => p.getByTestId('health-declarations-screen') }, desktop: { sees: (p) => p.getByTestId('health-declarations-screen') },
  },
];

test.describe('parity fixes stay', () => {
  for (const fix of FIXED) {
    test(fix.gap, async ({ browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'it opens the phone itself');
      const sides: [string, Reach | undefined, () => Promise<Page>][] = [
        ['phone', fix.phone, () => phonePage(browser, fix.who, info.project.use.baseURL)],
        ['computer', fix.desktop, async () => (await browser.newContext({
          ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 },
          baseURL: info.project.use.baseURL, storageState: authFile(fix.who), locale: 'he-IL', timezoneId: 'Asia/Jerusalem',
        })).newPage()],
      ];
      for (const [side, reach, open] of sides) {
        if (!reach) continue;
        const page = await open();
        if (fix.gap.startsWith('L1 ')) await saveOne();
        await page.goto(fix.path);
        await page.waitForLoadState('networkidle').catch(() => undefined);
        for (const step of reach.steps ?? []) await step(page);
        await expect(reach.sees(page).first(), `${fix.gap}: missing on the ${side}`).toBeVisible();
        await page.context().close();
        if (fix.gap.startsWith('L1 ')) await removeSaved();
      }
    });
  }
});

for (const screen of PARITY_SCREENS) {
  test.describe(screen.who, () => {
    test.use({ storageState: authFile(screen.who) });

    test(`parity ${screen.name}`, async ({ page, browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'one comparison per screen: it opens the phone itself');
      test.setTimeout(180_000);
      const drills = DRILLS[screen.name] ?? [];
      const audit = new PageAudit(page, info, `parity-${screen.name}`);
      await page.goto(screen.path);
      await audit.settle();
      const desktop = await capabilitiesOf(page, screen.path, () => audit.settle(),
        drills.map((d) => d.desktop).filter((s): s is Step[] => !!s));

      const phone = await phonePage(browser, screen.who, info.project.use.baseURL);
      const settlePhone = async () => {
        await phone.waitForLoadState('networkidle').catch(() => undefined);
        await phone.waitForTimeout(1200);
      };
      await phone.goto(screen.path);
      await settlePhone();
      const mobile = await capabilitiesOf(phone, screen.path, settlePhone,
        drills.map((d) => d.phone).filter((s): s is Step[] => !!s));
      await phone.context().close();

      // A screen reachable on one side only is a missing capability; a label is a likelier near-miss (wording).
      for (const route of missingRoutes(desktop, mobile)) audit.add('warn', 'parity-route', `computer links to ${route}, the phone screen does not`);
      for (const route of missingRoutes(mobile, desktop)) audit.add('warn', 'parity-route', `phone links to ${route}, the computer screen does not`);
      const known = (action: string) => SAME_CAPABILITY.some((k) => k.screen.test(screen.name) && k.action.test(action));
      const onlyComputer = missingActions(desktop, mobile).filter((a) => !known(a));
      const onlyPhone = missingActions(mobile, desktop).filter((a) => !known(a));
      for (const action of onlyComputer) audit.add('warn', 'parity-action', `"${action}" only on the computer`);
      for (const action of onlyPhone) audit.add('warn', 'parity-action', `"${action}" only on the phone`);
      for (const action of textOnlyActions(desktop, mobile).filter((a) => !known(a))) audit.add('warn', 'parity-action-text', `"${action}" is a button on the computer, only text on the phone`);
      for (const action of textOnlyActions(mobile, desktop).filter((a) => !known(a))) audit.add('warn', 'parity-action-text', `"${action}" is a button on the phone, only text on the computer`);
      // A column or badge the width hides, when the other side really shows it (and not already reported above).
      const reported = new Set([...onlyComputer, ...onlyPhone]);
      for (const h of mobile.hidden.filter((h) => desktop.corpus.includes(h.text) && !reported.has(h.text))) audit.add('warn', 'parity-hidden', `"${h.text}" is hidden on the phone, shown on the computer`);
      for (const h of desktop.hidden.filter((h) => mobile.corpus.includes(h.text) && !reported.has(h.text))) audit.add('warn', 'parity-hidden', `"${h.text}" is hidden on the computer, shown on the phone`);
      for (const text of mobile.hoverOnly) audit.add('warn', 'parity-hover', `"${text}" only shows on hover: a phone cannot see it`);

      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  });
}
