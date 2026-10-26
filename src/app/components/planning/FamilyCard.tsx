import { memo, useRef } from 'react';
import { t, tn } from '../../i18n/i18n.ts';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { StepsStructureBar } from './WorkoutStructureBar';
import { anchorBadge, anchorTone, familyFacts, familySteps, miniDots, usageLine } from './family-browser-model';
import { versions, type FamilyCellState, type LibraryFamily } from './library-families';
import { tokenText } from './workout-catalog';

// One family in the grid: a stack of cards when it holds versions, its title with the anchor badge, the structure
// bar, the reps · rests · km facts, a dot mini-matrix of what is filled and the last time it was scheduled.

type Props = {
  family: LibraryFamily<WorkoutTemplate>;
  cells: FamilyCellState[][];
  selected: boolean;
  onOpen: () => void;
  /** Right click or a long press: the card's menu (fartlek shapes). */
  onMenu?: (x: number, y: number) => void;
};

const LONG_PRESS_MS = 550;

export const FamilyCard = memo(function FamilyCard({ family, cells, selected, onOpen, onMenu }: Props) {
  const press = useRef<{ timer: number; fired: boolean } | null>(null);
  const endPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };
  const count = versions(family);
  const tone = anchorTone(family.anchor);
  const badge = anchorBadge(family.anchor);
  const restAxis = family.form?.cols ?? undefined;
  const facts = familyFacts(family, (token) => tokenText(token, restAxis));
  const dots = miniDots(cells);
  const use = usageLine(family.lastUse);

  return (
    <button
      type="button"
      className={cn('g-lf-card', count > 1 && 'is-stack', family.catalogOnly && 'is-ghost', selected && 'is-on')}
      data-anchor={tone}
      aria-pressed={selected}
      onClick={() => {
        if (press.current?.fired) {
          press.current = null;
          return;
        }
        onOpen();
      }}
      onContextMenu={onMenu ? (event) => {
        event.preventDefault();
        onMenu(event.clientX, event.clientY);
      } : undefined}
      onPointerDown={onMenu ? (event) => {
        if (event.pointerType !== 'touch') return;
        const { clientX, clientY } = event;
        endPress();
        press.current = { fired: false, timer: window.setTimeout(() => {
          if (press.current) press.current.fired = true;
          onMenu(clientX, clientY);
        }, LONG_PRESS_MS) };
      } : undefined}
      onPointerUp={onMenu ? endPress : undefined}
      onPointerLeave={onMenu ? endPress : undefined}
      onPointerCancel={onMenu ? endPress : undefined}
      data-testid="family-card"
    >
      <span className="g-lf-card-head">
        <span className="g-lf-card-title">{family.title}</span>
        {badge ? <span className="g-lf-anchor" data-anchor={tone}>{badge}</span> : null}
      </span>
      <span className="g-lf-card-count">
        {family.catalogOnly ? t('From the catalog') : tn(count, '{count} version', '{count} versions')}
      </span>
      <StepsStructureBar steps={familySteps(family)} height={20} className="g-lf-card-bar" still />
      <span className="g-lf-card-body">
        <span className="g-lf-card-facts g-num">
          {facts.map((fact, index) => <span key={index}>{fact}</span>)}
        </span>
        {dots.length ? (
          <span className="g-lf-dots" aria-hidden style={{ gridTemplateColumns: `repeat(${dots[0].length}, 6px)` }}>
            {dots.flat().map((state, index) => <i key={index} className={`is-${state}`} />)}
          </span>
        ) : null}
      </span>
      <span className={cn('g-lf-use', use.used && 'is-used')}><i aria-hidden />{use.text}</span>
    </button>
  );
});
