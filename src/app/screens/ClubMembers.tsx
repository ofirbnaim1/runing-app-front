import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { BottomNav } from '../components/BottomNav';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { createCoach } from '../api/coach';
import { toApiError } from '../api/client';
import { fetchClubMembers } from '../api/runcompare';
import type { ClubMemberItemDto, ClubMembersDto } from '../api/contracts';
import { useSession } from '../session-provider';

function initials(fullName: string, email: string) {
  const source = (fullName || email || 'U').trim();
  return source.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';
}

function MemberList({ title, members }: { title: string; members: ClubMemberItemDto[] }) {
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
            <p className="text-[11px] text-zinc-500">{member.role} · {member.status || 'active'}</p>
          </div>
          <div className="text-[11px] text-zinc-500">{member.createdAt ? member.createdAt.slice(0, 10) : '-'}</div>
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

  const canManageCoaches = useMemo(() => {
    const role = (authContext?.role || '').trim().toLowerCase();
    return role === 'owner' || role === 'admin';
  }, [authContext?.role]);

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
      await createCoach({
        email: coachEmail.trim(),
        firstName,
        lastName,
        fullName,
        displayName: fullName || coachEmail.trim(),
      });
      setSuccess('Coach created. Initial password is the coach email.');
      setCoachEmail('');
      setCoachFirstName('');
      setCoachLastName('');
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
        <Card className="border-zinc-800 bg-zinc-900/60 p-3 flex items-center justify-between">
          <Button type="button" variant="outline" className="border-zinc-700" onClick={() => void reload()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
          <Link to="/planning/athletes" className="text-xs text-blue-300">Open Athletes Management</Link>
        </Card>

        {canManageCoaches ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
            <p className="text-sm font-semibold">Add Coach</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input value={coachEmail} onChange={(e) => setCoachEmail(e.target.value)} placeholder="Coach email" className="border-zinc-700 bg-zinc-900" />
              <Input value={coachFirstName} onChange={(e) => setCoachFirstName(e.target.value)} placeholder="First name" className="border-zinc-700 bg-zinc-900" />
              <Input value={coachLastName} onChange={(e) => setCoachLastName(e.target.value)} placeholder="Last name" className="border-zinc-700 bg-zinc-900" />
            </div>
            <Button type="button" disabled={creating || !coachEmail.trim()} onClick={() => void handleAddCoach()}>
              {creating ? 'Creating...' : 'Create coach'}
            </Button>
          </Card>
        ) : null}

        {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{error}</Card> : null}
        {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">{success}</Card> : null}

        <MemberList title="Owner" members={data?.owners || []} />
        <MemberList title="Coaches" members={data?.coaches || []} />
        <MemberList title="Athletes" members={data?.athletes || []} />
      </div>
      <BottomNav />
    </div>
  );
}

