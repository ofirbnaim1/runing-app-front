import { useEffect, useState } from 'react';
import { confirmThresholdPace, getProposalReadiness, type ReadinessAthlete } from '../../../api/proposal-readiness';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { GlassCard, ToneBadge } from '../../glass';
import { levelText, levelTone, readinessLines } from './readiness.ts';

type State = { status: 'loading' } | { status: 'ready'; athlete: ReadinessAthlete | null } | { status: 'error' };

/**
 * "מוכנות להצעה" on the coach's athlete profile: what is missing or stale in the athlete's data and what it does to
 * the week proposal. The one fix that needs no typing sits here: "the pace is still right" dates the threshold pace.
 * Renders nothing when the read fails: the card is advice, never a blocker.
 */
export function ProposalReadinessCard({ athleteId, reloadKey, onChanged }: { athleteId: string; reloadKey?: unknown; onChanged?: () => void }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getProposalReadiness()
      .then((data) => !cancelled && setState({ status: 'ready', athlete: data.athletes.find((item) => item.athleteId === athleteId) ?? null }))
      .catch(() => !cancelled && setState({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [athleteId, reloadKey]);

  if (state.status !== 'ready' || !state.athlete) return null;
  const athlete = state.athlete;
  const lines = readinessLines(athlete);

  const confirm = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await confirmThresholdPace(athleteId);
      setState({ status: 'ready', athlete: next });
      onChanged?.();
    } catch (failure) {
      setError(toApiError(failure).message || t('Could not save'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassCard as="section" padding="md" aria-labelledby="proposal-readiness-title" className="flex min-w-0 flex-col gap-3" data-testid="proposal-readiness-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="g-label m-0" id="proposal-readiness-title">{t('Ready for a proposal')}</h2>
        <ToneBadge tone={levelTone(athlete.level)}>{levelText(athlete)}</ToneBadge>
      </div>
      {lines.length === 0 ? (
        <p className="g-small g-muted m-0">{t('Nothing is missing: the proposal has what it needs')}</p>
      ) : (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-2.5 p-0">
          {lines.map((line) => (
            <li key={line.code} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5" data-gap={line.code}>
              <span className="flex min-w-0 flex-[1_1_14rem] flex-col">
                <span className="text-g-text">{line.text}</span>
                <span className="g-small g-muted">{line.effect}</span>
              </span>
              {line.canConfirmThreshold ? (
                <button type="button" className="g-btn g-btn-sm shrink-0" disabled={saving} onClick={confirm} data-testid="confirm-threshold-pace">
                  {t('The pace is still right')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {error ? <p className="g-small m-0 break-words text-missed" role="alert">{error}</p> : null}
    </GlassCard>
  );
}
