import { useEffect } from 'react';
import { FixedLayer } from '../shell/FixedLayer';
import { Loader2 } from 'lucide-react';
import { useBlocker } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { shouldBlockLeave } from './unsavedChangesState';
import { FixedLayer } from '../shell/FixedLayer';
import { t } from '../../i18n/i18n.ts';

type UnsavedChangesBarProps = {
  dirty: boolean;
  saving?: boolean;
  onDiscard: () => void;
  /** Click handler for Save. Leave it out when Save submits a form (pass `formId`). */
  onSave?: () => void;
  /** Id of the form that Save submits, so it runs the same validation as the form's own button. */
  formId?: string;
};

/**
 * Sticky "Unsaved changes · Discard · Save" bar. Shown only while something is dirty. It uses the
 * floating-dock position from glass.css, so on phones it sits just above the nav dock.
 */
export function UnsavedChangesBar({ dirty, saving = false, onDiscard, onSave, formId }: UnsavedChangesBarProps) {
  if (!dirty) return null;

  return (
    <FixedLayer>
    <div
      role="region"
      aria-label={t('Unsaved changes')}
      className="g-glass g-dock-floating flex w-[min(560px,calc(100vw-32px))] min-w-0 items-center gap-2 rounded-full py-1.5 ps-5 pe-1.5"
    >
      <p className="m-0 min-w-0 flex-1 truncate text-sm font-semibold text-g-text" role="status">{t('Unsaved changes')}</p>
      <button type="button" className="g-btn shrink-0" disabled={saving} onClick={onDiscard}>
        {t('Discard')}
      </button>
      <button
        type={formId ? 'submit' : 'button'}
        form={formId}
        className="g-btn g-btn-accent shrink-0"
        disabled={saving}
        onClick={formId ? undefined : onSave}
      >
        {saving ? (
          <>
            <Loader2 className="animate-spin" aria-hidden="true" />
            {t('Saving...')}
          </>
        ) : t('Save')}
      </button>
    </div>
    </FixedLayer>
  );
}

/**
 * Asks before leaving the page while there are unsaved changes: an in-page dialog for in-app
 * navigation (react-router blocker) and the browser's own prompt for closing or reloading the tab.
 * Render the returned element anywhere on the page.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => shouldBlockLeave(dirty, currentLocation, nextLocation));

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need returnValue set to show their prompt.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const open = blocker.state === 'blocked';

  return (
    <Dialog open={open} onOpenChange={(next) => (!next && blocker.state === 'blocked' ? blocker.reset() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Leave without saving?')}</DialogTitle>
          <DialogDescription>
            {t('Your changes on this page are not saved yet. If you leave now, they are lost.')}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button type="button" className="g-btn" onClick={() => blocker.state === 'blocked' && blocker.proceed()}>
            {t('Leave without saving')}
          </button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => blocker.state === 'blocked' && blocker.reset()}>
            {t('Keep editing')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
