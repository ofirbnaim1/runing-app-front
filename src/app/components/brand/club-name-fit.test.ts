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
  // The brand row shrinks as one: the stopwatch is sized in em so it never towers over a shrunken name.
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

test('every first-run step shows the club logo and name, large on the last card', () => {
  const brand = read('src/app/components/brand/ClubBrand.tsx');
  assert.match(brand, /useFitOneLine\(rowRef, name\)/);
  assert.match(brand, /useFitOneLine\(nameRef, name\)/);
  assert.doesNotMatch(brand, /truncate|text-ellipsis/);
  assert.match(read('src/app/screens/ChangePassword.tsx'), /mustChangePassword \? <ClubBrand className="max-w-\[520px\]" \/>/);
  assert.match(read('src/app/screens/HealthDeclaration.tsx'), /required \? <ClubBrand className="max-w-\[720px\]" \/>/);
  const onboarding = read('src/app/screens/Onboarding.tsx');
  assert.match(onboarding, /stage !== 'done' \? <ClubBrand className="max-w-\[720px\]" \/>/);
  assert.match(onboarding, /<ClubBrand hero \/>/);
});
