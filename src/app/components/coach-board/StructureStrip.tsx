import { ltr, t } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { compactExtent } from '../planning/structure-motif';
import { formatPaceClock } from '../../utils/formatters';
import { estimateLeaf, estimateStep, FEEL_LABELS, feelWordOf, type AthletePaceContext } from './athlete-estimate';
import { anchorOf, assignParts, isEasyRun, mainSets, paceTone } from './assign-flow';

// The workout on one row (approved sketch, 2026-10-31), the same on desktop and phone: warm-up and cool-down are thin
// side chapters, the main set takes the width (each bar as long as its time, as tall as its effort). A caption sits
// under each chapter; hover or tap on a bar shows its distance or time, pace and time. Replaces the tall chart.

type Tone = ReturnType<typeof paceTone>;
type Bar = { key: string; rest: boolean; grow: number; tone: Tone; tip: string };

const HEIGHT: Record<Tone, number> = { e: 9, m: 14, t: 17, k: 18, i: 20, r: 22, x: 14 };
const kindOf = (step: WorkoutStep) => (step.stepType || '').trim().toLowerCase();
const isRest = (step: WorkoutStep) => ['rest', 'recover', 'recovery'].includes(kindOf(step));
const repeatsOf = (step: WorkoutStep) => Math.max(1, Math.round(Number(step.repeatCount) || 1));
const extentOf = (list: ReadonlyArray<WorkoutStep>) => list.map((step) => compactExtent(step as never)).filter(Boolean).join(' + ');
const perKm = (pace: number | null | undefined) => (pace ? t('pace {pace}/km', { pace: formatPaceClock(pace) }) : '');
/** "pace 3:50/km", or the effort word of a step run by feel ("מהיר"): its estimated pace is not a target. */
const targetOf = (step: WorkoutStep | undefined, pace: AthletePaceContext) => {
  if (!step) return '';
  const feel = feelWordOf(step.plannedNotes);
  return feel ? t(FEEL_LABELS[feel]) : perKm(estimateLeaf(step, pace).pace);
};
const clock = (seconds: number | null | undefined) => {
  if (!seconds) return '';
  const whole = Math.round(seconds);
  return ltr(`${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`);
};

/** Seconds a step takes, also without a pace for it (a distance at about 5:30/km), so every bar has a length. */
function secondsOf(step: WorkoutStep, pace: AthletePaceContext): number {
  const estimate = estimateStep(step, pace);
  return Math.max(1, estimate.seconds ?? (estimate.meters ? estimate.meters * 0.33 : 60));
}

/** The runs and rests of the main part in order, the reps unrolled; the last rest of a set and the jog into the cool-down left out. */
function mainBars(main: ReadonlyArray<WorkoutStep>, pace: AthletePaceContext): Bar[] {
  const leaves: WorkoutStep[] = [];
  const unroll = (step: WorkoutStep) => {
    if (kindOf(step) !== 'repeat') {
      leaves.push(step);
      return;
    }
    const children = step.children ?? [];
    for (let rep = 0; rep < repeatsOf(step); rep += 1) children.forEach(unroll);
    if (leaves.length && isRest(leaves[leaves.length - 1])) leaves.pop();
  };
  main.forEach(unroll);
  if (leaves.length && isRest(leaves[leaves.length - 1])) leaves.pop();
  const runs = leaves.filter((step) => !isRest(step)).length;
  let run = 0;
  return leaves.map((step, index) => {
    const extent = compactExtent(step as never);
    if (isRest(step)) {
      const feel = feelWordOf(step.plannedNotes);
      const tip = kindOf(step) === 'rest' ? t('Rest {extent}', { extent }) : feel && feel !== 'easy' ? `${extent} · ${t(FEEL_LABELS[feel])}` : t('Jog {extent}', { extent });
      return { key: `r${index}`, rest: true, grow: secondsOf(step, pace), tone: 'x', tip };
    }
    run += 1;
    const value = estimateLeaf(step, pace);
    const anchor = anchorOf(step);
    return {
      key: `w${index}`,
      rest: false,
      grow: secondsOf(step, pace),
      tone: anchor ? paceTone(anchor) : 'e',
      tip: [runs > 1 ? t('Rep {n}', { n: run }) : '', extent, targetOf(step, pace), clock(value.seconds)].filter(Boolean).join(' · '),
    };
  });
}

/** The main part's caption: "5×1.5km@I · 3:52/ק״מ · ג׳וג 90s" for one set, the sets joined for more. */
export function mainCaption(steps: ReadonlyArray<WorkoutStep>, pace: AthletePaceContext) {
  const sets = mainSets(steps);
  const labels = sets.map((set) => {
    const anchor = set.anchor || (isEasyRun(set.work) ? 'E' : '');
    return ltr(`${set.reps > 1 ? `${set.reps}×` : ''}${set.work ? compactExtent(set.work as never) : ''}${anchor ? `@${anchor}` : ''}`);
  });
  if (sets.length !== 1) return { label: labels.join(' + '), pace: '', rest: '' };
  const [set] = sets;
  // A set run by feel has no target pace: its "@fast" already says it.
  const value = set.work && !feelWordOf(set.work.plannedNotes) ? estimateLeaf(set.work, pace).pace : null;
  const rest = set.rest ? compactExtent(set.rest as never) : '';
  return {
    label: labels[0],
    pace: value ? formatPaceClock(value) : '',
    rest: rest ? (kindOf(set.rest!) === 'rest' ? t('Rest {extent}', { extent: rest }) : t('Jog {extent}', { extent: rest })) : '',
  };
}

export function StructureStrip({ steps, pace, className }: { steps: ReadonlyArray<WorkoutStep>; pace: AthletePaceContext; className?: string }) {
  const parts = assignParts(steps);
  const bars = mainBars(parts.main, pace);
  const strides = parts.strides.reduce((sum, set) => sum + repeatsOf(set), 0);
  const warmup = extentOf(parts.warmup);
  const cooldown = extentOf(parts.cooldown);
  const caption = mainCaption(steps, pace);
  const warmupText = warmup ? t('Warm-up {extent}', { extent: warmup }) : strides ? t('Strides') : '';
  const cooldownText = cooldown ? t('Cool-down {extent}', { extent: cooldown }) : '';
  const bookendTip = (text: string, list: ReadonlyArray<WorkoutStep>) => [text, targetOf(list[0], pace)].filter(Boolean).join(' · ');
  const stridesTip = parts.strides.map((set) => {
    const run = (set.children ?? []).find((child) => !isRest(child));
    return ltr(`${repeatsOf(set)}×${run ? compactExtent(run as never) : ''}`);
  }).join(' + ');
  const label = [warmupText, strides && warmup ? `${t('Strides')} ${stridesTip}` : '', [caption.label, caption.pace ? t('pace {pace}/km', { pace: caption.pace }) : '', caption.rest].filter(Boolean).join(' · '), cooldownText]
    .filter(Boolean).join(' · ');

  return (
    <div className={cn('g-ss', warmupText && cooldownText && 'is-both', className)} role="img" aria-label={label} data-testid="structure-strip">
      {warmupText ? (
        <div className="g-ss-ch is-side is-first">
          <div className="g-ss-bars">
            {warmup ? <i className="g-ss-easy" tabIndex={0} data-tip={bookendTip(warmupText, parts.warmup)} /> : null}
            {strides ? (
              <span className="g-ss-strides" tabIndex={0} data-tip={`${t('Strides')} ${stridesTip}`}>
                {Array.from({ length: Math.min(strides, 10) }, (_, index) => <i key={index} />)}
              </span>
            ) : null}
          </div>
          <span className="g-ss-cap">{warmupText}</span>
        </div>
      ) : null}
      <div className="g-ss-ch is-main">
        <div className="g-ss-bars">
          {bars.map((bar) => (
            <i
              key={bar.key}
              className={bar.rest ? 'g-ss-rest' : 'g-ss-rep'}
              data-tone={bar.rest ? undefined : bar.tone}
              style={{ flexGrow: bar.grow, height: bar.rest ? undefined : HEIGHT[bar.tone] }}
              tabIndex={0}
              data-tip={bar.tip}
            />
          ))}
        </div>
        <span className="g-ss-cap">
          {caption.label}
          {caption.pace ? <> · <b>{t('pace {pace}/km', { pace: caption.pace })}</b></> : null}
          {caption.rest ? ` · ${caption.rest}` : null}
        </span>
      </div>
      {cooldownText ? (
        <div className="g-ss-ch is-side is-last">
          <div className="g-ss-bars"><i className="g-ss-easy" tabIndex={0} data-tip={bookendTip(cooldownText, parts.cooldown)} /></div>
          <span className="g-ss-cap">{cooldownText}</span>
        </div>
      ) : null}
    </div>
  );
}
