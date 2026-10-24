import type { ReactNode } from 'react';
import * as HoverCard from '@radix-ui/react-hover-card';
import type { WorkoutTemplate } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { BottomSheet } from '../ui/bottom-sheet';
import { CoachTipsPreview } from './CoachTips';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { liveWorkoutCode } from './workout-code';
import { StepsStructureBar, formatWorkoutMeta } from './WorkoutStructureBar';

// The library workout preview shared by every place that lists templates: a hover card on desktop (the
// Library cards, the board's Library drawer) and the same content in a bottom sheet on touch screens.

export const TEMPLATE_PREVIEW_OPEN_DELAY = 350;
export const TEMPLATE_PREVIEW_CLOSE_DELAY = 80;

/** Name, code chip, structure bar, totals, notes and the coach-only tips of a library workout. */
export function TemplatePreviewContent({ template, barHeight = 24 }: { template: WorkoutTemplate; barHeight?: number }) {
  const notes = (template.description || template.notes || '').trim();
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="template-preview">
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="max-w-full break-words font-semibold text-g-text">{template.name}</span>
        <WorkoutCodeChip code={liveWorkoutCode(template)} />
      </span>
      {template.steps.length > 0 ? <StepsStructureBar steps={template.steps} height={barHeight} /> : <p className="g-small g-muted m-0">{t('No steps yet')}</p>}
      <span className="g-num text-sm text-g-text-2">{formatWorkoutMeta(template.steps)}</span>
      {notes ? <p className="g-small g-muted m-0 line-clamp-3 break-words">{notes}</p> : null}
      <CoachTipsPreview tips={template.coachTips} />
    </div>
  );
}

type TemplateHoverPreviewProps = {
  template: WorkoutTemplate;
  /** The element that triggers the preview; it must be a single DOM element. */
  children: ReactNode;
  /** False on touch screens and while dragging: the card never opens. */
  enabled?: boolean;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  /** Shown under the preview, e.g. the workout computed for the athletes in focus; the card widens for it. */
  extra?: ReactNode;
  'data-testid'?: string;
};

/** Hover (or keyboard focus) on the trigger shows the preview, with the same delays as the coach board. */
export function TemplateHoverPreview({ template, children, enabled = true, side = 'bottom', align = 'center', extra, 'data-testid': testId }: TemplateHoverPreviewProps) {
  return (
    <HoverCard.Root openDelay={TEMPLATE_PREVIEW_OPEN_DELAY} closeDelay={TEMPLATE_PREVIEW_CLOSE_DELAY} {...(enabled ? {} : { open: false })}>
      <HoverCard.Trigger asChild>{children}</HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side={side}
          align={align}
          sideOffset={10}
          collisionPadding={12}
          dir="rtl"
          className={`g-solid z-[65] ${extra ? 'w-[26rem]' : 'w-72'} max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg`}
          data-testid={testId ?? 'template-hover-preview'}
        >
          <TemplatePreviewContent template={template} />
          {extra ? <div className="mt-3 border-t border-g-hair-soft pt-3">{extra}</div> : null}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

type TemplatePreviewSheetProps = {
  template: WorkoutTemplate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Footer actions, e.g. open the details or schedule. */
  footer?: ReactNode;
};

/** The touch version of the preview: the same content in the app's bottom sheet. */
export function TemplatePreviewSheet({ template, open, onOpenChange, footer }: TemplatePreviewSheetProps) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t('Workout details')} size="md" footer={footer} data-testid="template-preview-sheet">
      <TemplatePreviewContent template={template} barHeight={32} />
    </BottomSheet>
  );
}
