import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../../i18n/i18n.ts';

// "How is this calculated?" next to the pace / distance accuracy badges. Rendered inside the badge
// row (a flex-wrap container): the button sits with the badges and the explanation opens as a
// full-width panel under them, so it never overflows a 360 px screen in either direction.
export function AccuracyInfoPopover() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-g-muted transition-colors hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        data-testid="accuracy-info-button"
      >
        <Info aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="g-small">{t('How is this calculated?')}</span>
      </button>
      {open ? (
        <div id={panelId} role="region" aria-label={t('How is this calculated?')} className="g-glass g-card g-pad-sm flex w-full basis-full flex-col gap-3" data-testid="accuracy-info-panel">
          <div className="flex flex-col gap-1">
            <h3 className="g-label m-0">{t('Pace accuracy')}</h3>
            <p className="g-small m-0 leading-6 text-g-text-2">{t('Pace accuracy only looks at steps you ran at a target pace. Each step is graded by how close its average pace was to the target: full marks inside the allowed margin, falling to zero at twice the margin. Longer steps count for more than short ones. Skipped steps and heart-rate steps are not included.')}</p>
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="g-label m-0">{t('Distance accuracy')}</h3>
            <p className="g-small m-0 leading-6 text-g-text-2">{t('Distance accuracy compares the distance you ran in the planned steps with the planned distance of those steps. A jog before or after the workout is ignored. Steps planned by time are measured at their target pace.')}</p>
          </div>
          <button
            type="button"
            className="min-h-11 self-start rounded-full px-3 text-sm font-medium text-g-text-2 hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
            onClick={() => {
              setOpen(false);
              buttonRef.current?.focus();
            }}
          >
            {t('Got it')}
          </button>
        </div>
      ) : null}
    </>
  );
}
