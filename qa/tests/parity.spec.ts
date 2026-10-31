import { test, expect, devices, type Browser, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { authFile, seed, SCREENS } from './qa-env';

// Owner rule (2026-10-31): every capability on the phone must exist on the computer, and the other way round.
// Each screen is opened on both, and what a user can do there is compared: the screens its links lead to and
// the actions its buttons, tabs and menu items offer (menus are opened, so a "⋯" menu counts). Layout may
// differ: an action counts as present on the other side when its words appear anywhere there (a phone tab
// "גרף" matches the computer's "גרף" section, a drawer or long-press menu in the page counts). Read-only.

// Labels that are only how a platform shows the same thing, not a capability of their own.
const PLATFORM_ONLY: RegExp[] = [
  /^(סגירה|סגור|חזרה|חזור|ביטול|הבא|הקודם|תפריט|עוד|⋯|…|×|‹|›|<|>)$/,
  /^(הצג|הסתר) (תפריט|סרגל)/,
];

// Same capability, different gesture or a pane the phone opens on tap. Each entry names where the phone has it.
const SAME_ON_PHONE: { screen: string; action: RegExp; where: string }[] = [
  { screen: 'athlete-run-planned', action: /^(תגובה .+|תשובה|העתקה|אפשרויות הודעה)$/, where: 'long-press on a chat bubble' },
  // The computer shows the builder beside the list; on the phone a family card opens the same builder.
  { screen: 'coach-library', action: /./, where: 'tapping a family card opens the builder' },
];

type Capabilities = { routes: Set<string>; actions: Set<string>; corpus: string; allRoutes: Set<string> };

const norm = (label: string) => label.replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
// Per-row labels ("בחירת נועה בדיקה", "INT · 5×1K@I, בוצע") are the seeded data, not a capability.
const FIRST_NAMES = seed.athletes.map((a) => a.name.split(' ')[0]);
const isData = (label: string) => /\d/.test(label) || label.length > 40 || FIRST_NAMES.some((n) => label.includes(n));
const routeOf = (href: string, base: string) => {
  const u = new URL(href, base);
  // Ids differ by row, the screen they open does not.
  return u.origin === new URL(base).origin ? u.pathname.replace(/\/[^/]*\d[^/]*(?=\/|$)/g, '/:id') : null;
};

async function capabilitiesOf(page: Page): Promise<Capabilities> {
  const read = () => page.evaluate(() => {
    // Hover-revealed controls (opacity 0) are the computer's long-press: not counted on either side.
    const visible = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const label = (e: Element) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('title') || '').trim();
    const anchors = [...document.querySelectorAll('a[href]')] as HTMLAnchorElement[];
    const actions = [...document.querySelectorAll('button, [role=button], [role=tab], [role=menuitem], [role=option], select, input[type=checkbox], input[type=radio]')]
      .filter(visible).map(label).filter(Boolean);
    // Everything the screen holds, shown or one tap away (drawers, sheets, collapsed rows).
    const corpus = [document.body.textContent ?? '', ...[...document.querySelectorAll('[aria-label],[title]')]
      .map((e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`)].join(' ');
    return {
      routes: anchors.filter(visible).map((a) => a.href),
      allRoutes: anchors.map((a) => a.href),
      actions, corpus, base: location.href,
    };
  });

  const found = await read();
  // Open each menu once, collect what is inside, close it.
  const menus = page.locator('[aria-haspopup="menu"]:visible, [aria-haspopup="true"]:visible');
  for (let i = 0; i < Math.min(await menus.count(), 8); i++) {
    if (!(await menus.nth(i).click({ timeout: 2000 }).then(() => true).catch(() => false))) continue;
    await page.waitForTimeout(300);
    const inside = await read();
    found.routes.push(...inside.routes);
    found.allRoutes.push(...inside.allRoutes);
    found.actions.push(...inside.actions);
    found.corpus += ' ' + inside.corpus;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  const routes = (hrefs: string[]) => new Set(hrefs.map((h) => routeOf(h, found.base)).filter((r): r is string => !!r));
  return {
    routes: routes(found.routes),
    allRoutes: routes(found.allRoutes),
    actions: new Set(found.actions.map(norm).filter((l) => !isData(l) && !PLATFORM_ONLY.some((p) => p.test(l)))),
    corpus: norm(found.corpus),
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

for (const screen of SCREENS) {
  test.describe(screen.who, () => {
    test.use({ storageState: authFile(screen.who) });

    test(`parity ${screen.name}`, async ({ page, browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'one comparison per screen: it opens the phone itself');
      const audit = new PageAudit(page, info, `parity-${screen.name}`);
      await page.goto(screen.path);
      await audit.settle();
      const desktop = await capabilitiesOf(page);

      const phone = await phonePage(browser, screen.who, info.project.use.baseURL);
      await phone.goto(screen.path);
      await phone.waitForLoadState('networkidle').catch(() => undefined);
      await phone.waitForTimeout(1200);
      const mobile = await capabilitiesOf(phone);
      await phone.context().close();

      // A screen reachable on one side only is a missing capability; a label is a likelier near-miss (wording).
      for (const route of missingRoutes(desktop, mobile)) audit.add('warn', 'parity-route', `computer links to ${route}, the phone screen does not`);
      for (const route of missingRoutes(mobile, desktop)) audit.add('warn', 'parity-route', `phone links to ${route}, the computer screen does not`);
      const known = (action: string) => SAME_ON_PHONE.some((k) => k.screen === screen.name && k.action.test(action));
      for (const action of missingActions(desktop, mobile).filter((a) => !known(a))) audit.add('warn', 'parity-action', `"${action}" only on the computer`);
      for (const action of missingActions(mobile, desktop)) audit.add('warn', 'parity-action', `"${action}" only on the phone`);

      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  });
}
