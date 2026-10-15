import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { t, tk, tn } from '../i18n/i18n.ts';
import { KeyRound, Plus, RefreshCw, UsersRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { GlassAvatar, GlassCard, GlassEmptyState, GlassLoadingState, ToneBadge } from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { createCoach } from '../api/coach';
import { toApiError } from '../api/client';
import { fetchClubMembers, resetClubMemberPassword } from '../api/runcompare';
import type { ClubMemberItemDto, ClubMembersDto } from '../api/contracts';
import { useMemberPasswordReset } from '../components/MemberPasswordReset';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from '../components/TemporaryPasswordDialog';
import { useSession } from '../session-provider';
import { formatAppDate, formatUserRole } from '../utils/formatters';
import { canResetMemberPassword } from '../utils/memberPasswordReset';
import { getMemberRoleTone } from '../utils/groupsMembers';

export type ClubMembersState = {
  data: ClubMembersDto | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
};

/** Club members (owner / coaches / athletes) for the Groups & Club screen; both tabs share it. */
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

function MemberList({
  title,
  members,
  canReset,
  onReset,
}: {
  /** English key of the section title: rendered with t(). */
  title: string;
  members: ClubMemberItemDto[];
  canReset: (member: ClubMemberItemDto) => boolean;
  onReset: (member: ClubMemberItemDto) => void;
}) {
  const headingId = `club-members-${title.toLowerCase()}`;
  return (
    <GlassCard as="section" aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="g-label m-0" id={headingId}>{t(title)}</h2>
        <span className="g-small g-muted g-num">{members.length}</span>
      </div>
      {members.length === 0 ? <p className="g-small g-muted m-0">{t('No members in this section.')}</p> : null}
      <ul className="m-0 flex list-none flex-col p-0">
        {members.map((member) => (
          <li key={`${member.userId}-${member.email}`} className="flex min-w-0 items-center gap-3 border-t border-g-hair py-2.5 first:border-t-0">
            <GlassAvatar name={member.fullName} email={member.email} imageUrl={member.profileImageUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="g-h3 m-0 truncate">{memberName(member)}</p>
              <p className="g-small g-muted m-0 truncate">
                {member.email}
                {member.createdAt ? ` · ${t('Joined {date}', { date: formatAppDate(member.createdAt) })}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              <MemberStatusBadge status={member.status} />
              <ToneBadge tone={getMemberRoleTone(member.role)}>{formatUserRole(member.role, '-')}</ToneBadge>
              {canReset(member) ? (
                <button
                  type="button"
                  className="g-icon-btn"
                  title={t('Reset password')}
                  aria-label={t('Reset password for {name}', { name: member.fullName || member.email })}
                  onClick={() => onReset(member)}
                >
                  <KeyRound />
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

/** Compact read-only club list for the desktop Groups tab (right column of the mock). */
export function ClubMembersSummaryCard({ state, onManage }: { state: ClubMembersState; onManage: () => void }) {
  const { data, loading, error } = state;
  const members = useMemo(
    () => [...(data?.owners || []), ...(data?.coaches || []), ...(data?.athletes || [])],
    [data],
  );
  const visible = members.slice(0, 8);

  return (
    <GlassCard as="aside" aria-labelledby="club-members-summary" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="g-label m-0" id="club-members-summary">{t('Club members')}</h2>
        {data ? <span className="g-small g-muted g-num">{members.length}</span> : null}
      </div>
      {loading && !data ? (
        <GlassLoadingState variant="inline" />
      ) : error && !data ? (
        <p className="g-small text-missed m-0" role="alert">{error}</p>
      ) : visible.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No club members yet.')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {visible.map((member) => (
            <li key={`${member.userId}-${member.email}`} className="flex min-w-0 items-center gap-3 border-t border-g-hair py-2.5 first:border-t-0">
              <GlassAvatar name={member.fullName} email={member.email} imageUrl={member.profileImageUrl} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm">{memberName(member)}</span>
              <ToneBadge tone={getMemberRoleTone(member.role)}>{formatUserRole(member.role, '-')}</ToneBadge>
            </li>
          ))}
        </ul>
      )}
      {members.length > visible.length ? (
        <p className="g-small g-muted m-0">{t('+{count} more', { count: members.length - visible.length })}</p>
      ) : null}
      <button type="button" className="g-btn g-btn-sm self-start" onClick={onManage}>
        {t('Manage club members')}
      </button>
    </GlassCard>
  );
}

/** Club members tab: hierarchy, add coach (owner / admin only) and member password resets. */
export function ClubMembersPanel({ state }: { state: ClubMembersState }) {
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
    <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => setFormOpen(true)}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      {t('Add coach')}
    </button>
  ) : null;

  const shownError = error || loadError;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {addCoachButton ? <ShellTopbarActions>{addCoachButton}</ShellTopbarActions> : null}

      <GlassCard padding="sm" className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="g-small g-sub m-0">{tn(countClubMembers(data), '{count} member', '{count} members')}</p>
          <Link to="/planning/athletes" className="g-link g-small">
            {t('See all athletes')}
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="g-btn g-btn-sm" onClick={() => void reload()} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {loading ? t('Refreshing...') : t('Refresh')}
          </button>
          {addCoachButton ? <span className="lg:hidden">{addCoachButton}</span> : null}
        </div>
      </GlassCard>

      {shownError ? <p className="g-tile m-0 px-4 py-3 text-sm text-missed" role="alert">{shownError}</p> : null}
      {success ? <p className="g-tile m-0 px-4 py-3 text-sm text-actual" role="status">{success}</p> : null}

      {loading && !data ? (
        <GlassLoadingState />
      ) : !data && shownError ? (
        <GlassEmptyState icon={<UsersRound />} title={t('Club members could not be loaded')} description={t('Try Refresh.')} />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <MemberList title={tk('Owner')} members={data?.owners || []} canReset={canReset} onReset={requestReset} />
            <MemberList title={tk('Coaches')} members={data?.coaches || []} canReset={canReset} onReset={requestReset} />
          </div>
          <MemberList title={tk('Athletes')} members={data?.athletes || []} canReset={canReset} onReset={requestReset} />
        </div>
      )}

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
              {t('Create a new coach for this club with the existing single-club membership flow.')}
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
