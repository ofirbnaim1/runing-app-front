import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('FitOneLine shrinks the font to fit and never wraps or truncates', () => {
  const fit = read('src/app/components/brand/FitOneLine.tsx');

  assert.match(fit, /whitespace-nowrap/);
  assert.match(fit, /style\.fontSize = `\$\{/);
  assert.doesNotMatch(fit, /className=\{cn\('[^']*(truncate|overflow-hidden|text-ellipsis)/);
});

test('the club name is never cut with an ellipsis anywhere it is shown', () => {
  const places = [
    'src/app/screens/Welcome.tsx',
    'src/app/components/glass/PageHeader.tsx',
    'src/app/components/shell/CoachTopBar.tsx',
    'src/app/components/me/MeSections.tsx',
    'src/app/components/club/ClubLogoCard.tsx',
    'src/app/screens/OwnerDashboard.tsx',
  ];
  for (const place of places) {
    const source = read(place);
    assert.match(source, /<FitOneLine/, place);
  }
  const brand = read('src/app/components/auth/AuthBrand.tsx');
  assert.doesNotMatch(brand, /truncate/);
  // The brand row shrinks as one: the logo is sized in em so it never towers over a shrunken name.
  assert.match(brand, /useFitOneLine\(rowRef, name\)/);
  assert.match(brand, /w-\[2\.4em\]/);
  assert.doesNotMatch(read('src/app/screens/Welcome.tsx'), /truncate/);
  assert.doesNotMatch(read('src/app/components/glass/PageHeader.tsx'), /truncate/);
  assert.doesNotMatch(read('src/app/components/shell/CoachTopBar.tsx'), /truncate/);

  const reveal = read('src/app/components/brand/BrandNameReveal.tsx');
  assert.match(reveal, /useFitOneLine\(nameRef, name\)/);
  const css = read('src/styles/index.css');
  const nameRule = css.slice(css.indexOf('.rc-reveal-name {'), css.indexOf('.rc-mark {'));
  assert.doesNotMatch(nameRule, /ellipsis/);
});

test('every first-run step shows the club logo and name, also on the last card', () => {
  const brand = read('src/app/components/brand/ClubBrand.tsx');
  assert.match(brand, /useFitOneLine\(rowRef, name\)/);
  assert.match(brand, /useFitOneLine\(nameRef, name\)/);
  assert.doesNotMatch(brand, /truncate|text-ellipsis/);
  assert.match(read('src/app/screens/ChangePassword.tsx'), /mustChangePassword \? <ClubBrand className="max-w-\[520px\]" \/>/);
  assert.match(read('src/app/screens/HealthDeclaration.tsx'), /required \? <ClubBrand className="max-w-\[720px\]" \/>/);
  const onboarding = read('src/app/screens/Onboarding.tsx');
  assert.match(onboarding, /stage !== 'done' \? <ClubBrand className="max-w-\[720px\]" \/>/);
  // The last card is the intake finish, always with the brand (2026-11-22 QA: the logo was missing from the Home card path).
  // Council v6: a small brand row on top, the ✓ is the hero of that card.
  assert.match(onboarding, /<IntakeFinish\s+firstRun/);
  assert.match(read('src/app/components/intake/IntakeFinish.tsx'), /^\s*<ClubBrand \/>$/m);
});

test('an athlete name is never cut with an ellipsis either: one line that shrinks, or two in a narrow cell (QA R2)', () => {
  const places: Array<[string, RegExp]> = [
    ['src/app/screens/WeekProposal.tsx', /<FitOneLine[^>]*>\{row\.name\}/],
    ['src/app/components/coach-board/MobileWeekBoard.tsx', /<FitOneLine lines=\{2\}[^>]*>\{row\.name\}/],
    ['src/app/components/coach-board/AssignFlowDatePhone.tsx', /<FitOneLine lines=\{2\}[^>]*>\{athlete\.name\}/],
    ['src/app/components/coach-board/BoardFitLens.tsx', /<FitOneLine[^>]*>\{row\.name\}/],
    ['src/app/components/coach-board/LibraryFocusParts.tsx', /<FitOneLine[^>]*>\{athlete\.name\}/],
    ['src/app/components/coach/CoachTodayInbox.tsx', /<FitOneLine[^>]*>\{row\.name\}/],
    ['src/app/components/coach/morning/PulseRow.tsx', /<FitOneLine[^>]*>\{athlete\.displayName\}/],
    ['src/app/components/coach/DayAthleteRows.tsx', /<FitOneLine[^>]*>\{entry\.athlete\.displayName\}/],
    ['src/app/screens/PlanningConversations.tsx', /<FitOneLine[^>]*>\{item\.athleteName\}/],
    ['src/app/components/coach/morning/TodayAttendanceGrid.tsx', /<FitOneLine lines=\{2\}[^>]*>\{firstName\(athlete\.displayName\)\}/],
  ];
  // The grid's own class must not bring the ellipsis back.
  assert.doesNotMatch(read('src/styles/glass.css'), /\.g-cm-att-name \{[^}]*text-overflow: ellipsis/);
  for (const [place, pattern] of places) assert.match(read(place), pattern, place);
  assert.match(read('src/app/components/brand/FitOneLine.tsx'), /lines > 1 \? '\[overflow-wrap:anywhere\]'/);
});
