import { useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { CheckCircle2, ChevronDown, ExternalLink } from 'lucide-react';
import { completeHistoryImport, markHistoryFileRequested } from '../api/history-import';
import { GlassCard, PageHeader, ProgressBar } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { usePastRunsStatus } from '../components/past-runs/usePastRunsStatus';
import { t } from '../i18n/i18n.ts';
import { useSession } from '../session-provider';
import {
  GARMIN_EXPORT_URL,
  countHistoryImportOutcomes,
  looksLikeAnotherAthlete,
  newHistoryImportId,
  pastRunsStep,
} from '../utils/historyImport';
import { scanHistoryFiles, sendHistoryFiles } from '../utils/historyImportRun';
import { isIosDevice } from '../utils/pushSupport.ts';

const HOME = { to: '/', label: 'Home' };

type Work =
  | { kind: 'idle'; error?: string }
  | { kind: 'busy'; label: string; done: number; total: number }
  | { kind: 'done'; added: number };

function isNotConnected(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: string } } } | null)?.response;
  return response?.status === 409 && response.data?.code === 'ATHLETE_NOT_CONNECTED';
}

/**
 * Athlete side: the athlete brings their own past runs in. Three steps on one screen: ask Garmin for the
 * export file, choose the file when it arrives by email, and the upload. The browser opens the file and
 * sends only the recent activity files; runs the app already holds are skipped by the server.
 */
export function PastRuns() {
  const navigate = useNavigate();
  const { authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const { status, loaded, setStatus } = usePastRunsStatus(isAthlete);
  const [hasFile, setHasFile] = useState(false);
  const [work, setWork] = useState<Work>({ kind: 'idle' });
  const [asking, setAsking] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // On an iPhone the file from Garmin's email is not kept in Files unless the athlete saves it there
  // (2026-12-14: the owner picked an old export because the new download was nowhere to be found).
  const onIphone = typeof navigator !== 'undefined' && isIosDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  const input = useRef<HTMLInputElement | null>(null);

  if (!isAthlete) return <Navigate to="/" replace />;
  if (loaded && !status?.available) return <Navigate to="/" replace />;

  const step = work.kind === 'done' ? 'done' : pastRunsStep(status, hasFile);

  const markRequested = async () => {
    setAsking(true);
    try {
      setStatus(await markHistoryFileRequested());
    } catch {
      // The next step does not depend on the mark: the athlete can still choose the file.
      setHasFile(true);
    } finally {
      setAsking(false);
    }
  };

  const onPicked = async (picked: File[]) => {
    if (picked.length === 0) return;
    const reading = t('Reading your run data…');
    try {
      setWork({ kind: 'busy', label: reading, done: 0, total: 0 });
      let scan;
      try {
        scan = await scanHistoryFiles(picked, (seen, kept) => setWork({ kind: 'busy', label: reading, done: kept, total: seen }));
      } catch {
        setWork({ kind: 'idle', error: t('This is not the file from Garmin. The right file arrives by email after the request.') });
        return;
      }
      if (scan.files.length === 0) {
        // Runs were found, all of them older than the window: an export from another year.
        setWork({
          kind: 'idle',
          error: scan.olderLocally > 0
            ? t('This is an old file. The file from the last Garmin email is the one needed.')
            : t('No runs from the last 3 months were found in this file'),
        });
        return;
      }

      const importId = newHistoryImportId();
      const checking = t('Checking your run data…');
      const preview = await sendHistoryFiles('me', importId, scan.files, false, (done, total) => setWork({ kind: 'busy', label: checking, done, total }));
      if (looksLikeAnotherAthlete(countHistoryImportOutcomes([...preview.results.values()]), preview.runsAlreadyInWindow)) {
        setWork({ kind: 'idle', error: t('This file belongs to another account. The file has to come from the account connected to your watch.') });
        return;
      }

      // Only the files the check would add travel again.
      const toAdd = scan.files.filter((file) => preview.results.get(file)?.outcome === 'added');
      let added = 0;
      if (toAdd.length > 0) {
        const uploading = t('Uploading the runs');
        try {
          const applied = await sendHistoryFiles('me', importId, toAdd, true, (done, total) => setWork({ kind: 'busy', label: uploading, done, total }));
          added = countHistoryImportOutcomes([...applied.results.values()]).added;
        } catch {
          // The batches already saved are skipped as known runs next time, so the same file finishes the job.
          setWork({ kind: 'idle', error: t('The upload stopped in the middle. Choose the same file again to finish it.') });
          return;
        }
      }

      // The mark closes the Home card and tells the coach. The runs are saved either way.
      await completeHistoryImport('me', importId).then(setStatus).catch(() => undefined);
      setWork({ kind: 'done', added });
    } catch (err) {
      setWork({
        kind: 'idle',
        error: isNotConnected(err)
          ? t('Your watch is not connected, so the runs have nowhere to go')
          : t('The upload failed. Nothing was changed, you can try again.'),
      });
    }
  };

  const busy = work.kind === 'busy';
  const error = work.kind === 'idle' ? work.error : undefined;
  const added = work.kind === 'done' ? work.added : status?.runsAdded ?? 0;

  return (
    <div className="g-page-stack flex min-w-0 flex-col gap-[var(--g-space-section)] px-4 pt-safe pb-8 lg:p-0" data-testid="past-runs-screen">
      <PageHeader leading={<PageBackNavigation fallback={HOME} allowedOrigins={[HOME]} />} title={t('Your past runs')} />

      <input
        ref={input}
        type="file"
        accept=".zip,.fit,application/zip"
        multiple
        className="hidden"
        data-testid="past-runs-input"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = '';
          void onPicked(picked);
        }}
      />

      {!loaded ? <GlassCard className="min-h-40 lg:max-w-xl" aria-busy="true" /> : null}

      {loaded && step === 'ask' ? (
        <GlassCard className="flex flex-col gap-4 lg:max-w-xl" data-testid="past-runs-ask">
          <p className="t-body m-0">{t('So I can fit your plan from day one, I want to see what you ran until today. You ask Garmin for one file, and it arrives in your email.')}</p>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            <li className="g-tile flex min-h-12 items-center gap-3"><span className="g-sub">1</span><span className="min-w-0 flex-1">{t('Open the site and sign in to your Garmin account')}</span></li>
            <li className="g-tile flex min-h-12 items-center gap-3"><span className="g-sub">2</span><span className="min-w-0 flex-1">{t('Tap Request Data Export')}</span></li>
          </ol>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <a className="g-btn g-btn-accent no-underline" href={GARMIN_EXPORT_URL} target="_blank" rel="noopener noreferrer" data-testid="past-runs-open-garmin">
              {t('Garmin site')}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <button type="button" className="g-btn" onClick={() => void markRequested()} disabled={asking} data-testid="past-runs-requested">{t('I asked for it')}</button>
            <button type="button" className="g-btn" onClick={() => setHasFile(true)} data-testid="past-runs-have-file">{t('I already have the file')}</button>
          </div>
        </GlassCard>
      ) : null}

      {loaded && step === 'upload' ? (
        <GlassCard className="flex flex-col gap-4 lg:max-w-xl" data-testid="past-runs-upload">
          {busy ? (
            <>
              <h2 className="g-h3 m-0">{t('Uploading the runs')}</h2>
              <ProgressBar
                label={work.label}
                value={work.total > 0 ? work.done : null}
                max={work.total > 0 ? work.total : 100}
                valueLabel={work.total > 0 ? <bdi dir="ltr">{`${work.done} / ${work.total}`}</bdi> : undefined}
              />
              <p className="g-small g-sub m-0">{t('Keep this screen open until it is done')}</p>
            </>
          ) : (
            <>
              <h2 className="g-h3 m-0">{hasFile && !status?.requestedAt ? t('Choose the file') : t('The file is on its way to your email')}</h2>
              <p className="t-body m-0">{t('It usually takes a day or two. When the email arrives, download the file and choose it here.')}</p>
              {onIphone ? (
                <div className="flex flex-col gap-2" data-testid="past-runs-iphone-help">
                  <button
                    type="button"
                    className="g-tile flex min-h-12 w-full items-center justify-between gap-3 text-start"
                    aria-expanded={helpOpen}
                    onClick={() => setHelpOpen((open) => !open)}
                    data-testid="past-runs-iphone-help-toggle"
                  >
                    <b className="min-w-0 flex-1">{t('How to download the file on an iPhone')}</b>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${helpOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {helpOpen ? (
                    <ol className="m-0 flex list-none flex-col gap-2 p-0" data-testid="past-runs-iphone-steps">
                      <li className="g-tile flex min-h-12 items-center gap-3"><span className="g-sub">1</span><span className="min-w-0 flex-1">{t('In the email from Garmin tap DOWNLOAD, then "Download"')}</span></li>
                      <li className="g-tile flex min-h-12 items-center gap-3"><span className="g-sub">2</span><span className="min-w-0 flex-1">{t('When the download ends: "Open", the share icon, "Save to Files"')}</span></li>
                      <li className="g-tile flex min-h-12 items-center gap-3"><span className="g-sub">3</span><span className="min-w-0 flex-1">{t('Come back here, "Choose the file", and pick it from "Files"')}</span></li>
                    </ol>
                  ) : null}
                </div>
              ) : null}
              {error ? <p className="g-small g-warn m-0" role="alert" data-testid="past-runs-error">{error}</p> : null}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" className="g-btn g-btn-accent" onClick={() => input.current?.click()} data-testid="past-runs-choose">{t('Choose the file')}</button>
              </div>
            </>
          )}
        </GlassCard>
      ) : null}

      {loaded && step === 'done' ? (
        <GlassCard className="flex flex-col gap-4 lg:max-w-xl" data-testid="past-runs-done">
          <div className="flex min-w-0 items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-g-accent" aria-hidden="true" />
            <h2 className="g-h3 m-0 min-w-0">
              {added === 0 ? t('All your runs are already in the app') : added === 1 ? t('One run was added successfully') : t('{count} runs were added successfully!', { count: added })}
            </h2>
          </div>
          {added > 0 ? <p className="t-body m-0">{t('They now show in your calendar and in your progress')}</p> : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="g-btn g-btn-accent" onClick={() => navigate('/', { replace: true })} data-testid="past-runs-finish">{t('Finish')}</button>
          </div>
        </GlassCard>
      ) : null}
    </div>
  );
}
