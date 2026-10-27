import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import { groupOrganizeRows, isNamedSession, organizedType, planLibraryOrganize } from './library-organize.ts';

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`,
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'distance',
    durationValue: 1,
    durationUnit: 'km',
    plannedNotes: '',
    repeatCount: null,
    children: [],
    ...overrides,
  };
}
const meters = (value: number, plannedNotes = '', stepType = 'run') => step({ stepType, durationValue: value, durationUnit: 'meters', plannedNotes });
const minutes = (value: number, plannedNotes = '', stepType = 'run') => step({ stepType, durationKind: 'time', durationValue: value, durationUnit: 'minutes', plannedNotes });
const repeat = (count: number, children: WorkoutStep[]) => step({ stepType: 'repeat', repeatCount: count, durationValue: null, durationKind: '', durationUnit: '', children });

function template(overrides: Partial<WorkoutTemplate>): WorkoutTemplate {
  counter += 1;
  return {
    templateId: `t${counter}`,
    name: '',
    notes: '',
    code: '',
    workoutType: '',
    folderId: '',
    steps: [],
    version: 1,
    status: 'active',
    ...overrides,
  } as WorkoutTemplate;
}

const folderNameOf = (type: string) => `folder:${type}`;

test('threshold joins tempo, R-paced intervals become Repetitions', () => {
  const tempo = template({ workoutType: 'threshold', code: 'THRS·3×(10m+2m)', steps: [repeat(3, [minutes(10, 'vdot_threshold'), minutes(2, '', 'recover')])] });
  assert.equal(organizedType(tempo), 'tempo');
  const reps = template({ workoutType: 'intervals', code: 'INTV·8×(200@R+200)·3.2KM', steps: [repeat(8, [meters(200, 'vdot_repetition'), meters(200, '', 'recover')])] });
  assert.equal(organizedType(reps), 'repetitions');
  const vo2 = template({ workoutType: 'intervals', code: 'INTV·5×(1K+2m)', steps: [repeat(5, [meters(1000, 'vdot_interval'), minutes(2, '', 'recover')])] });
  assert.equal(organizedType(vo2), 'intervals');
});

test('a session known by a word keeps its name and code', () => {
  assert.equal(isNamedSession('INTV·MICHIGAN·12.8KM'), true);
  assert.equal(isNamedSession('FRTK·MONA'), true);
  assert.equal(isNamedSession('STRD·DRILLS+6×100'), true);
  assert.equal(isNamedSession('EASY·8K+6 strides'), false);
  assert.equal(isNamedSession('INTV·5×(1K+2m)@5K·~5.0KM'), false);
});

test('the plan renames to the new code and files into the type folder; tidy workouts are left out', () => {
  const tempo = template({ name: 'THRS·3×(10m+2m)', workoutType: 'threshold', code: 'THRS·3×(10m+2m)', steps: [repeat(3, [minutes(10, 'vdot_threshold'), minutes(2, '', 'recover')])] });
  const freeText = template({ name: 'Intervals 1500*5', workoutType: 'intervals', code: 'INT · 5×(1.5K+90s)', folderId: 'old', steps: [repeat(5, [meters(1500, 'vdot_10k'), step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' })])] });
  const michigan = template({ name: 'INTV·MICHIGAN·12.8KM', workoutType: 'intervals', code: 'INTV·MICHIGAN·12.8KM', steps: [minutes(10, 'vdot_threshold')] });
  const tidyCode = 'INTV·5×(1K@5K+2m)·~6.8KM';
  const tidy = template({ name: tidyCode, workoutType: 'intervals', code: tidyCode, folderId: 'f-int', steps: [repeat(5, [meters(1000, 'vdot_5k'), minutes(2, '', 'recover')])] });
  const folders = [{ folderId: 'f-int', name: 'folder:intervals' }];
  const rows = planLibraryOrganize([tempo, freeText, michigan, tidy], folders, folderNameOf);

  assert.deepEqual(rows.map((row) => row.template.templateId), [tempo.templateId, freeText.templateId, michigan.templateId]);
  const [r1, r2, r3] = rows;
  assert.equal(r1.type, 'tempo');
  assert.equal(r1.code, 'TMPO·3×(10m@T+2m)·~8.0KM');
  assert.equal(r1.name, 'TMPO·3×(10m@T+2m)·~8.0KM');
  assert.equal(r1.folderName, 'folder:tempo');
  assert.equal(r1.folderId, '');
  assert.deepEqual(r1.changes, { type: true, code: true, name: true, folder: true });

  assert.equal(r2.code, 'INTV·5×(1.5K@10K+90s)·~8.9KM');
  assert.equal(r2.name, r2.code);
  assert.equal(r2.folderId, 'f-int');

  assert.equal(r3.named, true);
  assert.equal(r3.name, 'INTV·MICHIGAN·12.8KM');
  assert.equal(r3.code, 'INTV·MICHIGAN·12.8KM');
  assert.deepEqual(r3.changes, { type: false, code: false, name: false, folder: true });

  const groups = groupOrganizeRows(rows);
  assert.deepEqual(groups.map((group) => [group.folderName, group.rows.length]), [['folder:tempo', 1], ['folder:intervals', 2]]);
});

test('"other" workouts keep their folder', () => {
  const other = template({ name: 'Mobility', workoutType: 'other', code: 'OT · 8×800', folderId: 'mine', steps: [] });
  const [row] = planLibraryOrganize([other], [], folderNameOf);
  assert.equal(row.folderName, '');
  assert.equal(row.folderId, 'mine');
  assert.equal(row.changes.folder, false);
});

test('marathon and half-marathon pace work becomes tempo, or a long run when it finishes a long easy run', () => {
  const km = (value: number, plannedNotes = '', stepType = 'run') => step({ stepType, durationValue: value, durationUnit: 'km', plannedNotes });
  const tempoMp = template({ workoutType: 'marathon_pace', code: 'MPCE·16K', steps: [km(3, '', 'warmup'), km(16, 'vdot_marathon'), km(2, '', 'cooldown')] });
  const longMp = template({ workoutType: 'marathon_pace', steps: [km(18, 'vdot_easy'), km(6, 'vdot_marathon')] });
  const blocksMp = template({ code: 'MPCE·3×(5K+1K)', steps: [km(8, '', 'warmup'), repeat(3, [km(5, 'vdot_marathon'), km(1, '', 'recover')]), km(3, '', 'cooldown')] });
  const halfReps = template({ workoutType: 'half_marathon', steps: [km(3, '', 'warmup'), repeat(2, [km(6, 'vdot_half'), minutes(3, '', 'recover')]), km(2, '', 'cooldown')] });
  assert.equal(organizedType(tempoMp), 'tempo');
  assert.equal(organizedType(longMp), 'long');
  assert.equal(organizedType(blocksMp), 'long');
  assert.equal(organizedType(halfReps), 'tempo');

  const rows = planLibraryOrganize([tempoMp, longMp, halfReps], [], (type) => type);
  assert.deepEqual(rows.map((row) => row.code), ['TMPO·16K@M·21.0KM', 'LONG·18K›6K@M·24.0KM', 'TMPO·2×(6K@HM+3m)·~18.1KM']);
});
