import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile, RUN_UNPLANNED } from './qa-env';

// 2026-11-03: the athlete's "איך היה?" never reached the chat, so the coach could not answer that feedback. It is now
// a card in the run's conversation, always naming its run (a link to it), with RPE/pain/note; the coach replies with
// a quote, the athlete edits it from its menu. The thread call is answered here with such a card.
const card = (isMine: boolean) => ({
  id: 'feedback', authorRole: 'athlete', authorName: 'נועה', text: 'הרגליים היו כבדות', createdAt: new Date().toISOString(),
  isMine, canEditUntil: null, reactions: [],
  feedback: { activityId: RUN_UNPLANNED, runTitle: 'ריצת ערב', runDate: new Date().toISOString().slice(0, 10), rpe: 7, pain: false, painNote: null, painPoints: [] },
});

async function answerThread(page: Page, isMine: boolean) {
  await page.route(new RegExp(`/api/workout-threads/activity/${RUN_UNPLANNED}(\\?|$)`), (route) => route.request().method() !== 'GET'
    ? route.fallback()
    : route.fulfill({ json: { comments: [card(isMine)], unreadCount: 0, otherSideLastReadAt: null, maxComments: 50, reactions: ['👍', '❤️', '😂', '😮', '😢', '🙏'] } }));
}

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('the feedback is a card in the run chat, named by its run, edited from its menu', async ({ page }) => {
    await answerThread(page, true);
    await page.goto(`/workout/${RUN_UNPLANNED}`);
    const bubble = page.locator('[data-comment-id="feedback"]');
    await expect(bubble).toBeVisible();
    await expect(bubble).toContainText('משוב על הריצה');
    await expect(bubble.getByTestId('feedback-card-run')).toContainText('ריצת ערב');
    await expect(bubble).toContainText('RPE 7');
    await bubble.getByTestId('comment-text').click({ button: 'right' });
    await page.getByTestId('message-menu-edit-feedback').click();
    await expect(page.getByTestId('athlete-feedback-sheet')).toBeVisible();
    await expect(page.getByTestId('athlete-feedback-chat-hint')).toContainText('יופיע גם בשיחה עם המאמן/ת');
    await page.screenshot({ path: `test-results/feedback-in-chat-athlete-${test.info().project.name}.png` });
  });
});

// 2026-11-11: a long run name (a workout code) ran out of the feedback bubble on the run page. It wraps inside now.
test.describe('athlete long run name', () => {
  test.use({ storageState: authFile('noa') });

  test('a long run name stays inside the feedback bubble', async ({ page }) => {
    const longTitle = 'REPS·3K@T+3m›6×(200@R+200)·~12.5KM';
    await page.route(new RegExp(`/api/workout-threads/activity/${RUN_UNPLANNED}(\\?|$)`), (route) => route.request().method() !== 'GET'
      ? route.fallback()
      : route.fulfill({ json: { comments: [{ ...card(true), feedback: { ...card(true).feedback, runTitle: longTitle } }], unreadCount: 0, otherSideLastReadAt: null, maxComments: 50, reactions: ['👍'] } }));
    await page.goto(`/workout/${RUN_UNPLANNED}`);
    const bubble = page.locator('[data-comment-id="feedback"]').getByTestId('comment-text');
    const run = bubble.getByTestId('feedback-card-run');
    await expect(run).toContainText(longTitle);
    const [b, r] = [await bubble.boundingBox(), await run.boundingBox()];
    expect(r!.x).toBeGreaterThanOrEqual(b!.x - 0.5);
    expect(r!.x + r!.width).toBeLessThanOrEqual(b!.x + b!.width + 0.5);
    await run.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/feedback-long-name-${test.info().project.name}.png` });
  });
});

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('the coach replies to the feedback card with a quote; no separate feedback card on the run page', async ({ page }) => {
    await answerThread(page, false);
    await page.goto(`/workout/${RUN_UNPLANNED}?athleteEmail=${encodeURIComponent(athlete('noa').email)}`);
    const bubble = page.locator('[data-comment-id="feedback"]');
    await expect(bubble).toBeVisible();
    await expect(bubble.getByTestId('feedback-card-run')).toContainText('ריצת ערב');
    await expect(page.getByTestId('athlete-feedback-readonly')).toHaveCount(0);
    await bubble.getByTestId('comment-text').click({ button: 'right' });
    await expect(page.getByTestId('message-menu-edit-feedback')).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'תשובה' }).click();
    await expect(page.locator('form')).toContainText('משוב על הריצה');
    await page.screenshot({ path: `test-results/feedback-in-chat-coach-${test.info().project.name}.png` });
  });
});
