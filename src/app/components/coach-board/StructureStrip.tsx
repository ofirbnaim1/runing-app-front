import { ltr, t } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { compactExtent } from '../planning/structure-motif';
import { formatCodeDistance } from '../planning/workout-code';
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
/** The meters of a step measured by distance (0 for time or the lap button). */
const metersOf = (step: WorkoutStep) => {
  const value = Number(step.durationValue);
  if (step.advancementType === 'lap_button_press' || !Number.isFinite(value)) return 0;
  return step.durationUnit === 'km' ? value * 1000 : step.durationUnit === 'meters' ? value : 0;
};
/** "1.5 ק"מ", "400 m", "90s": a distance in km with no trailing zeros (never "1.50"). */
const extentText = (step: WorkoutStep) => {
  const value = Number(step.durationValue);
  const meters = step.durationUnit === 'km' ? value * 1000 : step.durationUnit === 'meters' ? value : 0;
  if (step.advancementType !== 'lap_button_press' && meters >= 1000) return `${ltr(String(Math.round(meters / 10) / 100))} ${t('km')}`;
  return compactExtent(step as never);
};
const extentOf = (list: ReadonlyArray<WorkoutStep>) => list.map(extentText).filter(Boolean).join(' + ');
/** The estimate at the athlete's paces; a step resolved by the server (a scheduled workout) brings its own pace. */
function leafOf(step: WorkoutStep, pace: AthletePaceContext) {
  const estimate = estimateLeaf(step, pace);
  const resolved = (step as { resolvedPaceSecondsPerKm?: number | null }).resolvedPaceSecondsPerKm;
  if (estimate.pace != null || !resolved || resolved <= 0) return estimate;
  const seconds = estimate.seconds ?? (estimate.meters != null ? Math.round((estimate.meters / 1000) * resolved) : null);
  const meters = estimate.meters ?? (estimate.seconds != null ? Math.round((estimate.seconds / resolved) * 1000) : null);
  return { ...estimate, seconds, meters, pace: resolved };
}
const NO_PACE: AthletePaceContext = { anchors: null };
/** "5×1.5 ק"מ", "8×400 מ׳", "6×90s": the count and the number read as one left-to-right run, the Hebrew unit after it. */
function countedExtent(reps: number, step: WorkoutStep) {
  const extent = extentText(step).replace(/[⁦-⁩]/g, '');
  const count = reps > 1 ? `${reps}×` : '';
  if (!/[֐-׿]/.test(extent)) return ltr(`${count}${extent}`);
  const number = extent.match(/^[\d.:]+/)?.[0] ?? '';
  return `${ltr(`${count}${number}`)}${extent.slice(number.length)}`;
}
const perKm = (pace: number | null | undefined) => (pace ? t('pace {pace}/km', { pace: formatPaceClock(pace) }) : '');
/** "pace 3:50/km", or the effort word of a step run by feel ("מהיר"): its estimated pace is not a target. */
const targetOf = (step: WorkoutStep | undefined, pace: AthletePaceContext) => {
  if (!step) return '';
  const feel = feelWordOf(step.plannedNotes);
  return feel ? t(FEEL_LABELS[feel]) : perKm(leafOf(step, pace).pace);
};
const clock = (seconds: number | null | undefined) => {
  if (!seconds) return '';
  const whole = Math.round(seconds);
  return ltr(`${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`);
};

/** Seconds a step takes, also without a pace for it (a distance at about 5:30/km), so every bar has a length. */
function secondsOf(step: WorkoutStep, pace: AthletePaceContext): number {
  const estimate = kindOf(step) === 'repeat' ? estimateStep(step, pace) : leafOf(step, pace);
  return Math.max(1, estimate.seconds ?? (estimate.meters ? estimate.meters * 0.33 : 60));
}

/**
 * The runs and rests of the main part in order, the reps unrolled: one to one with the workout, every rest kept
 * (the owner, 2026-11-29: the chart drops nothing of the workout; it had hidden the minute between two sets).
 */
function mainBars(main: ReadonlyArray<WorkoutStep>, pace: AthletePaceContext): Bar[] {
  const leaves: WorkoutStep[] = [];
  const unroll = (step: WorkoutStep) => {
    if (kindOf(step) !== 'repeat') {
      leaves.push(step);
      return;
    }
    const children = step.children ?? [];
    for (let rep = 0; rep < repeatsOf(step); rep += 1) children.forEach(unroll);
  };
  main.forEach(unroll);
  const runs = leaves.filter((step) => !isRest(step)).length;
  let run = 0;
  return leaves.map((step, index) => {
    const extent = extentText(step);
    if (isRest(step)) {
      const feel = feelWordOf(step.plannedNotes);
      const tip = kindOf(step) === 'rest' ? t('Rest {extent}', { extent }) : feel && feel !== 'easy' ? `${extent} · ${t(FEEL_LABELS[feel])}` : t('Jog {extent}', { extent });
      return { key: `r${index}`, rest: true, grow: secondsOf(step, pace), tone: 'x', tip };
    }
    run += 1;
    const value = leafOf(step, pace);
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

/** The main part's caption: "5×1.5 ק"מ @I · 3:52/ק"מ · ג׳וג 90s" for one set, the sets joined for more. */
export function mainCaption(steps: ReadonlyArray<WorkoutStep>, pace: AthletePaceContext = NO_PACE) {
  const sets = mainSets(steps);
  // Consecutive sets of one length at one pace join, like the workout's name: 12K@M + 1.6K@10K + 1.6K@10K−3s + …
  // reads "12K@M−5s + 4×1.6K@10K"; an offset that changes between them is left out, one shared by all stays.
  const groups: { reps: number; extent: string; base: string; anchors: string[] }[] = [];
  for (const set of sets) {
    const anchor = (set.anchor || (isEasyRun(set.work) ? 'E' : '')).replace(/[⁦-⁩]/g, '').trim();
    const meters = set.work ? metersOf(set.work) : 0;
    const extent = (!set.work ? '' : anchor && meters > 0 ? formatCodeDistance(meters) : extentText(set.work)).replace(/[⁦-⁩]/g, '');
    const base = anchor.split(/\s/)[0];
    const last = groups[groups.length - 1];
    if (last && set.reps === 1 && last.extent === extent && last.base === base && extent) {
      last.reps += 1;
      last.anchors.push(anchor);
    } else groups.push({ reps: set.reps, extent, base, anchors: [anchor] });
  }
  // One left-to-right code per part, "10×400@I", "5×1.5K@T", written like the workout's name: split in islands, the
  // Hebrew line put "@I" first, and a Hebrew unit inside the island moved its geresh.
  const labels = groups.map((group) => {
    const anchor = group.anchors.every((one) => one === group.anchors[0]) ? group.anchors[0] : group.base;
    return ltr(`${group.reps > 1 ? `${group.reps}×` : ''}${group.extent}${anchor ? `@${anchor}` : ''}`);
  });
  if (sets.length !== 1) return { label: labels.join(' + '), parts: labels, pace: '', rest: '' };
  const [set] = sets;
  // A set run by feel has no target pace: its "@fast" already says it.
  const value = set.work && !feelWordOf(set.work.plannedNotes) ? leafOf(set.work, pace).pace : null;
  const rest = set.rest ? extentText(set.rest) : '';
  return {
    label: labels[0],
    parts: labels,
    pace: value ? formatPaceClock(value) : '',
    rest: rest ? (kindOf(set.rest!) === 'rest' ? t('Rest {extent}', { extent: rest }) : t('Jog {extent}', { extent: rest })) : '',
  };
}

/**
 * `pace` is the athlete's (the assign flow); without it a Library or scheduled workout shows its own fixed and resolved paces.
 * `still`: inside a card that is itself a button, the bars take no focus and show no tips.
 * `mainCaption={false}`: under a title that already is the workout code (Home), the main part is not captioned again.
 */
export function StructureStrip({ steps, pace = NO_PACE, className, still = false, mainCaption: showMainCaption = true }: { steps: ReadonlyArray<WorkoutStep>; pace?: AthletePaceContext; className?: string; still?: boolean; mainCaption?: boolean }) {
  const tip = (text: string) => (still ? {} : { tabIndex: 0, 'data-tip': text });
  const parts = assignParts(steps);
  const bars = mainBars(parts.main, pace);
  const strides = parts.strides.reduce((sum, set) => sum + repeatsOf(set), 0);
  const warmup = extentOf(parts.warmup);
  const cooldown = extentOf(parts.cooldown);
  const caption = mainCaption(steps, pace);
  // An open warm-up or cool-down (ended by the lap button) has no length to write, but it is still a step of the
  // workout: it keeps its chapter, named without a length (owner 2026-12-15: his open warm-up vanished from Home).
  const hasWarmup = parts.warmup.length > 0;
  const warmupText = warmup ? t('Warm-up {extent}', { extent: warmup }) : hasWarmup ? t('Warm-up') : strides ? t('Strides') : '';
  const cooldownText = cooldown ? t('Cool-down {extent}', { extent: cooldown }) : parts.cooldown.length > 0 ? t('Cool-down') : '';
  const bookendTip = (text: string, list: ReadonlyArray<WorkoutStep>) => [text, targetOf(list[0], pace)].filter(Boolean).join(' · ');
  const stridesTip = parts.strides.map((set) => {
    const run = (set.children ?? []).find((child) => !isRest(child));
    return run ? countedExtent(repeatsOf(set), run) : ltr(`${repeatsOf(set)}×`);
  }).join(' + ');
  const label = [warmupText, strides && hasWarmup ?`${t('Strides')} ${stridesTip}` : '', [caption.label, caption.pace ? t('pace {pace}/km', { pace: caption.pace }) : '', caption.rest].filter(Boolean).join(' · '), cooldownText]
    .filter(Boolean).join(' · ');

  return (
    <div className={cn('g-ss-wrap', className)}>
    <div className={cn('g-ss', warmupText && cooldownText && 'is-both')} role="img" aria-label={label} data-testid="structure-strip">
      {warmupText ? (
        <div className="g-ss-ch is-side is-first">
          <div className="g-ss-bars">
            {hasWarmup ? <i className="g-ss-easy" {...tip(bookendTip(warmupText, parts.warmup))} /> : null}
            {strides ? (
              <span className="g-ss-strides" {...tip(`${t('Strides')} ${stridesTip}`)}>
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
              {...tip(bar.tip)}
            />
          ))}
        </div>
        {showMainCaption ? <span className="g-ss-cap is-parts">
          {/* Never cut with "…": the line breaks only between the parts, at "+", and a part stays whole. */}
          {caption.parts.map((part, index) => <span key={index} className="g-ss-part">{index > 0 ? ' + ' : ''}{part}</span>)}
          {caption.pace ? <> · <b>{t('pace {pace}/km', { pace: caption.pace })}</b></> : null}
          {caption.rest ? ` · ${caption.rest}` : null}
        </span> : null}
      </div>
      {cooldownText ? (
        <div className="g-ss-ch is-side is-last">
          <div className="g-ss-bars"><i className="g-ss-easy" {...tip(bookendTip(cooldownText, parts.cooldown))} /></div>
          <span className="g-ss-cap">{cooldownText}</span>
        </div>
      ) : null}
    </div>
    </div>
  );
}
