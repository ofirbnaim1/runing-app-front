import { MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { deletePlanningAthlete } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import type { Athlete } from '../../../api/planning-contracts';
import { disconnectGarmin, fetchClubMembers, resetClubMemberPassword } from '../../../api/runcompare';
import { t } from '../../../i18n/i18n.ts';
import { withBackNavigation } from '../../../navigation/backNavigation';
import { useSession } from '../../../session-provider';
import { canResetMemberPassword } from '../../../utils/memberPasswordReset';
import { useMemberPasswordReset } from '../../MemberPasswordReset';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu';
import { HistoryImportDialog } from './HistoryImportDialog';
import type { ImportedRunLike } from '../../../utils/importedRuns';

/** Where the athletes list opens the existing edit form for one athlete (?edit=<athleteId>). */
export function buildEditAthletePath(athleteId: string): string {
  return `/planning/athletes?${new URLSearchParams({ edit: athleteId }).toString()}`;
}

/** Where the athletes list opens the status sheet (break, injury, weekly target unit) for one athlete. */
export function buildAthleteStatusPath(athleteId: string): string {
  return `/planning/athletes?${new URLSearchParams({ status: athleteId }).toString()}`;
}

type Props = {
  athlete: Athlete;
  clubId: string;
  coachEmail: string;
  /** Whether a Garmin is linked: deleting then also removes the stored Garmin history. */
  hasGarmin: boolean;
  /** Called after the athlete was deleted. */
  onDeleted: () => void;
  /** Called after the coach disconnected the athlete's Garmin. */
  onGarminDisconnected?: () => void;
  /** Called after past runs were imported (or an import was undone), so the page can reload its runs. */
  onHistoryImported?: () => void;
  /** The athlete's runs as the page lists them: "last import" shows the days of the runs it added. */
  importedRuns?: ReadonlyArray<ImportedRunLike>;
  /** Opens the past-runs window on arrival (the "No past runs" row of the coach's Today, ?focus=history). */
  openHistoryImport?: boolean;
};

/**
 * The "⋯" menu of the athlete header: the only home of edit, password reset, Garmin disconnect and delete.
 * Edit opens the existing edit form of the athletes list; reset and delete reuse the shared dialogs and handlers.
 * Disconnecting Garmin is the coach's action (the athlete only connects, from You).
 */
export function AthleteActionsMenu({ athlete, clubId, coachEmail, hasGarmin, onDeleted, onGarminDisconnected, onHistoryImported, importedRuns, openHistoryImport = false }: Props) {
  const [historyImportOpen, setHistoryImportOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  // The header renders this menu once for the phone and once for the desktop: only the visible one opens it.
  useEffect(() => {
    if (openHistoryImport && trigger.current?.offsetParent) setHistoryImportOpen(true);
  }, [openHistoryImport]);
  const navigate = useNavigate();
  const location = useLocation();
  // The forms live on the athletes list; closing them returns to this page, on the same tab.
  const openOnList = (path: string) => navigate(path, {
    state: withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: 'Athlete' }),
  });
  const { authContext } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);
  const displayName = athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;

  // The reset endpoint is keyed by user id; the athlete record carries only the email, so the user is found in the club members.
  const passwordReset = useMemberPasswordReset((target) => resetClubMemberPassword(target.userId));
  const canReset = canResetMemberPassword(authContext?.role, 'athlete', false);

  const requestReset = async () => {
    try {
      const members = await fetchClubMembers();
      const email = athlete.email.trim().toLowerCase();
      const member = members.athletes.find((item) => item.email.trim().toLowerCase() === email);
      if (!member) {
        setNotice({ title: t('Could not reset the password'), message: t('This athlete has no sign-in account yet.') });
        return;
      }
      passwordReset.request({ userId: member.userId, name: displayName, email: athlete.email });
    } catch (err) {
      setNotice({ title: t('Could not reset the password'), message: toApiError(err).message });
    }
  };

  const confirmDelete = async () => {
    try {
      setDeleting(true);
      await deletePlanningAthlete(clubId, coachEmail, athlete.athleteId);
      setDeleteOpen(false);
      onDeleted();
    } catch (err) {
      setDeleteOpen(false);
      setNotice({
        title: t('Could not delete athlete'),
        message: toApiError(err).message || t('We could not delete this athlete. Please try again in a moment.'),
      });
    } finally {
      setDeleting(false);
    }
  };

  const confirmDisconnect = async () => {
    try {
      setDisconnecting(true);
      await disconnectGarmin(athlete.email);
      setDisconnectOpen(false);
      onGarminDisconnected?.();
    } catch (err) {
      setDisconnectOpen(false);
      setNotice({ title: t('Could not disconnect Garmin'), message: toApiError(err).message || t('We could not disconnect Garmin. Please try again in a moment.') });
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button ref={trigger} type="button" className="g-icon-btn" aria-label={t('Athlete actions')} title={t('Athlete actions')} data-testid="athlete-actions-trigger">
            <MoreHorizontal aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" dir="rtl" sideOffset={6} className="z-[60] min-w-48" data-testid="athlete-actions-menu">
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => openOnList(buildEditAthletePath(athlete.athleteId))}>
            {t('Edit')}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => openOnList(buildAthleteStatusPath(athlete.athleteId))} data-testid="athlete-status-link">
            {t('Status')}
          </DropdownMenuItem>
          {canReset ? (
            <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => void requestReset()}>
              {t('Reset password')}
            </DropdownMenuItem>
          ) : null}
          {hasGarmin ? (
            <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => setHistoryImportOpen(true)} data-testid="athlete-history-import">
              {t('Import past runs')}
            </DropdownMenuItem>
          ) : null}
          {hasGarmin ? (
            <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => setDisconnectOpen(true)} data-testid="athlete-disconnect-garmin">
              {t('Disconnect Garmin')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 cursor-pointer text-missed focus:text-missed" onSelect={() => setDeleteOpen(true)}>
            {t('Delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {passwordReset.dialogs}

      <HistoryImportDialog
        athleteId={athlete.athleteId}
        open={historyImportOpen}
        onClose={() => setHistoryImportOpen(false)}
        onChanged={onHistoryImported}
        importedRuns={importedRuns}
      />

      <Dialog open={deleteOpen} onOpenChange={(open) => (!open && !deleting ? setDeleteOpen(false) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Delete athlete?')}</DialogTitle>
            <DialogDescription className="text-g-text-2">
              {hasGarmin
                ? t('This will permanently remove this athlete from the current club, disconnect their Garmin and delete their Garmin history.')
                : t('This will permanently remove this athlete from the current club.')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" className="border-g-hair" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              {t('Cancel')}
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? t('Deleting...') : t('Delete athlete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={disconnectOpen} onOpenChange={(open) => (!open && !disconnecting ? setDisconnectOpen(false) : undefined)}>
        <DialogContent className="sm:max-w-md" data-testid="athlete-disconnect-garmin-dialog">
          <DialogHeader>
            <DialogTitle>{t('Disconnect Garmin?')}</DialogTitle>
            <DialogDescription className="text-g-text-2">{t('Disconnecting the Garmin of {name}:', { name: displayName })}</DialogDescription>
          </DialogHeader>
          <ul className="t-body m-0 flex list-disc flex-col gap-1.5 ps-5 text-g-text-2">
            <li>{t("New workouts won't reach the watch.")}</li>
            <li>{t("New runs won't sync to the app.")}</li>
            <li>{t('Runs that already synced stay here.')}</li>
            <li>{t('The athlete can connect again from You.')}</li>
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" className="border-g-hair" onClick={() => setDisconnectOpen(false)} disabled={disconnecting}>
              {t('Cancel')}
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDisconnect()} disabled={disconnecting}>
              {disconnecting ? t('Disconnecting...') : t('Disconnect')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(notice)} onOpenChange={(open) => (!open ? setNotice(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{notice?.title}</DialogTitle>
            <DialogDescription className="text-g-text-2">{notice?.message}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" className="border-g-hair" onClick={() => setNotice(null)}>{t('Close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
