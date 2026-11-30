import fs from 'node:fs';
import path from 'node:path';

// Written by running-app-lambda-aws/scripts/qa/seed_qa_club.py (gitignored there; holds the QA password).
const SEED_FILE = process.env.QA_SEED_FILE
  ?? path.resolve(import.meta.dirname, '../../../qa-agent-back/.qa/athletes.json');

type Login = { email: string; password: string };
type Athlete = Login & { key: string; athleteId: string; name: string };

export const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf-8')) as { coach: Login; athletes: Athlete[] };
export const athlete = (key: string) => seed.athletes.find((a) => a.key === key)!;
/** The board on a week with its suggestions open (the old /planning/proposal screen redirects here); an athlete focuses the board on them. */
export const boardProposalUrl = (week?: string, athleteId?: string) =>
  `/planning/assignments?${week ? `week=${week}&date=${week}&` : ''}panel=suggestions${athleteId ? `&athleteId=${encodeURIComponent(athleteId)}` : ''}`;
export const authFile = (who: string) => path.resolve(import.meta.dirname, `../.auth/${who}.json`);

// Seeded FIT runs: activity id = 990000000 + index in seed_qa_club.py RUNS.
export const RUN_WITH_PLAN = '990000002'; // Noa, Sunday, as_steps.fit vs "INT · 5×1K@I"
export const RUN_UNPLANNED = '990000005'; // Noa, Wednesday evening, no_steps.fit
// The chat flow writes here, not on a screen with an approved picture (a growing thread would read as a diff).
export const RUN_FOR_CHAT = '990000003'; // Noa, Tuesday, no_steps.fit vs "EASY · 8K"

// Every screen a user reaches without typing anything (smoke.spec audits each, parity.spec compares phone and desktop).
export const SCREENS: { who: string; name: string; path: string }[] = [
  { who: 'noa', name: 'athlete-home', path: '/' },
  { who: 'noa', name: 'athlete-workouts', path: '/workouts' },
  { who: 'noa', name: 'athlete-run-planned', path: `/workout/${RUN_WITH_PLAN}` },
  { who: 'noa', name: 'athlete-run-unplanned', path: `/workout/${RUN_UNPLANNED}` },
  { who: 'noa', name: 'athlete-progress', path: '/progress' },
  { who: 'noa', name: 'athlete-compare', path: '/compare' },
  { who: 'noa', name: 'athlete-messages', path: '/messages' },
  { who: 'maya', name: 'athlete-no-garmin-home', path: '/' },
  { who: 'maya', name: 'athlete-no-garmin-workouts', path: '/workouts' },
  { who: 'coach', name: 'coach-board', path: '/planning' },
  { who: 'coach', name: 'coach-assignments', path: '/planning/assignments' },
  { who: 'coach', name: 'coach-athlete-view', path: `/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}` },
  { who: 'coach', name: 'coach-athletes', path: '/planning/athletes' },
  { who: 'coach', name: 'coach-conversations', path: '/planning/conversations' },
  { who: 'coach', name: 'coach-proposal', path: '/planning/assignments?panel=suggestions' },
  { who: 'coach', name: 'coach-race-calculator', path: '/planning/race-calculator' },
  { who: 'coach', name: 'coach-race-forecasts', path: '/planning/race-forecasts' },
  { who: 'coach', name: 'coach-library', path: '/planning/templates' },
];

// parity.spec also compares screens reached from another one (an athlete picked, the own profile).
export const PARITY_SCREENS = [
  ...SCREENS,
  { who: 'noa', name: 'athlete-me', path: '/me' },
  { who: 'coach', name: 'coach-me', path: '/me' },
  { who: 'coach', name: 'coach-athlete-view-noa', path: `/planning/athlete-view?athleteId=${athlete('noa').athleteId}` },
  { who: 'coach', name: 'coach-health-declarations', path: '/planning/athletes?tab=health' },
];

// Every test that writes on RUN_FOR_CHAT takes this lock: run side by side, one test's message becomes the
// thread's last line (the list preview) and an athlete opening the run marks the other test's reply as read.
const CHAT_LOCK = path.resolve(import.meta.dirname, '../results/.chat.lock');
export async function acquireChatLock() {
  fs.mkdirSync(path.dirname(CHAT_LOCK), { recursive: true });
  for (let waited = 0; waited < 170_000; waited += 500) {
    try {
      if (fs.existsSync(CHAT_LOCK) && Date.now() - fs.statSync(CHAT_LOCK).mtimeMs > 120_000) fs.rmSync(CHAT_LOCK, { force: true });
      fs.writeFileSync(CHAT_LOCK, String(process.pid), { flag: 'wx' });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}
export const releaseChatLock = () => fs.rmSync(CHAT_LOCK, { force: true });
