import fs from 'node:fs';
import path from 'node:path';

// Written by running-app-lambda-aws/scripts/qa/seed_qa_club.py (gitignored there; holds the QA password).
const SEED_FILE = process.env.QA_SEED_FILE
  ?? path.resolve(import.meta.dirname, '../../../qa-agent-back/.qa/athletes.json');

type Login = { email: string; password: string };
type Athlete = Login & { key: string; athleteId: string; name: string };

export const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf-8')) as { coach: Login; athletes: Athlete[] };
export const athlete = (key: string) => seed.athletes.find((a) => a.key === key)!;
export const authFile = (who: string) => path.resolve(import.meta.dirname, `../.auth/${who}.json`);

// Seeded FIT runs: activity id = 990000000 + index in seed_qa_club.py RUNS.
export const RUN_WITH_PLAN = '990000002'; // Noa, Sunday, as_steps.fit vs "INT · 5×1K@I"
export const RUN_UNPLANNED = '990000005'; // Noa, Wednesday evening, no_steps.fit
// The chat flow writes here, not on a screen with an approved picture (a growing thread would read as a diff).
export const RUN_FOR_CHAT = '990000003'; // Noa, Tuesday, no_steps.fit vs "EASY · 8K"
