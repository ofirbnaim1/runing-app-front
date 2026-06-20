import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Card } from '../components/ui/card';
import type { AssignedWorkout } from '../api/planning-contracts';
import type { UnifiedWorkoutPreviewState } from './scheduledWorkoutTypes';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import { AssignedWorkoutPlanView } from '../components/planning/AssignedWorkoutPresentation';
import { getIconSemanticClass } from '../design/iconSemantics';
import { useSession } from '../session-provider';

export function ScheduledWorkoutDetails() {
  const { assignedWorkoutId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const preview = (location.state as UnifiedWorkoutPreviewState | null)?.preview ?? null;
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
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <p className="text-sm text-zinc-300">Missing athlete context.</p>
        </Card>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full text-center">
          <RefreshCw className={`w-6 h-6 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
          <p className="text-sm text-zinc-300">Loading scheduled workout...</p>
        </Card>
      </div>
    );
  }

  if (error || !workout) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <p className="text-zinc-300 mb-4">{error || 'Scheduled workout not found.'}</p>
          <button onClick={() => navigate('/workouts')} className="text-sm font-medium text-sky-300 hover:text-white">
            Back to workouts
          </button>
        </Card>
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
        <button
          onClick={() => navigate('/workouts')}
          className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ArrowLeft className={`w-5 h-5 ${getIconSemanticClass('action')}`} />
          Back to workouts
        </button>

        <AssignedWorkoutPlanView workout={mergedWorkout} />
      </div>
    </div>
  );
}
