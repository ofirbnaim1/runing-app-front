import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Coach inbox (B5/B6): "who needs me today". Wrappers, the Today inbox on the hub, the roster
// week strip and key sessions. Pure logic is tested in utils/coachInbox and utils/weekStrip.

const read = (path: string) => readFileSync(path, 'utf8');

test('attention handled and key session wrappers follow the B5 contract', () => {
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /export async function markAttentionHandled\(payload: MarkAttentionHandledRequest\)/);
  assert.match(coach, /apiClient\.post<MarkAttentionHandledResponse>\('\/api\/coach\/attention\/handled', payload\)/);
  assert.match(coach, /export async function setKeySession\(assignedWorkoutId: string, payload: SetKeySessionRequest\)/);
  assert.match(coach, /apiClient\.put<AssignedWorkout>\(\s*`\/api\/coach\/assignments\/\$\{encodeURIComponent\(assignedWorkoutId\)\}\/key-session`,\s*payload,/);
  // They carry clubId / coachEmail in the body, so they sit before the session-scoped D3 section.
  assert.ok(coach.indexOf('export async function markAttentionHandled') < coach.indexOf('export async function getCoachDashboard'));
  assert.ok(coach.indexOf('export async function setKeySession') < coach.indexOf('export async function getCoachDashboard'));

  const contracts = read('src/app/api/planning-contracts.ts');
  assert.match(contracts, /export interface MarkAttentionHandledRequest extends PlanningOwnershipInput \{\s*athleteId: string;\s*reason: CoachAttentionReason;\s*handled: boolean;/);
  assert.match(contracts, /export interface MarkAttentionHandledResponse \{\s*athleteId: string;\s*reason: CoachAttentionReason;[\s\S]*?handledAt: string \| null;/);
  assert.match(contracts, /export interface SetKeySessionRequest extends PlanningOwnershipInput \{\s*isKeySession: boolean;/);
  assert.match(contracts, /isKeySession\?: boolean;\s*(?:\/\*\*[^*]*\*\/\s*origin\?: string \| null;\s*)?\}\s*export interface AssignmentGarminSendResponse/);
  assert.match(contracts, /export interface CoachAttentionItem \{\s*reason: CoachAttentionReason;[\s\S]*?occurredAt: string \| null;[\s\S]*?detail: string \| null;\s*handled: boolean;/);
  assert.match(contracts, /CoachRosterWeekDayStatus = 'done' \| 'partial' \| 'missed' \| 'planned' \| 'unplanned_run' \| 'rest'/);
  assert.match(contracts, /weekDays\?: CoachRosterWeekDay\[\] \| null;/);
  // Both the hub list and the roster carry the items and the handled reasons.
  assert.equal(contracts.match(/attentionItems\?: CoachAttentionItem\[\] \| null;/g)?.length, 2);
  assert.equal(contracts.match(/handledReasons\?: CoachAttentionReason\[\] \| null;/g)?.length, 2);
});
test('the hub is one page with three surfaces: today, what needs you, the week; the day list is its own page', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /canMarkHandled=\{data\.isCurrentWeek !== false\}/);
  // Re-spec 2026-11-03: no tabs, the phone header holds a chat icon and "+", the desktop top bar keeps its buttons.
  assert.doesNotMatch(hub, /SegmentedControl|TodayTab|setTab|withCount/);
  assert.match(hub, /actions=\{<CoachTodayActions unread=\{unread\} className="lg:hidden" \/>\}/);
  assert.match(hub, /<CoachQuickActions unread=\{unread\} withNew=\{false\} \/>/);
  // Phone order: today first, then what needs you, then the week. Desktop: what needs you wide on the start column.
  assert.match(hub, /lg:grid-cols-\[minmax\(0,7fr\)_minmax\(0,5fr\)\]/);
  assert.ok(hub.indexOf('<TodayAttendanceGrid') < hub.indexOf('{inbox}'));
  assert.doesNotMatch(hub, /TeamWeekCard/);
  assert.match(hub, /lg:col-start-2 lg:row-start-1">\s*<TodayAttendanceGrid/);
  assert.match(hub, /lg:col-start-1 lg:row-span-2 lg:row-start-1">\s*\{inbox\}/);
  assert.match(hub, /photos=\{photos\}/);
  assert.doesNotMatch(hub, /<TodayAttendanceGrid [^>]*pulse=/);
  // The week proposal, the notes analysis (2026-12-11) and race goals open the "needs you" list instead of stacking
  // as their own cards.
  assert.match(hub, /lead=\{<><WeekProposalCard \/><ProposalNotesReportLead \/><ProposalBuildRunLead \/><RaceGoalSuggestions embedded \/><\/>\}/);
  // "שבוע מוצע" and "תחקיר הצעות" are two equal parts of one strip (owner 2026-12-20, option ג), not pills of their own.
  const card = readFileSync(new URL('../components/coach-board/WeekProposalCard.tsx', import.meta.url), 'utf8');
  const home = card.slice(card.indexOf('export function WeekProposalCard'), card.indexOf('function NoProposalsLine'));
  assert.match(home, /className="g-cm-actions g-cm-proposal-actions"/);
  assert.equal((home.match(/className="g-cm-seg"/g) ?? []).length, 2);
  assert.doesNotMatch(home, /g-btn/);
  const css = readFileSync(new URL('../../styles/glass.css', import.meta.url), 'utf8');
  assert.match(css, /\.g-cm-shortcuts > nav \{ display: contents; \}/);
  assert.match(css, /\.g-cm-seg \{\s*display: flex; flex: 1 1 0;/);
  for (const lead of ['../components/coach/proposal-review/ProposalBuildRun.tsx', '../components/coach/proposal-review/ProposalNotesReport.tsx']) {
    assert.match(readFileSync(new URL(lead, import.meta.url), 'utf8'), /className="g-cm-lead-row g-cm-seg"/);
  }
  assert.match(home, /to=\{PROPOSAL_REVIEW_PATH\}/);
  assert.doesNotMatch(home, /g-link|g-cm-lead-row/);
  assert.match(hub, /if \(dayPage\) \{[\s\S]*?<DayReportPanel \/>/);
  assert.doesNotMatch(hub, /<PulseRow|<UpcomingStrip|eyebrow=|subtitle=/);
  assert.doesNotMatch(hub, /hub-tools|hub-actions|hub-devices|QUICK_ACTIONS|baseCards/);
  assert.doesNotMatch(hub, /Nobody needs attention this week/);
});

test('mark handled hides the row at once, offers Undo and keeps the row with an error on failure', () => {
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(inbox, /setOverrides\(\(current\) => \(\{ \.\.\.current, \[row\.key\]: handledNext \}\)\);/);
  assert.match(inbox, /markAttentionHandled\(\{ clubId, coachEmail, athleteId: row\.athleteId, reason: row\.reason, handled: handledNext \}\)/);
  // Failure: the row comes back (its old state) with an error.
  assert.match(inbox, /setOverrides\(\(current\) => \(\{ \.\.\.current, \[row\.key\]: !handledNext \}\)\);/);
  assert.match(inbox, /Couldn't mark this handled\./);
  assert.match(inbox, /role="alert">\{error\}/);
  // Undo and Reopen send handled: false.
  assert.match(inbox, /const undo = \(row: InboxRow\) => \{\s*closeToast\(\);\s*changeHandled\(row, false,/);
  assert.match(inbox, /const reopen = \(row: InboxRow\) => \{\s*changeHandled\(row, false,/);
  // One Undo for every reason the card closed.
  assert.match(inbox, /onClick=\{\(\) => toast\.rows\.forEach\(undo\)\}>\{t\('Undo'\)\}<\/button>/);
  assert.match(inbox, /describeHandledToast\(row\)/);
  // The toast floats above the page (not inside the blurred card) and is announced.
  assert.match(inbox, /createPortal\(/);
  assert.match(inbox, /role="status"\s+aria-live="polite"/);
});

test('handled items sit behind a toggle, muted, with Reopen; the empty state says everything is handled', () => {
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(inbox, /t\('Show handled \(\{count\}\)', \{ count: handled\.length \}\)/);
  assert.match(inbox, /aria-expanded=\{showHandled\}/);
  assert.match(inbox, /\{t\('Reopen'\)\}/);
  assert.match(inbox, /t\('Everything is handled'\)/);
  assert.match(inbox, /All clear\. Nobody needs you right now\./);
  // Each row: name, reason (tone + icon + words), detail, relative time, one short action, Mark handled.
  assert.match(inbox, /<AttentionReasonBadge reason=\{row\.reason\} label=\{row\.label\}/);
  assert.match(inbox, /row\.detail \? <p/);
  assert.match(inbox, /<time className="g-small g-muted whitespace-nowrap" dateTime=\{\(row\.reason === 'workout_to_review' && row\.runDate\) \|\| row\.occurredAt\}>\{time\}<\/time>/);
  assert.match(inbox, /getAttentionShortAction\(row\.reason\)/);
  assert.match(inbox, /data-today-handle/);
});

test('the list keeps its keyboard: J and K move, E marks handled', () => {
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(inbox, /key !== 'j' && key !== 'k' && key !== 'e'/);
  assert.match(inbox, /aria-keyshortcuts="J K E"/);
});

test('every reason badge pairs its colour with an icon and words', () => {
  const badge = read('src/app/components/coach/AttentionReasonBadge.tsx');
  for (const reason of ['delivery_failed', 'pain_reported', 'new_comment', 'missed_key_session', 'missed_workouts', 'no_upcoming_plan', 'load_spike', 'low_adherence', 'low_compliance', 'garmin_reconnect', 'no_recent_run']) {
    assert.match(badge, new RegExp(String.raw`\b${reason}: [A-Z]\w+,`), reason);
  }
  assert.match(badge, /<AttentionReasonIcon reason=\{reason\} \/>\s*\{label \|\| info\.label\}/);
  assert.match(badge, /tone=\{muted \? 'neutral' : info\.tone\}/);
});

test('the roster shows a week strip per athlete, no handled line, and a week selector', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(roster, /<WeekStrip days=\{buildWeekStrip\(row\.weekDays, todayIso\)\} name=\{row\.name\} doneCheck \/>/);
  // In the table's "7 days" column; the mobile row draws the same strip from buildWeekStrip.
  assert.equal(roster.match(/<RosterWeekStrip row=\{row\} todayIso=\{todayIso\} \/>/g)?.length, 1);
  assert.match(roster, /days=\{buildWeekStrip\(row\.weekDays, todayIso\)\}/);
  // 2026-11-01: what was handled leaves the roster (it lives on the Today inbox), no "טופל" line anywhere here.
  assert.doesNotMatch(roster, /RosterHandled|'Handled: \{reasons\}'/);
  assert.match(roster, /<WeekNavigator label=\{t\('Roster week'\)\} weekStart=\{weekStart\} currentWeekStart=\{currentWeekStart\} onChange=\{setWeekStart\} compact \/>/);
  assert.match(roster, /\}, \[currentWeekStart, weekStart\]\);/);
  // Reason badges carry an icon as well as the colour.
  assert.match(roster, /<ReasonChipLink flags=\{rosterReasonFlags\(row\.flags\)\} athleteId=\{row\.athleteId\}/);
  assert.match(read('src/app/components/coach/AthleteRosterParts.tsx'), /<AttentionReasonBadge reason=\{chip\.reason\}/);
  assert.doesNotMatch(roster, /getAttentionReasonTone/);
});

test('the week strip draws a different shape per status and labels every day', () => {
  const strip = read('src/app/components/coach/WeekStrip.tsx');
  assert.match(strip, /status === 'done' && !check \? <circle[^>]*fill="var\(--g-actual\)"/);
  // The computer roster (doneCheck): a done day is a green ✓.
  assert.match(strip, /status === 'done' && check \? <path[^>]*stroke="var\(--g-good\)"/);
  assert.doesNotMatch(strip, /status === 'partial'/);
  assert.match(strip, /status === 'missed' \? <path d="M3\.5 3\.5l7 7M10\.5 3\.5l-7 7"/);
  assert.match(strip, /status === 'planned' \? <circle[^>]*stroke="var\(--g-planned\)"/);
  assert.match(strip, /status === 'unplanned_run' \? <circle cx="7" cy="7" r="2\.25"/);
  assert.match(strip, /<span className="sr-only">\{day\.isToday \? t\('\{label\} \(today\)', \{ label: day\.label \}\) : day\.label\}<\/span>/);
});

test('scheduled workouts: mark or unmark a key session from the row menu, with a Key badge', () => {
  const assignments = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(assignments, /setKeySession\(assignment\.assignedWorkoutId, \{ clubId, coachEmail, isKeySession: next \}\)/);
  assert.match(assignments, /setAssignments\(\(current\) => applyKeySession\(current, assignment\.assignedWorkoutId, saved\)\);/);
  assert.match(assignments, /\{getKeySessionMenuLabel\(isKeySession\(assignment\)\)\}/);
  assert.match(assignments, /\{isKeySession\(assignment\) \? <KeySessionBadge workout=\{assignment\} \/> : null\}/);
  // The schedule dialog is left alone (another change owns it).
  assert.doesNotMatch(assignments, /isKeySession: (true|false|createForm)/);

  const details = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  assert.match(details, /\{isKeySession\(workout\) \? <KeySessionBadge workout=\{workout\} \/> : null\}/);

  // 2026-12-22 (owner): the tag says what the session is: "Quality session", "Long run" on a long run; never "Key".
  const badge = read('src/app/components/planning/KeySessionBadge.tsx');
  assert.match(badge, /<Star className="h-3 w-3 fill-current" aria-hidden="true" \/>\s*\{keySessionLabel\(workout\)\}/);
  assert.doesNotMatch(badge, /t\('Key'\)/);
});
