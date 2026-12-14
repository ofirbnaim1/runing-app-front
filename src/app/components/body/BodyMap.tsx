// S10-03: front/back body drawing for the "something hurts" feedback. One SVG component for both the
// athlete (tap to mark) and the coach (read-only, marked regions highlighted). Left/right are the
// athlete's own side; the caption above each figure says so, and the name always comes from the code.
import { useId, useState, type KeyboardEvent } from 'react';
import type { AthletePainPointDto } from '../../api/contracts';
import { t } from '../../i18n/i18n.ts';
import {
  BODY_GEOMETRY,
  BODY_VIEWBOX,
  isPainLevel,
  regionLabel,
  viewOfRegion,
  type BodyView,
  type RegionShape,
} from '../../utils/bodyMap.ts';
import { SegmentedControl } from '../glass/SegmentedControl';
import { cn } from '../ui/utils';

export type BodyMapProps = {
  points: readonly AthletePainPointDto[];
  /** Tap/keyboard handler. Without it the map is read-only. */
  onToggle?: (region: string) => void;
  /** Read-only maps can be drawn smaller (coach cards). */
  size?: 'md' | 'sm';
  disabled?: boolean;
  className?: string;
};

function Shape({ shape }: { shape: RegionShape }) {
  return shape.kind === 'ellipse'
    ? <ellipse className="g-body-shape" cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} />
    : <rect className="g-body-shape" x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} />;
}

function HitShape({ shape }: { shape: RegionShape }) {
  return shape.kind === 'ellipse'
    ? <ellipse className="g-body-hit" cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} />
    : <rect className="g-body-hit" x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} />;
}

function viewName(view: BodyView) {
  return view === 'front' ? t('Front view') : t('Back view');
}

function BodyFigure({
  view, points, onToggle, disabled, size,
}: { view: BodyView; points: readonly AthletePainPointDto[]; onToggle?: (region: string) => void; disabled: boolean; size: 'md' | 'sm' }) {
  const interactive = Boolean(onToggle) && !disabled;
  const byRegion = new Map(points.map((point) => [point.region, point]));
  // The athlete's right is on the left of the screen in the front view and on the right in the back view.
  const leftCaption = view === 'front' ? t('Right') : t('Left');
  const rightCaption = view === 'front' ? t('Left') : t('Right');

  const onKeyDown = (event: KeyboardEvent<SVGGElement>, region: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onToggle?.(region);
    }
  };

  return (
    <figure className={cn('m-0 flex min-w-0 flex-col items-center gap-1', size === 'sm' ? 'w-[132px]' : 'w-[168px] sm:w-[176px]')} data-body-view={view}>
      {/* dir=ltr so "left" really is the left of the screen; the Hebrew words still read right to left. */}
      <div dir="ltr" className="flex w-full justify-between gap-1 t-caption font-medium leading-tight text-g-muted">
        <span>{leftCaption}</span>
        <span>{rightCaption}</span>
      </div>
      <svg
        viewBox={`0 0 ${BODY_VIEWBOX.width} ${BODY_VIEWBOX.height - 20}`}
        className="g-body-svg"
        role={interactive ? 'group' : 'img'}
        aria-label={viewName(view)}
        data-testid={`body-map-${view}`}
      >
        {BODY_GEOMETRY[view].map(({ code, shape }) => {
          const point = byRegion.get(code);
          const on = Boolean(point);
          const level = point && isPainLevel(point.level) ? point.level : null;
          const className = cn('g-body-region', on && 'is-on', level && `level-${level}`, !interactive && 'is-readonly');
          const label = regionLabel(code);
          if (!interactive) {
            return (
              <g key={code} className={className} data-region={code} aria-hidden="true">
                <Shape shape={shape} />
              </g>
            );
          }
          return (
            <g
              key={code}
              className={className}
              data-region={code}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={label}
              onClick={() => onToggle?.(code)}
              onKeyDown={(event) => onKeyDown(event, code)}
            >
              <title>{label}</title>
              <HitShape shape={shape} />
              <Shape shape={shape} />
            </g>
          );
        })}
      </svg>
      <figcaption className="t-small font-semibold text-g-text-2">{viewName(view)}</figcaption>
    </figure>
  );
}

export function BodyMap({ points, onToggle, size = 'md', disabled = false, className }: BodyMapProps) {
  const interactive = Boolean(onToggle);
  const groupId = useId();
  const [view, setView] = useState<BodyView>(() => (points[0] ? viewOfRegion(points[0].region) : 'front'));
  const split = interactive; // phones show one figure at a time; read-only maps always show both
  const summary = points.length
    ? t('Marked areas: {areas}', { areas: points.map((point) => regionLabel(point.region)).join(', ') })
    : t('No area marked');

  return (
    <div className={cn('flex min-w-0 flex-col items-center gap-2', className)} data-testid="body-map" role="group" aria-labelledby={`${groupId}-summary`}>
      <span id={`${groupId}-summary`} className="sr-only">{summary}</span>
      {split ? (
        <SegmentedControl<BodyView>
          className="sm:hidden"
          ariaLabel={t('Body view')}
          value={view}
          onChange={setView}
          options={[
            { value: 'front', label: t('Front view') },
            { value: 'back', label: t('Back view') },
          ]}
        />
      ) : null}
      {/* 2×176 + 16 fits the 400px body of the desktop "How did it feel?" dialog, so front and back stand side by
          side; at 190 + 24 they wrapped into a 900px column and the map ran below the fold (2026-12-13). */}
      <div className="flex w-full min-w-0 flex-wrap items-start justify-center gap-x-4 gap-y-3">
        {(['front', 'back'] as const).map((figureView) => (
          <div key={figureView} className={cn(split && view !== figureView && 'hidden sm:block')}>
            <BodyFigure view={figureView} points={points} onToggle={onToggle} disabled={disabled} size={size} />
          </div>
        ))}
      </div>
    </div>
  );
}
