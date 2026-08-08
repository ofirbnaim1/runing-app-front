import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Mail, Pencil, Plus, RefreshCw, Trash2, Trophy, UserRound, Users } from 'lucide-react';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { LoadingState } from '../components/LoadingState';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { CoachEmailGate } from '../components/coach/CoachEmailGate';
import { AthleteFormDialog } from '../components/coach/AthleteFormDialog';
import { DeleteAthleteDialog } from '../components/coach/DeleteAthleteDialog';
import { useCoachSession } from '../coach-session';
import { createCoachAthlete, deleteCoachAthlete, fetchCoachAthletes, updateCoachAthlete } from '../api/coach';
import type { AthleteProfileDto, AthleteProfileUpsertRequestDto } from '../api/planning-contracts';
import { toApiError } from '../api/client';
import { formatDurationHms } from '../utils/formatters';

type LoadAthletesOptions = {
  surfaceError?: boolean;
  showLoading?: boolean;
  clearDataOnError?: boolean;
};

function formatPacePerKm(seconds: number | null | undefined) {
  if (seconds == null || seconds <= 0) {
    return '-';
  }

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}/km`;
}

function formatPb(seconds: number | null | undefined) {
  if (seconds == null || seconds <= 0) {
    return '-';
  }

  return formatDurationHms(seconds);
}

function getAthleteDisplayName(athlete: AthleteProfileDto) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function getAthleteInitials(athlete: AthleteProfileDto) {
  const source = getAthleteDisplayName(athlete).trim();
  if (!source) {
    return 'A';
  }

  const parts = source.split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A';
}

function buildIdentityMeta(athlete: AthleteProfileDto) {
  return [athlete.phone || null, athlete.address || null, athlete.workplaceName || null].filter(Boolean) as string[];
}

function buildPerformanceMeta(athlete: AthleteProfileDto) {
  return [
    `Base 10K: ${formatPacePerKm(athlete.base10kPaceSeconds)}`,
    `Max HR: ${athlete.maxHr ? `${athlete.maxHr} bpm` : '-'}`,
  ];
}

function buildPersonalBestItems(athlete: AthleteProfileDto) {
  return [
    ['5K', formatPb(athlete.personalBests.fiveKm)],
    ['10K', formatPb(athlete.personalBests.tenKm)],
    ['Half', formatPb(athlete.personalBests.halfMarathon)],
    ['Marathon', formatPb(athlete.personalBests.marathon)],
  ];
}

function normalizeAthlete(athlete: AthleteProfileDto): AthleteProfileDto {
  return {
    ...athlete,
    profileImageUrl: athlete.profileImageUrl ?? '',
  };
}

function upsertAthlete(athletes: AthleteProfileDto[], athlete: AthleteProfileDto) {
  const normalized = normalizeAthlete(athlete);
  const existingIndex = athletes.findIndex((item) => item.athleteId === normalized.athleteId);
  if (existingIndex === -1) {
    return [...athletes, normalized];
  }

  const next = [...athletes];
  next[existingIndex] = normalized;
  return next;
}

export function CoachAthletes() {
  const { coachEmail, setCoachEmail, clearCoachEmail } = useCoachSession();
  const [athletes, setAthletes] = useState<AthleteProfileDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<AthleteProfileDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AthleteProfileDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAthletes = useCallback(async (nextCoachEmail: string, {
    surfaceError = true,
    showLoading = true,
    clearDataOnError = true,
  }: LoadAthletesOptions = {}) => {
    if (!nextCoachEmail.trim()) {
      if (clearDataOnError) {
        setAthletes([]);
      }
      if (surfaceError) {
        setError('');
      }
      if (showLoading) {
        setLoading(false);
      }
      return { ok: false as const, message: '' };
    }

    try {
      if (showLoading) {
        setLoading(true);
      }
      if (surfaceError) {
        setError('');
      }
      const response = await fetchCoachAthletes(nextCoachEmail.trim());
      setAthletes(response.items.map(normalizeAthlete));
      return { ok: true as const };
    } catch (err) {
      const message = toApiError(err).message;
      if (surfaceError) {
        setError(message);
      }
      if (clearDataOnError) {
        setAthletes([]);
      }
      return { ok: false as const, message };
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadAthletes(coachEmail);
  }, [coachEmail, loadAthletes]);

  const handleCoachEmailSave = async (nextCoachEmail: string) => {
    setCoachEmail(nextCoachEmail);
    setSuccess('');
    setError('');
    setAthletes([]);
  };

  const handleCoachEmailClear = () => {
    clearCoachEmail();
    setAthletes([]);
    setSuccess('');
    setError('');
    setFormOpen(false);
    setEditingAthlete(null);
    setDeleteTarget(null);
  };

  const handleCreateClick = () => {
    setEditingAthlete(null);
    setFormOpen(true);
  };

  const handleEditClick = (athlete: AthleteProfileDto) => {
    setEditingAthlete(athlete);
    setFormOpen(true);
  };

  const handleFormSubmit = async (payload: AthleteProfileUpsertRequestDto) => {
    try {
      setError('');
      setSuccess('');
      if (editingAthlete) {
        const updatedAthlete = await updateCoachAthlete(editingAthlete.athleteId, payload);
        setAthletes((current) => upsertAthlete(current, updatedAthlete));
        setSuccess('Athlete updated.');
      } else {
        const createdAthlete = await createCoachAthlete(payload);
        setAthletes((current) => upsertAthlete(current, createdAthlete));
        setSuccess('Athlete created.');
      }

      setFormOpen(false);
      setEditingAthlete(null);
      void loadAthletes(payload.coachEmail, { surfaceError: false, showLoading: false, clearDataOnError: false });
    } catch (err) {
      setSuccess('');
      throw toApiError(err);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || !coachEmail.trim()) {
      return;
    }

    try {
      setDeleting(true);
      setError('');
      setSuccess('');
      await deleteCoachAthlete(coachEmail, deleteTarget.athleteId);
      setAthletes((current) => current.filter((athlete) => athlete.athleteId !== deleteTarget.athleteId));
      setDeleteTarget(null);
      setSuccess('Athlete deleted.');
      void loadAthletes(coachEmail, { surfaceError: false, showLoading: false, clearDataOnError: false });
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  const sortedAthletes = useMemo(() => (
    [...athletes].sort((left, right) => (left.displayName || left.email).localeCompare(right.displayName || right.email))
  ), [athletes]);

  const hasCoachSession = Boolean(coachEmail.trim());

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Users className="h-6 w-6 text-blue-400" />
            <h1 className="text-2xl font-bold">Coach Athletes</h1>
          </div>
          <p className="text-sm text-zinc-400">
            Manage coach-owned athlete profiles locally without Garmin gating.
          </p>
        </div>
      </div>

      <div className="px-4">
        <CoachEmailGate
          currentCoachEmail={coachEmail}
          onSave={handleCoachEmailSave}
          onClear={handleCoachEmailClear}
        />

        {success && (
          <Card className="mb-4 border-emerald-500/30 bg-emerald-500/10 p-3">
            <p className="text-sm text-emerald-300">{success}</p>
          </Card>
        )}

        {error && (
          <Card className="mb-4 border-red-500/30 bg-red-500/10 p-3">
            <p className="text-sm text-red-300">{error}</p>
          </Card>
        )}

        {!hasCoachSession ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <Mail className="mx-auto mb-3 h-5 w-5 text-zinc-500" />
            <h2 className="mb-2 text-lg font-semibold">Coach session required</h2>
            <p className="text-sm text-zinc-400">
              Enter a temporary <span className="font-mono text-zinc-300">coachEmail</span> above to load, create, and delete coach-owned athletes during development.
            </p>
          </Card>
        ) : loading ? (
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/60 p-8" />
        ) : sortedAthletes.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <UserRound className="mx-auto mb-3 h-5 w-5 text-zinc-500" />
            <h2 className="mb-2 text-lg font-semibold">No athletes yet</h2>
            <p className="mb-4 text-sm text-zinc-400">
              Create your first athlete profile for <span className="font-mono text-zinc-300">{coachEmail}</span>.
            </p>
            <Button type="button" onClick={handleCreateClick}>
              <Plus className="mr-1 h-4 w-4" />
              Create athlete
            </Button>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="mb-2 flex items-center justify-between gap-3 text-sm text-zinc-400">
              <span>{sortedAthletes.length} active athletes</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAthletes(coachEmail)}
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <RefreshCw className="h-4 w-4" />
                  Refresh
                </button>
                <Button type="button" size="sm" onClick={handleCreateClick} className="shrink-0">
                  <Plus className="mr-1 h-4 w-4" />
                  New athlete
                </Button>
              </div>
            </div>

            {sortedAthletes.map((athlete) => (
              <Card key={athlete.athleteId} className="border-zinc-800 bg-zinc-900/60 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 gap-3">
                    <Avatar className="size-12 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900">
                      {athlete.profileImageUrl ? (
                        <AvatarImage
                          src={athlete.profileImageUrl}
                          alt={`${getAthleteDisplayName(athlete)} profile`}
                          className="object-cover"
                        />
                      ) : null}
                      <AvatarFallback className="rounded-xl bg-zinc-800 text-sm font-semibold text-zinc-200">
                        {getAthleteInitials(athlete)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-semibold text-white">
                        {getAthleteDisplayName(athlete)}
                      </h2>
                      <p className="truncate text-sm text-zinc-400">{athlete.email}</p>
                      {buildIdentityMeta(athlete).length > 0 && (
                        <p className="mt-1 truncate text-sm text-zinc-500">
                          {buildIdentityMeta(athlete).join(' · ')}
                        </p>
                      )}
                      <p className="mt-1 truncate text-xs text-zinc-500">
                        {buildPerformanceMeta(athlete).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="border-zinc-700 bg-zinc-950/50 text-zinc-200"
                      onClick={() => handleEditClick(athlete)}
                    >
                      <Pencil className="mr-1 h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Delete athlete"
                      aria-label={`Delete athlete ${getAthleteDisplayName(athlete)}`}
                      className="size-8 text-zinc-400 hover:text-red-300"
                      onClick={() => setDeleteTarget(athlete)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-3 border-t border-zinc-800/80 pt-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium text-zinc-300">
                    <Trophy className="h-4 w-4 text-amber-400" />
                    <span>Personal Bests</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {buildPersonalBestItems(athlete).map(([label, value]) => (
                      <div
                        key={label}
                        className="rounded-lg border border-zinc-800/80 bg-zinc-950/50 px-2.5 py-2"
                      >
                        <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
                        <p className="mt-1 text-sm font-semibold text-zinc-200">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <AthleteFormDialog
        athlete={editingAthlete}
        coachEmail={coachEmail}
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) {
            setEditingAthlete(null);
          }
        }}
        onSubmit={handleFormSubmit}
      />

      <DeleteAthleteDialog
        athlete={deleteTarget}
        open={Boolean(deleteTarget)}
        loading={deleting}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={handleDeleteConfirm}
      />

    </div>
  );
}
