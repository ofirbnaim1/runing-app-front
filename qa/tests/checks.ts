import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, type TestInfo } from '@playwright/test';

// One finding = one thing a human should look at. "fail" blocks a merge (the app is broken);
// "warn" goes to the weekly report (wording, layout, polish).
export type Finding = {
  severity: 'fail' | 'warn';
  rule: string;
  page: string;
  project: string;
  detail: string;
  screenshot?: string;
};

// App-wide wording rules (owner decisions). Each entry: text that must never show, and what to write instead.
const BANNED_TERMS: { pattern: RegExp; instead: string }[] = [
  // One spelling of the unit across the app (the plain quote, as in the Hebrew strings).
  { pattern: /ק״מ/, instead: 'ק"מ' },
  { pattern: /ריצה חופשית/, instead: 'לא מתוכנן' },
  { pattern: /ריצת Garmin/, instead: 'לא מתוכנן / שם הריצה' },
  { pattern: /מתאמנ(ים|ות|ת)?(?![א-ת])/, instead: 'ספורטאים' },
  { pattern: /נרצו/, instead: 'רצת / בוצעו' },
  { pattern: /(?<![א-ת])ק"צ(?![א-ת])/, instead: 'ק"מ' },
];

// English that leaked into the Hebrew UI, and values that mean a broken binding.
const LEAKS: { pattern: RegExp; label: string; severity: Finding['severity'] }[] = [
  { pattern: /\b(undefined|NaN|\[object Object\])\b/, label: 'raw value on screen', severity: 'fail' },
  { pattern: /Invalid Date/, label: 'raw value on screen', severity: 'fail' },
  { pattern: /\b\d+\s+workouts?\b/i, label: 'English count', severity: 'warn' },
  { pattern: /\bYour average\b/i, label: 'English sentence', severity: 'warn' },
  { pattern: /\b(Loading|Something went wrong|Retry|Cancel|Save|Close)\b/, label: 'English UI word', severity: 'warn' },
  // An HTTP reason phrase as the error text (the athlete's scheduled workout read "Not Found", 2026-10-30).
  { pattern: /\b(Not Found|Bad Request|Forbidden|Unauthorized|Internal Server Error)\b/, label: 'raw HTTP error', severity: 'fail' },
  // Status words from a missing Hebrew key ("א א׳: done" on the coach athletes screen, 2026-10-30).
  { pattern: /(?<![A-Za-z])(done|missed|planned|upcoming|rest day|unplanned run)(?![A-Za-z])/, label: 'English status word', severity: 'warn' },
];

// Readability floors (owner 2026-10-30: "the text on the computer is too small"). WCAG AA for large text is 3:1.
// The page code below repeats these numbers: page.evaluate cannot see this module's constants.
const MIN_DESKTOP_FONT_PX = 12;
const MIN_CONTRAST = 3;
const MIN_PHONE_TAP_PX = 32;
// Speed (owner 2026-10-30): one API call slower than this on the local QA backend is worth a look.
const SLOW_API_MS = 2500;
// A yes/no question heading starts with "האם" (owner rule); open questions start with one of these words.
const QUESTION_WORDS = /^(האם|מה|מי|איך|למה|מדוע|מתי|איפה|היכן|כמה|לאן|מאיפה|איזה|איזו|אילו|באיזה|באיזו|עם מי|על מה)/;

export class PageAudit {
  readonly findings: Finding[] = [];
  private readonly consoleErrors: string[] = [];
  private readonly serverErrors: string[] = [];
  private readonly missing: string[] = [];
  private readonly slowCalls: string[] = [];

  constructor(private readonly page: Page, private readonly info: TestInfo, private readonly name: string) {
    page.on('pageerror', (error) => this.consoleErrors.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') this.consoleErrors.push(message.text().slice(0, 300));
    });
    page.on('response', (response) => {
      if (response.status() >= 500) {
        this.serverErrors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`);
      } else if (response.status() === 404) {
        this.missing.push(`404 ${response.request().method()} ${new URL(response.url()).pathname}`);
      }
    });
    page.on('requestfinished', (request) => {
      const url = new URL(request.url());
      if (!url.pathname.startsWith('/api/')) return;
      const ms = request.timing().responseEnd;
      if (ms > SLOW_API_MS) this.slowCalls.push(`${request.method()} ${url.pathname} ${(ms / 1000).toFixed(1)}s`);
    });
  }

  add(severity: Finding['severity'], rule: string, detail: string) {
    this.findings.push({ severity, rule, page: this.name, project: this.info.project.name, detail });
  }

  async settle() {
    await this.page.waitForLoadState('networkidle').catch(() => undefined);
    // Skeletons and count-up animations finish shortly after the last response.
    await this.page.waitForTimeout(1200);
  }

  async run() {
    for (const error of new Set(this.serverErrors)) this.add('fail', 'server-error', error);
    for (const error of new Set(this.missing)) this.add('warn', 'not-found', error);
    if (this.slowCalls.length) this.add('warn', 'slow-api', `${this.slowCalls.length} API calls over ${SLOW_API_MS / 1000}s: ${[...new Set(this.slowCalls)].slice(0, 4).join(' | ')}`);
    // The browser's own "Failed to load resource" line repeats a response already listed above.
    for (const error of new Set(this.consoleErrors)) {
      if (!error.startsWith('Failed to load resource')) this.add('warn', 'console-error', error);
    }

    const facts = await this.page.evaluate(() => {
      const root = document.scrollingElement ?? document.documentElement;
      const vw = window.innerWidth;
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        // 1px boxes are screen-reader-only text (sr-only), never seen.
        return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
      };
      const describe = (el: Element) => {
        const text = (el as HTMLElement).innerText?.trim().replace(/\s+/g, ' ').slice(0, 60) ?? '';
        const cls = typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : '';
        return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}> "${text}"`;
      };
      const insideScroller = (el: Element) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
        }
        return false;
      };

      const offScreen: string[] = [];
      const clipped: string[] = [];
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
        if (!visible(el) || el.closest('[aria-hidden="true"], .maplibregl-map, svg, canvas')) continue;
        const he = el as HTMLElement;
        const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim());
        if (!hasOwnText) continue;
        const r = el.getBoundingClientRect();
        if ((r.right > vw + 1 || r.left < -1) && offScreen.length < 8 && !insideScroller(el)) offScreen.push(describe(el));
        const s = getComputedStyle(el);
        if (clipped.length < 10 && (s.overflowX === 'hidden' || s.overflowX === 'clip')
          && s.textOverflow !== 'ellipsis' && he.scrollWidth > he.clientWidth + 2) {
          clipped.push(describe(el));
        }
      }

      // A chart or ring drawn at width="72" but squeezed by some other CSS rule (the 18px ring of 2026-10-30).
      const squashed: string[] = [];
      for (const svg of Array.from(document.querySelectorAll('svg[width]'))) {
        const declared = Number(svg.getAttribute('width'));
        const shown = svg.getBoundingClientRect().width;
        if (declared >= 32 && shown > 0 && shown < declared * 0.6 && squashed.length < 5) {
          squashed.push(`${describe(svg.parentElement ?? svg)} drawn ${Math.round(shown)}px instead of ${declared}px`);
        }
      }

      // Readability: tiny text, faint text, and phone buttons too small for a thumb.
      const parseColor = (c: string) => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const [r, g, b, a = 1] = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
        return { r, g, b, a };
      };
      const luminance = ({ r, g, b }: { r: number; g: number; b: number }) => {
        const ch = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
      };
      const blend = (top: { r: number; g: number; b: number; a: number }, under: { r: number; g: number; b: number }) => ({
        r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a),
      });
      const pageBg = parseColor(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
      const base = pageBg.a > 0 ? pageBg : parseColor(getComputedStyle(document.documentElement).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
      // Background images and gradients make the colour unknowable: skip those rather than guess.
      const backgroundOf = (el: Element) => {
        const layers: { r: number; g: number; b: number; a: number }[] = [];
        for (let p: Element | null = el; p; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (s.backgroundImage !== 'none') return null;
          const c = parseColor(s.backgroundColor);
          if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
        }
        let color = { r: base.r, g: base.g, b: base.b };
        for (const layer of layers.reverse()) color = blend(layer, color);
        return color;
      };
      const tinyText: string[] = [];
      const faintText: string[] = [];
      let tinyCount = 0;
      let faintCount = 0;
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
        if (!visible(el) || el.closest('[aria-hidden="true"], .maplibregl-map, svg, canvas, [disabled], [aria-disabled="true"]')) continue;
        if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())) continue;
        const s = getComputedStyle(el);
        const size = parseFloat(s.fontSize);
        if (vw >= 1024 && size < 12) { tinyCount++; if (tinyText.length < 5) tinyText.push(`${describe(el)} ${size}px`); }
        const fg = parseColor(s.color);
        const bg = backgroundOf(el);
        if (!fg || !bg || Number(s.opacity) < 1) continue;
        const shown = blend(fg, bg);
        const [l1, l2] = [luminance(shown), luminance(bg)].sort((a, b) => b - a);
        const ratio = (l1 + 0.05) / (l2 + 0.05);
        if (ratio < 3) { faintCount++; if (faintText.length < 5) faintText.push(`${describe(el)} ${ratio.toFixed(1)}:1`); }
      }
      const smallTaps: string[] = [];
      let smallTapCount = 0;
      if (vw < 600) {
        for (const el of Array.from(document.querySelectorAll('button, a[href], [role="button"], [role="tab"], [role="radio"]'))) {
          if (!visible(el) || el.closest('.maplibregl-map, [aria-hidden="true"]')) continue;
          const r = el.getBoundingClientRect();
          // A transparent ::before or ::after stretched past the button is its real hit area (the run ladder's chevrons).
          const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : 0);
          const hit = ['::before', '::after'].map((part) => getComputedStyle(el, part))
            .filter((box) => box.content !== 'none' && box.position === 'absolute')
            .map((box) => ({ width: r.width - px(box.left) - px(box.right), height: r.height - px(box.top) - px(box.bottom) }))
            .reduce((best, box) => (box.width * box.height > best.width * best.height ? box : best), { width: r.width, height: r.height });
          if (hit.width < 32 && hit.height < 32) { smallTapCount++; if (smallTaps.length < 5) smallTaps.push(`${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`); }
        }
      }

      // Old browser dropdowns: every picker is the app's own sheet/menu (owner rule).
      const nativeSelects = Array.from(document.querySelectorAll('select')).filter(visible).map(describe).slice(0, 5);
      const questionHeadings = Array.from(document.querySelectorAll('h1, h2, h3, h4, [role="heading"], legend, [role="dialog"] [id$="title"]'))
        .filter(visible)
        .map((el) => (el as HTMLElement).innerText.trim().replace(/\s+/g, ' '))
        .filter((text) => text.endsWith('?'));

      const heading = document.querySelector('h1');
      const headingTop = heading && visible(heading) ? heading.getBoundingClientRect().top + window.scrollY : null;

      return {
        dir: getComputedStyle(document.body).direction,
        htmlDir: document.documentElement.dir,
        overflowX: root.scrollWidth - root.clientWidth,
        offScreen,
        clipped,
        squashed,
        tinyText, tinyCount, faintText, faintCount, smallTaps, smallTapCount,
        nativeSelects, questionHeadings,
        headingTop,
        headingText: heading ? heading.innerText.trim().slice(0, 40) : null,
        text: document.body.innerText,
      };
    });

    if (facts.dir !== 'rtl') this.add('warn', 'rtl', `body direction is "${facts.dir}" (html dir="${facts.htmlDir}")`);
    if (facts.overflowX > 1) this.add('warn', 'horizontal-scroll', `page scrolls sideways by ${facts.overflowX}px`);
    for (const el of facts.offScreen) this.add('warn', 'off-screen', `text outside the screen: ${el}`);
    for (const el of facts.clipped) this.add('warn', 'clipped-text', `text cut without "…": ${el}`);
    for (const el of facts.squashed) this.add('warn', 'squashed-graphic', `graphic shrunk by CSS: ${el}`);
    // One grouped line per page: a design-wide size or colour choice shows up on many elements at once.
    if (facts.tinyCount) this.add('warn', 'small-text', `${facts.tinyCount} text elements under ${MIN_DESKTOP_FONT_PX}px on desktop, e.g. ${facts.tinyText.join(' | ')}`);
    if (facts.faintCount) this.add('warn', 'low-contrast', `${facts.faintCount} text elements under ${MIN_CONTRAST}:1 contrast, e.g. ${facts.faintText.join(' | ')}`);
    if (facts.nativeSelects.length) this.add('warn', 'old-dropdown', `browser dropdown instead of the app's picker: ${facts.nativeSelects.join(' | ')}`);
    for (const question of new Set(facts.questionHeadings)) {
      if (!QUESTION_WORDS.test(question)) this.add('warn', 'question-heading', `"${question}": a yes/no question starts with "האם"`);
    }
    if (facts.smallTapCount) this.add('warn', 'small-tap-target', `${facts.smallTapCount} buttons under ${MIN_PHONE_TAP_PX}×${MIN_PHONE_TAP_PX}px on the phone, e.g. ${facts.smallTaps.join(' | ')}`);
    if (facts.headingTop !== null && facts.headingTop < 8) {
      this.add('warn', 'header-clipped', `page title "${facts.headingText}" starts ${Math.round(facts.headingTop)}px from the top`);
    }

    for (const term of BANNED_TERMS) {
      const match = facts.text.match(term.pattern);
      if (match) this.add('warn', 'wording', `"${match[0]}" on screen, write "${term.instead}" (${contextOf(facts.text, match.index!)})`);
    }
    // "72 מתוך 29" reads as a typo: past the plan the screen should say "72 ק"מ · תוכננו 29".
    for (const match of facts.text.matchAll(/(\d+(?:\.\d+)?)\s*מתוך\s*(?:יעד של\s*)?(\d+(?:\.\d+)?)/g)) {
      if (Number(match[1]) > Number(match[2]) * 1.05) {
        this.add('warn', 'over-plan', `"${match[0]}": more done than planned, write "${match[1]} ק"מ · תוכננו ${match[2]}" (${contextOf(facts.text, match.index!)})`);
        break;
      }
    }
    for (const leak of LEAKS) {
      const match = facts.text.match(leak.pattern);
      if (match) this.add(leak.severity, 'english-or-raw', `${leak.label}: "${match[0]}" (${contextOf(facts.text, match.index!)})`);
    }
  }

  // The first screen against its approved picture (qa/baselines, refreshed with `npm run baseline` after a
  // change the owner approved). A difference is a "warn" with the diff image: it is for a human to look at.
  async compareBaseline() {
    try {
      await expect(this.page).toHaveScreenshot(`${this.info.project.name}__${this.name}.png`, {
        animations: 'disabled',
        caret: 'hide',
        maxDiffPixelRatio: 0.02,
        // Clocks and "x minutes ago" change every run.
        mask: [this.page.locator('time, [data-testid="read-receipt-read"], [data-testid="read-receipt-sent"]')],
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (/snapshot doesn't exist|writing actual/i.test(text)) return; // first run: nothing approved yet
      const ratio = text.match(/ratio (\d+(?:\.\d+)?)/)?.[1];
      this.add('warn', 'visual-diff', `first screen differs from the approved picture${ratio ? ` (${Math.round(Number(ratio) * 100)}% of pixels)` : ''}, see results/artifacts diff`);
    }
  }

  async finish() {
    const shotDir = path.resolve(import.meta.dirname, '../results/shots');
    fs.mkdirSync(shotDir, { recursive: true });
    const file = `${this.info.project.name}__${this.name}.png`;
    // First screen = exactly what the user sees on opening (screens like the calendar open mid-page, so never
    // scroll first). The full page paints fixed bars mid-page, so it is a backup only.
    await this.page.screenshot({ path: path.join(shotDir, file) }).catch(() => undefined);
    await this.page.screenshot({ path: path.join(shotDir, file.replace(/\.png$/, '__full.png')), fullPage: true }).catch(() => undefined);
    for (const finding of this.findings) finding.screenshot = file;

    const findingsDir = path.resolve(import.meta.dirname, '../results/findings');
    fs.mkdirSync(findingsDir, { recursive: true });
    fs.writeFileSync(path.join(findingsDir, file.replace(/\.png$/, '.json')), JSON.stringify(this.findings, null, 2));
    await this.info.attach('findings', { body: JSON.stringify(this.findings, null, 2), contentType: 'application/json' });
    return this.findings.filter((f) => f.severity === 'fail');
  }
}

function contextOf(text: string, index: number) {
  return '…' + text.slice(Math.max(0, index - 25), index + 35).replace(/\s+/g, ' ').trim() + '…';
}
