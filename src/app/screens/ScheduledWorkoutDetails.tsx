import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { RefreshCw } from 'lucide-react';
import { Card } from '../components/ui/card';
import type { AssignedWorkout } from '../api/planning-contracts';
import type { UnifiedWorkoutPreviewState } from './scheduledWorkoutTypes';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import { AssignedWorkoutPlanView } from '../components/planning/AssignedWorkoutPresentation';
import { LoadingState } from '../components/LoadingState';
import { getIconSemanticClass } from '../design/iconSemantics';
import { useSession } from '../session-provider';
import { PageBackNavigation } from '../components/PageBackNavigation';

export function ScheduledWorkoutDetails() {
  const { assignedWorkoutId } = useParams();
  const location = useLocation();
  const { athleteEmail: sessionAthleteEmail, authContext } = useSession();
  const routeState = location.state as (Partial<UnifiedWorkoutPreviewState> & { source?: string }) | null;
  const clubId = routeState?.clubId?.trim() || authContext?.club?.clubId?.trim() || '';
  const athleteEmail = routeState?.athleteEmail?.trim() || sessionAthleteEmail;
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const backFallback = isAthlete
    ? { to: '/workouts', label: 'Workouts' }
    : { to: '/planning/athlete-view', label: 'Athlete Workouts' };
  const preview = routeState?.preview ?? null;
  const [workout, setWorkout] = useState<AssignedWorkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!assignedWorkoutId || !athleteEmail || !clubId) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const detail = await getAthletePlannedWorkoutDetail(assignedWorkoutId, {
          clubId,
          athleteEmail,
        });
        if (!cancelled) {
          setWorkout(detail);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [assignedWorkoutId, athleteEmail, clubId]);

  if (!athleteEmail) {
    return (
      <div className="app-screen bg-zinc-950 text-white">
        <div className="app-content px-4 pt-safe pt-4 pb-6">
          <PageBackNavigation
            fallback={backFallback}
            allowedOrigins={[
              { to: '/', label: 'Home' },
              { to: '/calendar', label: 'Calendar' },
              { to: '/planning/athlete-view', label: 'Athlete Workouts' },
            ]}
            className="mb-3"
          />
          <Card className="mx-auto max-w-md border-zinc-800 bg-zinc-900/50 p-6">
            <p className="text-sm text-zinc-300">Missing athlete context.</p>
          </Card>
        </div>
      </div>
    );
  }

  if (loading) {
    return <LoadingState />;
  }

  if (error || !workout) {
    return (
      <div className="app-screen bg-zinc-950 text-white">
        <div className="app-content px-4 pt-safe pt-4 pb-6">
          <PageBackNavigation
            fallback={backFallback}
            allowedOrigins={[
              { to: '/', label: 'Home' },
              { to: '/calendar', label: 'Calendar' },
              { to: '/planning/athlete-view', label: 'Athlete Workouts' },
            ]}
            className="mb-3"
          />
          <Card className="mx-auto max-w-md border-zinc-800 bg-zinc-900/50 p-6">
            <p className="text-zinc-300">{error || 'Scheduled workout not found.'}</p>
          </Card>
        </div>
      </div>
    );
  }

  const mergedWorkout: AssignedWorkout = {
    ...workout,
    estimatedDistanceMeters: workout.estimatedDistanceMeters ?? preview?.distanceMeters ?? null,
    estimatedDurationSeconds: workout.estimatedDurationSeconds ?? preview?.durationSeconds ?? null,
    scheduledDate: workout.scheduledDate || preview?.date || '',
  };

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-4 pb-6">
        <PageBackNavigation
          fallback={backFallback}
          allowedOrigins={[
            { to: '/', label: 'Home' },
            { to: '/calendar', label: 'Calendar' },
            { to: '/planning/athlete-view', label: 'Athlete Workouts' },
          ]}
          className="mb-3"
        />
        <AssignedWorkoutPlanView workout={mergedWorkout} />
      </div>
    </div>
  );
}
