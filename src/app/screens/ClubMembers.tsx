import { useCallback, useEffect, useMemo, useState } from 'react';
import { t } from '../i18n/i18n.ts';
import { KeyRound, Plus, UsersRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { GlassAvatar, GlassEmptyState, GlassLoadingState, ToneBadge } from '../components/glass';
import { createCoach } from '../api/coach';
import { toApiError } from '../api/client';
import { fetchClubMembers, resetClubMemberPassword } from '../api/runcompare';
import type { ClubMemberItemDto, ClubMembersDto } from '../api/contracts';
import { useMemberPasswordReset } from '../components/MemberPasswordReset';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from '../components/TemporaryPasswordDialog';
import { useSession } from '../session-provider';
import { formatUserRole } from '../utils/formatters';
import { canResetMemberPassword } from '../utils/memberPasswordReset';

export type ClubMembersState = {
  data: ClubMembersDto | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
};

/** Club members (owner / coaches / athletes) for the club card on "You". */
export function useClubMembers(): ClubMembersState {
  const [data, setData] = useState<ClubMembersDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const next = await fetchClubMembers();
      setData(next);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}

export function countClubMembers(data: ClubMembersDto | null) {
  return (data?.owners.length || 0) + (data?.coaches.length || 0) + (data?.athletes.length || 0);
}

function memberName(member: ClubMemberItemDto) {
  return member.fullName || member.email;
}

function MemberStatusBadge({ status }: { status: string }) {
  const normalized = (status || '').trim().toLowerCase();
  if (!normalized || normalized === 'active') {
    return null;
  }
  return <ToneBadge tone={normalized === 'invited' || normalized === 'pending' ? 'partial' : 'neutral'}>{normalized === 'invited' ? t('Invited') : normalized === 'pending' ? t('Pending') : status}</ToneBadge>;
}

function StaffRow({ member, canReset, onReset }: { member: ClubMemberItemDto; canReset: boolean; onReset: () => void }) {
  return (
    <li className="flex min-w-0 items-center gap-3 border-t border-g-hair py-2.5 first:border-t-0" data-testid="club-staff-row">
      <GlassAvatar name={member.fullName} email={member.email} imageUrl={member.profileImageUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="m-0 break-words text-[15px] font-semibold text-g-text">{memberName(member)}</p>
        <p className="g-small g-muted m-0 break-words">
          {formatUserRole(member.role, '-')}
          {member.fullName ? <> · <bdi dir="ltr">{member.email}</bdi></> : null}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <MemberStatusBadge status={member.status} />
        {canReset ? (
          <button
            type="button"
            className="g-icon-btn"
            title={t('Reset password')}
            aria-label={t('Reset password for {name}', { name: member.fullName || member.email })}
            onClick={onReset}
          >
            <KeyRound />
          </button>
        ) : null}
      </div>
    </li>
  );
}

/** The owner first, then the coaches: who can open the club's coaching workspace. */
export function clubStaff(data: ClubMembersDto | null): ClubMemberItemDto[] {
  return [...(data?.owners || []), ...(data?.coaches || [])];
}

/**
 * "You" > the club > staff: the owner and the coaches (full names, never cut), adding a coach (owner / admin only)
 * and their password resets. Athletes have their own screen (/planning/athletes).
 */
export function ClubStaffPanel({ state }: { state: ClubMembersState }) {
  const { authContext } = useSession();
  const { data, loading, error: loadError, reload } = state;
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [coachEmail, setCoachEmail] = useState('');
  const [coachFirstName, setCoachFirstName] = useState('');
  const [coachLastName, setCoachLastName] = useState('');
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [createdCoach, setCreatedCoach] = useState<TemporaryPasswordResult | null>(null);
  const passwordReset = useMemberPasswordReset((target) => resetClubMemberPassword(target.userId));

  const canManageCoaches = useMemo(() => {
    const role = (authContext?.role || '').trim().toLowerCase();
    return role === 'owner' || role === 'admin';
  }, [authContext?.role]);

  const canReset = (member: ClubMemberItemDto) =>
    canResetMemberPassword(authContext?.role, member.role, member.userId === authContext?.user?.userId);
  const requestReset = (member: ClubMemberItemDto) =>
    passwordReset.request({ userId: member.userId, name: member.fullName || member.email, email: member.email });

  const handleAddCoach = async () => {
    try {
      setCreating(true);
      setError('');
      setSuccess('');
      const firstName = coachFirstName.trim();
      const lastName = coachLastName.trim();
      const fullName = `${firstName} ${lastName}`.trim();
      const response = await createCoach({
        email: coachEmail.trim(),
        firstName,
        lastName,
        fullName,
        displayName: fullName || coachEmail.trim(),
      });
      if (response.temporaryPassword) {
        setCreatedCoach({ name: fullName || response.email, email: response.email, temporaryPassword: response.temporaryPassword });
        setSuccess(t('Coach created: {name}.', { name: fullName || response.email }));
      } else {
        setSuccess(t('Coach created. This email already has a password. If the coach cannot sign in, reset their password from this list.'));
      }
      setCoachEmail('');
      setCoachFirstName('');
      setCoachLastName('');
      setFormOpen(false);
      await reload();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setCreating(false);
    }
  };

  const addCoachButton = canManageCoaches ? (
    <button type="button" className="g-btn g-btn-sm self-start" onClick={() => setFormOpen(true)} data-testid="club-add-coach">
      <Plus className="h-4 w-4" aria-hidden="true" />
      {t('Add coach')}
    </button>
  ) : null;

  const shownError = error || loadError;
  const staff = clubStaff(data);

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="club-staff">
      {shownError ? <p className="g-tile m-0 px-4 py-3 text-sm text-missed" role="alert">{shownError}</p> : null}
      {success ? <p className="g-tile m-0 px-4 py-3 text-sm text-actual" role="status">{success}</p> : null}

      {loading && !data ? (
        <GlassLoadingState />
      ) : !data && shownError ? (
        <GlassEmptyState icon={<UsersRound />} title={t('Club members could not be loaded')} description={t('Try again in a moment.')} />
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {staff.map((member) => (
            <StaffRow key={`${member.userId}-${member.email}`} member={member} canReset={canReset(member)} onReset={() => requestReset(member)} />
          ))}
        </ul>
      )}
      {addCoachButton}

      {passwordReset.dialogs}
      <TemporaryPasswordDialog result={createdCoach} title={t('Coach created')} onClose={() => setCreatedCoach(null)} />

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open && !creating) {
            setCoachEmail('');
            setCoachFirstName('');
            setCoachLastName('');
          }
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('Add coach')}</DialogTitle>
            <DialogDescription>
              {t('The coach gets a temporary password and can sign in right away.')}
            </DialogDescription>
          </DialogHeader>

          <form
            id="club-add-coach-form"
            className="grid grid-cols-1 gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!creating && coachEmail.trim()) {
                void handleAddCoach();
              }
            }}
          >
            <div className="g-field">
              <label htmlFor="club-coach-email">{t('Coach email')}</label>
              <input id="club-coach-email" type="email" autoComplete="off" value={coachEmail} onChange={(e) => setCoachEmail(e.target.value)} placeholder="coach@example.com" dir="ltr" required />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="g-field">
                <label htmlFor="club-coach-first-name">{t('First name')}</label>
                <input id="club-coach-first-name" type="text" value={coachFirstName} onChange={(e) => setCoachFirstName(e.target.value)} />
              </div>
              <div className="g-field">
                <label htmlFor="club-coach-last-name">{t('Last name')}</label>
                <input id="club-coach-last-name" type="text" value={coachLastName} onChange={(e) => setCoachLastName(e.target.value)} />
              </div>
            </div>
            {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}
          </form>

          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setFormOpen(false)} disabled={creating}>
              {t('Cancel')}
            </button>
            <button type="submit" form="club-add-coach-form" className="g-btn g-btn-accent" disabled={creating || !coachEmail.trim()}>
              {creating ? t('Creating...') : t('Create coach')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
