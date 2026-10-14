import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { KeyRound, Plus, RefreshCw } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { createCoach } from '../api/coach';
import { toApiError } from '../api/client';
import { fetchClubMembers, resetClubMemberPassword } from '../api/runcompare';
import type { ClubMemberItemDto, ClubMembersDto } from '../api/contracts';
import { useMemberPasswordReset } from '../components/MemberPasswordReset';
import { TemporaryPasswordDialog, type TemporaryPasswordResult } from '../components/TemporaryPasswordDialog';
import { useSession } from '../session-provider';
import { formatAppDate, formatUserRole } from '../utils/formatters';
import { canResetMemberPassword } from '../utils/memberPasswordReset';

function initials(fullName: string, email: string) {
  const source = (fullName || email || 'U').trim();
  return source.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';
}

function MemberList({
  title,
  members,
  canReset,
  onReset,
}: {
  title: string;
  members: ClubMemberItemDto[];
  canReset: (member: ClubMemberItemDto) => boolean;
  onReset: (member: ClubMemberItemDto) => void;
}) {
  return (
    <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
      <p className="text-sm font-semibold">{title} ({members.length})</p>
      {members.length === 0 ? <p className="text-xs text-zinc-500">No members in this section.</p> : null}
      {members.map((member) => (
        <div key={`${member.userId}-${member.email}`} className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-2">
          <Avatar className="size-10">
            {member.profileImageUrl ? <AvatarImage src={member.profileImageUrl} alt={member.fullName || member.email} /> : null}
            <AvatarFallback>{initials(member.fullName, member.email)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{member.fullName || member.email}</p>
            <p className="truncate text-xs text-zinc-400">{member.email}</p>
            <p className="text-[11px] text-zinc-500">
              {formatUserRole(member.role, '-')}
              {' · '}
              {member.status || 'active'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <div className="text-[11px] text-zinc-500">{member.createdAt ? formatAppDate(member.createdAt) : '-'}</div>
            {canReset(member) ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Reset password"
                aria-label={`Reset password for ${member.fullName || member.email}`}
                onClick={() => onReset(member)}
              >
                <KeyRound className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </div>
      ))}
    </Card>
  );
}

export function ClubMembers() {
  const { authContext } = useSession();
  const [data, setData] = useState<ClubMembersDto | null>(null);
  const [loading, setLoading] = useState(true);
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

  const reload = async () => {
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
  };

  useEffect(() => {
    void reload();
  }, []);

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
        setSuccess(`Coach created: ${fullName || response.email}.`);
      } else {
        setSuccess('Coach created. This email already has a password. If the coach cannot sign in, reset their password from this list.');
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

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      <div className="px-4 pt-safe pt-8 pb-4">
        <h1 className="text-2xl font-bold">Club Members</h1>
        <p className="mt-2 text-sm text-zinc-400">View your single-club hierarchy: owner, coaches, and athletes.</p>
        <p className="mt-1 text-xs text-zinc-500">Club: {data?.clubName || authContext?.club?.clubName || '-'}</p>
      </div>

      <div className="px-4 space-y-3">
        <Card className="border-zinc-800 bg-zinc-900/60 p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs text-zinc-400">
                {(data?.owners.length || 0) + (data?.coaches.length || 0) + (data?.athletes.length || 0)} members
              </p>
              <Link to="/planning/athletes" className="mt-1 inline-flex text-xs text-blue-300">
                Open Athletes Management
              </Link>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void reload()} disabled={loading}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                {loading ? 'Refreshing...' : 'Refresh'}
              </Button>
              {canManageCoaches ? (
                <Button type="button" size="sm" onClick={() => setFormOpen(true)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add coach
                </Button>
              ) : null}
            </div>
          </div>
        </Card>

        {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{error}</Card> : null}
        {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">{success}</Card> : null}

        <MemberList title="Owner" members={data?.owners || []} canReset={canReset} onReset={requestReset} />
        <MemberList title="Coaches" members={data?.coaches || []} canReset={canReset} onReset={requestReset} />
        <MemberList title="Athletes" members={data?.athletes || []} canReset={canReset} onReset={requestReset} />
      </div>

      {passwordReset.dialogs}
      <TemporaryPasswordDialog result={createdCoach} title="Coach created" onClose={() => setCreatedCoach(null)} />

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
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add coach</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Create a new coach for this club with the existing single-club membership flow.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-3">
            <Input value={coachEmail} onChange={(e) => setCoachEmail(e.target.value)} placeholder="Coach email" className="border-zinc-700 bg-zinc-900" />
            <Input value={coachFirstName} onChange={(e) => setCoachFirstName(e.target.value)} placeholder="First name" className="border-zinc-700 bg-zinc-900" />
            <Input value={coachLastName} onChange={(e) => setCoachLastName(e.target.value)} placeholder="Last name" className="border-zinc-700 bg-zinc-900" />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setFormOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button type="button" disabled={creating || !coachEmail.trim()} onClick={() => void handleAddCoach()}>
              {creating ? 'Creating...' : 'Create coach'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
