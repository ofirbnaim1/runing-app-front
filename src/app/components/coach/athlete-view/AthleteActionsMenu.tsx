import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { deletePlanningAthlete } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import type { Athlete } from '../../../api/planning-contracts';
import { fetchClubMembers, resetClubMemberPassword } from '../../../api/runcompare';
import { t } from '../../../i18n/i18n.ts';
import { useSession } from '../../../session-provider';
import { canResetMemberPassword } from '../../../utils/memberPasswordReset';
import { useMemberPasswordReset } from '../../MemberPasswordReset';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu';

/** Where the athletes list opens the existing edit form for one athlete (?edit=<athleteId>). */
export function buildEditAthletePath(athleteId: string): string {
  return `/planning/athletes?${new URLSearchParams({ edit: athleteId }).toString()}`;
}

type Props = {
  athlete: Athlete;
  clubId: string;
  coachEmail: string;
  /** Whether a Garmin is linked: deleting then also removes the stored Garmin history. */
  hasGarmin: boolean;
  /** Called after the athlete was deleted. */
  onDeleted: () => void;
};

/**
 * The "⋯" menu of the athlete header: the only home of edit, password reset and delete.
 * Edit opens the existing edit form of the athletes list; reset and delete reuse the shared dialogs and handlers.
 */
export function AthleteActionsMenu({ athlete, clubId, coachEmail, hasGarmin, onDeleted }: Props) {
  const navigate = useNavigate();
  const { authContext } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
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

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button type="button" className="g-icon-btn" aria-label={t('Athlete actions')} title={t('Athlete actions')} data-testid="athlete-actions-trigger">
            <MoreHorizontal aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" dir="rtl" sideOffset={6} className="z-[60] min-w-48" data-testid="athlete-actions-menu">
          <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => navigate(buildEditAthletePath(athlete.athleteId))}>
            {t('Edit')}
          </DropdownMenuItem>
          {canReset ? (
            <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => void requestReset()}>
              {t('Reset password')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 cursor-pointer text-missed focus:text-missed" onSelect={() => setDeleteOpen(true)}>
            {t('Delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {passwordReset.dialogs}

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
