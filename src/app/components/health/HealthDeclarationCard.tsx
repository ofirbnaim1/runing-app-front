// S10-02: coach view of one athlete's declaration: status, dates, and the signed document for coaches
// who are allowed to see it (403 = status only).
import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  fetchAthleteHealthDeclaration,
  fetchAthleteHealthDeclarationDocument,
  fetchHealthDeclarationStatuses,
  type CoachHealthDeclarationDetailDto,
  type HealthDeclarationStatus,
} from '../../api/health-declaration';
import { toApiError } from '../../api/client';
import { Link } from 'react-router';
import { t } from '../../i18n/i18n.ts';
import { saveBlob } from '../../utils/download';
import { formatAppDate } from '../../utils/formatters';
import { coachHealthDeclarationLink } from '../../utils/healthDeclaration.ts';
import { GlassCard } from '../glass/GlassCard';
import { HealthDeclarationChip } from './HealthDeclarationChip';

type CardState =
  | { kind: 'loading' }
  | { kind: 'ready'; status: HealthDeclarationStatus; detail: CoachHealthDeclarationDetailDto | null; canDownload: boolean }
  | { kind: 'error'; message: string };

function statusOfError(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

export function HealthDeclarationCard({ athleteId, bare = false }: { athleteId: string; bare?: boolean }) {
  const [state, setState] = useState<CardState>({ kind: 'loading' });
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const detail = await fetchAthleteHealthDeclaration(athleteId);
      setState({ kind: 'ready', status: detail ? detail.status : 'missing', detail, canDownload: Boolean(detail) });
    } catch (error) {
      if (statusOfError(error) === 403) {
        // Not this coach's athlete: the status is still visible, the content and the document are not.
        try {
          const rows = await fetchHealthDeclarationStatuses();
          const row = rows.find((item) => item.athleteId === athleteId);
          setState({
            kind: 'ready',
            status: row?.status ?? 'missing',
            detail: row ? { declarationId: '', textVersion: '', signedAtUtc: row.signedAtUtc ?? '', validUntil: row.validUntil ?? '', status: row.status } : null,
            canDownload: false,
          });
          return;
        } catch (inner) {
          setState({ kind: 'error', message: toApiError(inner).message });
          return;
        }
      }
      setState({ kind: 'error', message: toApiError(error).message });
    }
  }, [athleteId]);

  useEffect(() => {
    void load();
  }, [load]);

  const download = async () => {
    try {
      setDownloading(true);
      setDownloadError('');
      // PDF, or the printable HTML snapshot: the Content-Type decides the extension.
      const blob = await fetchAthleteHealthDeclarationDocument(athleteId);
      saveBlob(blob, `health-declaration-${athleteId}.${blob.type.includes('pdf') ? 'pdf' : 'html'}`);
    } catch (error) {
      setDownloadError(toApiError(error).message);
    } finally {
      setDownloading(false);
    }
  };

  const Shell = bare ? 'div' : GlassCard;
  return (
    <Shell {...(bare ? {} : { as: 'section', 'aria-labelledby': 'hd-card-heading' })} className="flex min-w-0 flex-col gap-3" data-testid="health-declaration-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 id="hd-card-heading" className={bare ? 'g-label m-0' : 'g-h3 m-0'}>{t('Health declaration')}</h3>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {state.kind === 'ready' ? <HealthDeclarationChip status={state.status} /> : null}
          <Link className="g-link g-small" to={coachHealthDeclarationLink(athleteId)} data-testid="health-declarations-link">{t('All health declarations')}</Link>
        </div>
      </div>
      {state.kind === 'loading' ? <p className="g-small g-muted m-0">{t('Loading…')}</p> : null}
      {state.kind === 'error' ? (
        <p role="alert" className="g-small m-0 text-missed">{state.message}</p>
      ) : null}
      {state.kind === 'ready' ? (
        <>
          {state.detail && state.detail.signedAtUtc ? (
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
              <dt className="g-muted">{t('Signed on')}</dt>
              <dd className="g-num m-0" dir="ltr" style={{ textAlign: 'start' }}>{formatAppDate(state.detail.signedAtUtc)}</dd>
              {state.detail.validUntil ? (
                <>
                  <dt className="g-muted">{t('Valid until')}</dt>
                  <dd className="g-num m-0" dir="ltr" style={{ textAlign: 'start' }}>{formatAppDate(state.detail.validUntil)}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="g-small g-muted m-0">{t('The athlete has not signed a declaration yet.')}</p>
          )}
          {state.canDownload ? (
            <button type="button" className="g-btn g-btn-sm self-start" onClick={() => void download()} disabled={downloading}>
              <Download aria-hidden="true" />
              {downloading ? t('Preparing…') : t('Download the signed document')}
            </button>
          ) : state.detail ? (
            <p className="g-small g-muted m-0">{t('Only the assigned coach and the club owner can open the signed document.')}</p>
          ) : null}
          {downloadError ? <p role="alert" className="g-small m-0 text-missed">{downloadError}</p> : null}
        </>
      ) : null}
    </Shell>
  );
}
