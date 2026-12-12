import { expect, test, type Route } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-12: a new athlete's past runs cannot be pulled from Garmin, so the coach imports them from the
// file Garmin emails after a data export request. The browser opens the file and sends only the recent
// activity files; a preview comes first, then the import, and the import can be undone.
// The endpoint is answered here (no writes), so the test checks what the browser sends and shows.
test.use({ storageState: authFile('coach') });

const FIT_EPOCH = 631065600;

/** A FIT file reduced to its header and file_id message: type 4 = activity, 32 = daily health. */
function fitFile(type: number, createdAt: Date): Buffer {
  const bytes = Buffer.alloc(14 + 12 + 6 + 300, 7);
  bytes.fill(0, 0, 32);
  bytes[0] = 14;
  bytes.write('.FIT', 8, 'latin1');
  Buffer.from([0x40, 0, 0, 0, 0, 2, 0, 1, 0x00, 4, 4, 0x86]).copy(bytes, 14);
  bytes[27] = type;
  bytes.writeUInt32LE(Math.floor(createdAt.getTime() / 1000) - FIT_EPOCH, 28);
  return bytes;
}

/** A ZIP with stored members (no CRC: the app's reader does not check it). */
function zip(members: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const member of members) {
    const name = Buffer.from(member.name, 'utf-8');
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(member.data.length, 18);
    local.writeUInt32LE(member.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    parts.push(local, member.data);
    const entry = Buffer.alloc(46 + name.length);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(member.data.length, 20);
    entry.writeUInt32LE(member.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    name.copy(entry, 46);
    central.push(entry);
    offset += local.length + member.data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

function exportZip(): Buffer {
  const inner = zip([
    { name: 'runner@example.com_101.fit', data: fitFile(4, daysAgo(5)) },
    { name: 'runner@example.com_102.fit', data: fitFile(4, daysAgo(12)) },
    { name: 'runner@example.com_103_known.fit', data: fitFile(4, daysAgo(20)) },
    { name: 'runner@example.com_104_bike.fit', data: fitFile(4, daysAgo(25)) },
    { name: 'runner@example.com_105.fit', data: fitFile(4, daysAgo(400)) },
    { name: 'runner@example.com_106_WELLNESS.fit', data: fitFile(32, daysAgo(3)) },
  ]);
  return zip([
    { name: 'DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip', data: inner },
    { name: 'DI_CONNECT/DI-Connect-Wellness/sleep.json', data: Buffer.from('[]') },
  ]);
}

type Sent = { importId: string; apply: boolean; files: { name: string; contentBase64: string }[] };

const outcomeOf = (name: string) => (name.includes('known') ? 'duplicate' : name.includes('bike') ? 'not_run' : 'added');

test('the coach imports past runs from the Garmin export: preview, import, undo', async ({ page }, info) => {
  const sent: Sent[] = [];
  let undone = '';
  await page.route('**/api/coach/athletes/*/history-import/**', async (route: Route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': request.headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'POST, DELETE, OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'DELETE') {
      undone = request.url().split('/').pop() ?? '';
      return route.fulfill({ headers, json: { importId: undone, removed: 2 } });
    }
    const body = request.postDataJSON() as Sent;
    sent.push(body);
    return route.fulfill({
      headers,
      json: {
        importId: body.importId,
        applied: body.apply,
        fromDate: '2026-09-12',
        toDate: '2026-12-12',
        runsAlreadyInWindow: 3,
        files: body.files.map((file) => ({ name: file.name, outcome: outcomeOf(file.name), date: '2026-11-20', distanceKm: 10 })),
      },
    });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await page.locator('[data-testid="athlete-actions-trigger"]:visible').first().click();
  await page.getByTestId('athlete-history-import').click();
  const dialog = page.getByTestId('history-import-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('ייבוא ריצות עבר')).toBeVisible();
  await dialog.screenshot({ path: info.outputPath(`pick-${info.project.name}.png`) });

  await page.getByTestId('history-import-input').setInputFiles({ name: 'garmin-export.zip', mimeType: 'application/zip', buffer: exportZip() });

  // Preview: 4 recent activity files travelled; the old one and the health file never left the browser.
  const counts = page.getByTestId('history-import-counts');
  await expect(counts).toBeVisible();
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'קובצי פעילות שנמצאו' })).toContainText('5');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'להוספה' })).toContainText('2');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'כבר באפליקציה' })).toContainText('1');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'ישנות מ-3 חודשים' })).toContainText('1');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'לא ריצה' })).toContainText('1');
  await expect(page.getByTestId('history-import-other-athlete')).toHaveCount(0);
  expect(sent.every((call) => call.apply === false)).toBe(true);
  const previewed = sent.flatMap((call) => call.files.map((file) => file.name));
  expect(previewed.sort()).toEqual(['runner@example.com_101.fit', 'runner@example.com_102.fit', 'runner@example.com_103_known.fit', 'runner@example.com_104_bike.fit']);
  expect(sent[0].importId).toMatch(/^[a-z0-9-]{8,64}$/);
  await dialog.screenshot({ path: info.outputPath(`preview-${info.project.name}.png`) });

  // Import: only the two new runs travel again, under the same import id.
  const before = sent.length;
  await page.getByTestId('history-import-apply').click();
  await expect(page.getByTestId('history-import-done')).toHaveText('2 ריצות נוספו');
  const applied = sent.slice(before);
  expect(applied.every((call) => call.apply === true && call.importId === sent[0].importId)).toBe(true);
  expect(applied.flatMap((call) => call.files.map((file) => file.name)).sort()).toEqual(['runner@example.com_101.fit', 'runner@example.com_102.fit']);
  await dialog.screenshot({ path: info.outputPath(`done-${info.project.name}.png`) });

  await page.getByTestId('history-import-undo').click();
  await expect(page.getByTestId('history-import-done')).toHaveText('הייבוא בוטל');
  expect(undone).toBe(sent[0].importId);
});

test('a file that is not the Garmin export is refused with a clear line', async ({ page }) => {
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await page.locator('[data-testid="athlete-actions-trigger"]:visible').first().click();
  await page.getByTestId('athlete-history-import').click();
  await page.getByTestId('history-import-input').setInputFiles({ name: 'photo.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip at all') });
  await expect(page.getByTestId('history-import-dialog').getByRole('alert')).toContainText('זה לא הקובץ מ-Garmin');
});
