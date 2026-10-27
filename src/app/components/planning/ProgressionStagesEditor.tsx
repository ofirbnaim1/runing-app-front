import { useEffect, useState, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Lock, Plus, X } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { ChipRow, Segments } from './BlockBuilder';
import { anchorTone } from './family-browser-model';
import {
  STAGE_LIMIT,
  isTimeStage,
  moveStage,
  nextStage,
  paceOfToken,
  stageAnchorAxis,
  stageLengthAxis,
  stageSeconds,
  stagesCode,
  stagesSummary,
  stairHeights,
  tokenOfPace,
  type ProgressionStage,
} from './progression-stages';
import { d, m, tokenMeters, tokenSeconds, tokenText, type Pace } from './workout-catalog.ts';

// "בנה שלבים": a progression of any number of stages. Each row opens in place (time or distance, a length chip, an
// anchor chip, "אחר" for both); rows drag to reorder (↑ ↓ on touch). The staircase, the summary and the locked code
// follow every change. On a phone it is a bottom sheet.

type Props = {
  initial: ReadonlyArray<ProgressionStage>;
  /** Saves the workout to the Library, then goes on (to the athletes, or back to the matrix). */
  saveLabel: string;
  onSave: (stages: ProgressionStage[]) => void;
  /** Goes on to the athletes without a Library workout; absent where there is nowhere to go on to. */
  onContinue?: (stages: ProgressionStage[]) => void;
  onClose: () => void;
  busy?: boolean;
};

const paceTone = (pace: Pace) => (pace.startsWith('p') ? 'x' : anchorTone(pace));
const anchorAxis = stageAnchorAxis();

/** The same stage measured the other way, rounded to a chip a coach would pick. */
function remeasure(stage: ProgressionStage, kind: 'time' | 'distance'): ProgressionStage {
  if (kind === 'time') return { ...stage, length: m(Math.max(1, Math.round(tokenSeconds(stage.length, stage.pace) / 60))) };
  const km = Math.max(0.5, Math.round(tokenMeters(stage.length, stage.pace) / 500) / 2);
  return { ...stage, length: d(km * 1000) };
}

export function ProgressionStagesEditor({ initial, saveLabel, onSave, onContinue, onClose, busy }: Props) {
  const [stages, setStages] = useState<ProgressionStage[]>(() => [...initial]);
  const [open, setOpen] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const summary = stagesSummary(stages);
  const heights = stairHeights(stages);
  const code = stagesCode(stages);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const update = (index: number, stage: ProgressionStage) => setStages((list) => list.map((one, at) => (at === index ? stage : one)));
  const move = (from: number, to: number) => {
    setStages((list) => moveStage(list, from, to));
    setOpen((current) => (current === from ? to : current));
  };
  const remove = (index: number) => {
    setStages((list) => list.filter((_, at) => at !== index));
    setOpen(null);
  };
  const add = () => {
    setStages((list) => [...list, nextStage(list)]);
    setOpen(stages.length);
  };
  const onDrop = (event: DragEvent, index: number) => {
    event.preventDefault();
    if (dragging !== null) move(dragging, index);
    setDragging(null);
  };

  return (
    <div className="g-ps-layer" data-testid="stages-editor">
      <button type="button" className="g-ps-backdrop" aria-label={t('Close')} onClick={onClose} />
      <section className="g-lf g-ps" role="dialog" aria-modal="true" aria-labelledby="g-ps-title">
        <div className="g-lf-sheet-grab" aria-hidden />
        <header className="g-ps-head">
          <div className="min-w-0">
            <h2 id="g-ps-title" className="g-lf-pane-title">{t('Build stages')} <span className="g-ps-type" dir="ltr">PROG</span></h2>
            <p className="g-lf-pane-sub">{t('Each stage a length and a pace; drag to change the order')}</p>
          </div>
          <button type="button" className="g-lf-icon-btn" aria-label={t('Close')} onClick={onClose}><X size={16} /></button>
        </header>

        <div className="g-ps-stair" aria-hidden data-testid="stages-stair">
          {stages.map((stage, index) => (
            <b key={index} data-anchor={paceTone(stage.pace)} style={{ flexGrow: Math.max(1, stageSeconds(stage)), height: `${Math.round(heights[index] * 100)}%` }} />
          ))}
        </div>
        <p className="g-ps-sum g-num" data-testid="stages-summary">
          <span>{t('Main part')}: <b>{summary.mainMinutes}m</b></span>
          {summary.wrapped ? <span>{t('With warm-up and cool-down')}: <b>{summary.totalMinutes}m</b></span> : null}
          <span>~<b>{t('{n} km', { n: summary.km.toFixed(1) })}</b></span>
        </p>

        <ol className="g-ps-list">
          {stages.map((stage, index) => {
            const tone = paceTone(stage.pace);
            const isOpen = open === index;
            return (
              <li
                key={index}
                className={cn('g-ps-row', isOpen && 'is-open', dragging === index && 'is-dragging')}
                data-anchor={tone}
                onDragOver={(event) => { if (dragging !== null) event.preventDefault(); }}
                onDrop={(event) => onDrop(event, index)}
                data-testid="stages-row"
              >
                <div className="g-ps-row-line">
                  <span
                    className="g-ps-grip"
                    draggable
                    onDragStart={(event) => { setDragging(index); event.dataTransfer.effectAllowed = 'move'; }}
                    onDragEnd={() => setDragging(null)}
                    aria-hidden
                  >
                    <GripVertical size={15} />
                  </span>
                  <button type="button" className="g-ps-row-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : index)}>
                    <span className="g-ps-no g-num">{index + 1}</span>
                    <span className="g-ps-len g-num">{tokenText(stage.length)}</span>
                    <span className="g-ps-anc" dir="ltr">{tokenText(tokenOfPace(stage.pace), anchorAxis)}</span>
                  </button>
                  <span className="g-ps-row-actions">
                    <button type="button" className="g-lf-icon-btn" aria-label={t('Move up')} disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={14} /></button>
                    <button type="button" className="g-lf-icon-btn" aria-label={t('Move down')} disabled={index === stages.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={14} /></button>
                    <button type="button" className="g-lf-icon-btn" aria-label={t('Remove stage')} disabled={stages.length <= 2} onClick={() => remove(index)}><X size={14} /></button>
                  </span>
                </div>
                {isOpen ? (
                  <div className="g-ps-fields">
                    <Segments
                      label={t('Measured by')}
                      value={isTimeStage(stage) ? 'time' : 'distance'}
                      options={[{ value: 'time', label: t('Time') }, { value: 'distance', label: t('Distance') }]}
                      onPick={(kind) => update(index, remeasure(stage, kind))}
                    />
                    <ChipRow axis={stageLengthAxis(isTimeStage(stage) ? 'time' : 'distance')} value={stage.length} label={t('Length')} onPick={(length) => update(index, { ...stage, length })} />
                    <ChipRow
                      axis={anchorAxis}
                      value={tokenOfPace(stage.pace)}
                      label={t('Pace')}
                      tone={(token) => (token.startsWith('a') ? anchorTone(token.slice(1)) : 'x')}
                      onPick={(token) => update(index, { ...stage, pace: paceOfToken(token) })}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
        {stages.length < STAGE_LIMIT ? (
          <button type="button" className="g-ps-add" onClick={add} data-testid="stages-add"><Plus size={15} /> {t('Stage')}</button>
        ) : null}

        <div className="g-bb-status">
          <span className="g-bb-code" dir="ltr" data-testid="stages-code" title={t('Code from the structure')}>
            <Lock size={13} aria-hidden="true" />
            {code}
          </span>
        </div>

        <div className="g-lf-actions g-ps-actions">
          {onContinue ? (
            <button type="button" className="g-btn" disabled={busy} onClick={() => onContinue(stages)} data-testid="stages-continue">{t('Continue without saving')}</button>
          ) : null}
          <button type="button" className="g-btn g-btn-accent" disabled={busy} onClick={() => onSave(stages)} data-testid="stages-save">{saveLabel}</button>
        </div>
      </section>
    </div>
  );
}
