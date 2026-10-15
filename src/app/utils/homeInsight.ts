// One plain sentence for Home from the dashboard `insight` (GET /api/dashboard/home). The backend
// writes rule-based copy with some filler ("which is a solid base for future comparisons", "Keep
// stacking consistent weeks"); Home keeps only the first factual sentence and drops the
// placeholder shown before the first run.
import type { DashboardInsightDto } from '../api/contracts';

const PLACEHOLDER_HEADLINES = new Set(['no workouts yet']);
// Promotional words that never belong in the sentence.
const FILLER = /\bunlock\b|\binsights?\b|\bkeep stacking\b/i;

function firstSentence(text: string) {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}

/** The sentence Home shows, or null when there is nothing worth saying. */
export function buildHomeInsight(insight: Partial<DashboardInsightDto> | null | undefined): string | null {
  const headline = (insight?.headline ?? '').trim().toLowerCase();
  const body = (insight?.body ?? '').replace(/\s+/g, ' ').trim();
  if (!body || PLACEHOLDER_HEADLINES.has(headline)) return null;

  const sentence = firstSentence(body)
    // Home always asks for this week, so "the selected period" is this week.
    .replace(/\bin the selected period\b/gi, 'this week')
    .replace(/,\s*which\b.*$/i, '')
    .replace(/[\s.!?]+$/, '');
  if (!sentence || FILLER.test(sentence)) return null;
  return `${sentence}.`;
}
