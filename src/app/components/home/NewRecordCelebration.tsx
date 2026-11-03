import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { fetchMyMetrics, type NewPersonalRecordDto } from '../../api/athlete-metrics';
import { t } from '../../i18n/i18n.ts';
import { FixedLayer } from '../shell/FixedLayer';
import { confettiPieces, markRecordSeen, recordLine, recordToCelebrate } from './new-record.ts';

const SEEN_KEY = 'rc.newRecord.seen';

function seenRecords(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function markSeen(proposalId: string) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(markRecordSeen(seenRecords(), proposalId)));
  } catch { /* It may show once more next time. */ }
}

/** "New personal record!" with confetti, once per approved record. Only that the profile was updated: no paces. */
export function NewRecordCelebration() {
  const [record, setRecord] = useState<NewPersonalRecordDto | null>(null);
  const pieces = useMemo(() => confettiPieces(), []);

  useEffect(() => {
    let cancelled = false;
    fetchMyMetrics()
      .then((metrics) => { if (!cancelled) setRecord(recordToCelebrate(metrics.newPersonalRecord, seenRecords())); })
      .catch(() => { /* No celebration: Home stays as it is. */ });
    return () => { cancelled = true; };
  }, []);

  if (!record) return null;
  const { time, distance } = recordLine(record);
  const close = () => {
    markSeen(record.proposalId);
    setRecord(null);
  };

  return (
    <FixedLayer>
      <div className="g-record-overlay" data-testid="new-record-celebration">
        <div className="g-record-confetti" aria-hidden="true">
          {pieces.map((piece, index) => (
            <i
              key={index}
              className={piece.round ? 'is-round' : undefined}
              style={{
                insetInlineStart: `${piece.left}%`,
                background: piece.color,
                animationDelay: `${piece.delay}s`,
                animationDuration: `${piece.duration}s`,
                '--drift': `${piece.drift}px`,
                '--spin': `${piece.spin}deg`,
              } as CSSProperties}
            />
          ))}
        </div>
        <div className="g-record-card" role="dialog" aria-modal="true" aria-labelledby="new-record-title">
          <div className="g-record-trophy" aria-hidden="true">🏆</div>
          <h2 id="new-record-title" className="g-record-title">{t('New personal record!')}</h2>
          <p className="g-record-line">
            <span className="g-record-time g-num" dir="ltr">{time}</span>
            <span className="g-record-distance">{distance}</span>
          </p>
          <p className="g-record-note">{t('Your personal record was updated in your profile')}</p>
          <button type="button" className="g-record-ok" onClick={close} autoFocus>{t('Nice!')}</button>
        </div>
      </div>
    </FixedLayer>
  );
}
