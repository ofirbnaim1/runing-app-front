import { useEffect, useRef, useState } from 'react';
import { toApiError } from '../../../api/client';
import {
  completeHistoryImport,
  fetchHistoryImportStatus,
  inviteHistoryImport,
  undoHistoryImport,
  type HistoryImportFileResult,
  type HistoryImportStatus,
} from '../../../api/history-import';
import { t } from '../../../i18n/i18n.ts';
import type { ExportActivityFile } from '../../../utils/garminExport';
import {
  countHistoryImportOutcomes,
  emptyHistoryImportCounts,
  formatImportDay,
  looksLikeAnotherAthlete,
  newHistoryImportId,
  type HistoryImportCounts,
} from '../../../utils/historyImport';
import { scanHistoryFiles, sendHistoryFiles } from '../../../utils/historyImportRun';
import { formatImportedRange, summarizeImportedRuns, type ImportedRunLike } from '../../../utils/importedRuns';
import { KeyValueRow, ProgressBar } from '../../glass';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog';

type Props = {
  athleteId: string;
  open: boolean;
  onClose: () => void;
  /** Called after runs were added or removed, so the page behind can reload. */
  onChanged?: () => void;
  /** The athlete's runs as the page lists them: "last import" shows the days of the runs it added. */
  importedRuns?: ReadonlyArray<ImportedRunLike>;
};

type Phase =
  | { kind: 'pick'; error?: string }
  | { kind: 'busy'; label: string; done: number; total: number }
  | { kind: 'preview'; counts: HistoryImportCounts; found: number; runsAlreadyInWindow: number }
  | { kind: 'done'; counts: HistoryImportCounts; found: number; undone?: boolean; error?: string };

/** The files kept from the last picked export, and what the preview said about each. */
type Loaded = { importId: string; files: ExportActivityFile[]; results: Map<ExportActivityFile, HistoryImportFileResult>; tooBig: number; olderLocally: number };

function isNotConnected(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: string } } } | null)?.response;
  return response?.status === 409 && response.data?.code === 'ATHLETE_NOT_CONNECTED';
}

/**
 * Coach side: brings an athlete's past runs in from the file Garmin emails after a data export request.
 * The browser opens the file and sends only the recent activity files; the first pass is a preview that
 * writes nothing, and the coach confirms before anything is added. The dialog stays open while it works.
 */
export function HistoryImportDialog({ athleteId, open, onClose, onChanged, importedRuns }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const loaded = useRef<Loaded | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const busy = phase.kind === 'busy';
  /** The athlete's last finished import, for "undo the last import". */
  const [last, setLast] = useState<HistoryImportStatus | null>(null);
  /** The first and last day of the runs the last import added (from the page's runs). */
  const lastRange = last?.importId && importedRuns ? summarizeImportedRuns(importedRuns, last.importId) : null;

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    // Without it the dialog still imports; only the "last import" row is missing.
    fetchHistoryImportStatus({ athleteId }).then((status) => { if (!cancelled) setLast(status); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [athleteId, open]);

  const close = () => {
    if (busy) return;
    loaded.current = null;
    setPhase({ kind: 'pick' });
    onClose();
  };

  /** Sends the files in batches and returns the outcome of each, in order. */
  const send = async (importId: string, files: ExportActivityFile[], apply: boolean, label: string) => {
    return sendHistoryFiles({ athleteId }, importId, files, apply, (done, total) => setPhase({ kind: 'busy', label, done, total }));
  };

  const countAll = (state: Loaded, results: Iterable<HistoryImportFileResult>): HistoryImportCounts => {
    const counts = countHistoryImportOutcomes([...results]);
    counts.invalid += state.tooBig;
    counts.too_old += state.olderLocally;
    return counts;
  };

  const onPicked = async (picked: File[]) => {
    if (picked.length === 0) return;
    try {
      setPhase({ kind: 'busy', label: t('Reading the file…'), done: 0, total: 0 });
      let scan;
      try {
        scan = await scanHistoryFiles(picked, (seen, kept) => setPhase({ kind: 'busy', label: t('Reading the file…'), done: kept, total: seen }));
      } catch {
        setPhase({ kind: 'pick', error: t('This is not the file from Garmin. The right file arrives by email after the data export request.') });
        return;
      }

      const files = scan.files;
      if (files.length === 0) {
        setPhase({ kind: 'pick', error: t('No activity files from the last 3 months were found in this file') });
        return;
      }

      const state: Loaded = {
        importId: newHistoryImportId(),
        files,
        results: new Map(),
        tooBig: scan.tooBig,
        olderLocally: scan.olderLocally,
      };
      const preview = await send(state.importId, files, false, t('Checking the runs…'));
      state.results = preview.results;
      loaded.current = state;
      setPhase({
        kind: 'preview',
        counts: countAll(state, preview.results.values()),
        found: scan.found,
        runsAlreadyInWindow: preview.runsAlreadyInWindow,
      });
    } catch (err) {
      loaded.current = null;
      setPhase({
        kind: 'pick',
        error: isNotConnected(err)
          ? t("The athlete's watch is not connected, so the runs have nowhere to go")
          : toApiError(err).message || t('The import failed. Nothing was changed, you can try again.'),
      });
    }
  };

  const apply = async () => {
    const state = loaded.current;
    if (!state || phase.kind !== 'preview') return;
    const found = phase.found;
    // Only the files the preview would add travel again; the rest keep the outcome it gave them.
    const toAdd = state.files.filter((file) => state.results.get(file)?.outcome === 'added');
    try {
      const applied = await send(state.importId, toAdd, true, t('Importing the runs…'));
      const merged = new Map(state.results);
      applied.results.forEach((result, file) => merged.set(file, result));
      state.results = merged;
      // The mark is what clears the athlete's Home card and keeps "undo the last import" reachable later.
      // The runs are saved either way, so a failed mark never fails the import.
      await completeHistoryImport({ athleteId }, state.importId).then(setLast).catch(() => undefined);
      setPhase({ kind: 'done', counts: countAll(state, merged.values()), found });
      onChanged?.();
    } catch {
      // Some batches may already be saved. They are duplicates on the next try, so picking the file again finishes the job.
      setPhase({ kind: 'done', counts: emptyHistoryImportCounts(), found, error: t('The import stopped in the middle. Choose the same file again to finish it.') });
      onChanged?.();
    }
  };

  const undo = async () => {
    const state = loaded.current;
    if (!state || phase.kind !== 'done') return;
    const { counts, found } = phase;
    try {
      setPhase({ kind: 'busy', label: t('Undo import'), done: 0, total: 0 });
      await undoHistoryImport(athleteId, state.importId);
      setLast(null);
      setPhase({ kind: 'done', counts, found, undone: true });
      onChanged?.();
    } catch (err) {
      setPhase({ kind: 'done', counts, found, error: toApiError(err).message || t('The import failed. Nothing was changed, you can try again.') });
    }
  };

  /** Undoes the last finished import of this athlete, whoever ran it (the athlete from their phone, or a coach earlier). */
  /** The athlete brings the file in themselves: one push and the Home card (it opens their side of the import). */
  const [inviting, setInviting] = useState(false);
  const invite = async () => {
    if (phase.kind !== 'pick' || inviting) return;
    try {
      setInviting(true);
      setLast(await inviteHistoryImport(athleteId));
      setPhase({ kind: 'pick' });
      onChanged?.();
    } catch (err) {
      setPhase({
        kind: 'pick',
        error: isNotConnected(err)
          ? t("The athlete's watch is not connected, so the runs have nowhere to go")
          : toApiError(err).message,
      });
    } finally {
      setInviting(false);
    }
  };

  const undoLast = async () => {
    const importId = last?.importId;
    if (!importId || phase.kind !== 'pick') return;
    try {
      setPhase({ kind: 'busy', label: t('Undo import'), done: 0, total: 0 });
      await undoHistoryImport(athleteId, importId);
      setLast(null);
      setPhase({ kind: 'done', counts: emptyHistoryImportCounts(), found: 0, undone: true });
      onChanged?.();
    } catch (err) {
      setPhase({ kind: 'pick', error: toApiError(err).message || t('The import failed. Nothing was changed, you can try again.') });
    }
  };

  const rows = (counts: HistoryImportCounts, found: number, addedLabel: string) => (
    <div className="flex flex-col gap-2" data-testid="history-import-counts">
      <KeyValueRow label={t('Activity files found')} value={found} />
      <KeyValueRow label={addedLabel} value={counts.added} tone={counts.added > 0 ? 'good' : 'muted'} />
      <KeyValueRow label={t('Already in the app')} value={counts.duplicate} />
      {counts.too_old > 0 ? <KeyValueRow label={t('Older than 3 months')} value={counts.too_old} tone="muted" /> : null}
      {counts.not_run > 0 ? <KeyValueRow label={t('Not a run')} value={counts.not_run} tone="muted" /> : null}
      {counts.invalid > 0 ? <KeyValueRow label={t('Could not be read')} value={counts.invalid} tone="partial" /> : null}
    </div>
  );

  const doneTitle = (counts: HistoryImportCounts) => (counts.added === 1 ? t('One run was added') : t('{count} runs were added', { count: counts.added }));

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent className="sm:max-w-md" data-testid="history-import-dialog">
        <DialogHeader>
          <DialogTitle>{t('Import past runs')}</DialogTitle>
          <DialogDescription className="text-g-text-2">
            {t('Choose the file Garmin emailed the athlete after a data export request, or single activity files. Only runs from the last 3 months are imported.')}
          </DialogDescription>
        </DialogHeader>

        <input
          ref={input}
          type="file"
          accept=".zip,.fit,application/zip"
          multiple
          className="hidden"
          data-testid="history-import-input"
          onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            event.target.value = '';
            void onPicked(picked);
          }}
        />

        {phase.kind === 'pick' && phase.error ? <p className="g-small g-warn m-0" role="alert">{phase.error}</p> : null}

        {phase.kind === 'pick' && last?.importId && last.importedAt ? (
          <div className="flex min-w-0 items-center justify-between gap-3" data-testid="history-import-last">
            {/* Two lines that never break inside: who and when, then how many runs and their days. */}
            <p className="g-small g-sub m-0 flex min-w-0 flex-col">
              <span>
                {last.importedBy === 'athlete' ? t('Last import, by the athlete') : t('Last import')}
                {' · '}
                <bdi dir="ltr" className="whitespace-nowrap">{formatImportDay(last.importedAt)}</bdi>
              </span>
              <span className="whitespace-nowrap">
                {last.runsAdded === 1 ? t('One run was added') : t('{count} runs were added', { count: last.runsAdded ?? 0 })}
                {lastRange ? <>{' · '}<bdi dir="ltr" className="g-num" data-testid="history-import-last-range">{formatImportedRange(lastRange)}</bdi></> : null}
              </span>
            </p>
            <Button type="button" variant="outline" size="sm" className="shrink-0 border-g-hair" onClick={() => void undoLast()} data-testid="history-import-undo-last">
              {t('Undo import')}
            </Button>
          </div>
        ) : null}

        {phase.kind === 'pick' && last && !last.importedAt ? (
          <div className="flex min-w-0 items-center justify-between gap-3" data-testid="history-import-invite">
            <p className="g-small g-sub m-0 flex min-w-0 flex-col">
              <span className="t-body">{t('Ask the athlete')}</span>
              {last.invitedAt ? (
                <span data-testid="history-import-invited">
                  {t('Request sent')}
                  {' · '}
                  <bdi dir="ltr" className="whitespace-nowrap">{formatImportDay(last.invitedAt)}</bdi>
                </span>
              ) : (
                <span>{t('The athlete gets a notification and a card on Home with the steps')}</span>
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 border-g-hair"
              disabled={inviting}
              onClick={() => void invite()}
              data-testid="history-import-invite-send"
            >
              {last.invitedAt ? t('Send again') : t('Send request')}
            </Button>
          </div>
        ) : null}

        {phase.kind === 'busy' ? (
          <ProgressBar
            label={phase.label}
            value={phase.total > 0 ? phase.done : null}
            max={phase.total > 0 ? phase.total : 100}
            valueLabel={phase.total > 0 ? <bdi dir="ltr">{`${phase.done} / ${phase.total}`}</bdi> : undefined}
          />
        ) : null}

        {phase.kind === 'preview' ? (
          <>
            {rows(phase.counts, phase.found, t('To be added'))}
            {looksLikeAnotherAthlete(phase.counts, phase.runsAlreadyInWindow) ? (
              <p className="g-small g-warn m-0" role="alert" data-testid="history-import-other-athlete">
                {t('None of the runs in this file matches a run already in the app. It may be the file of another athlete.')}
              </p>
            ) : null}
            {phase.counts.added === 0 ? <p className="g-small g-muted m-0">{t('No new runs to add')}</p> : null}
          </>
        ) : null}

        {phase.kind === 'done' ? (
          <>
            {phase.error ? (
              <p className="g-small g-warn m-0" role="alert">{phase.error}</p>
            ) : (
              <p className="t-body m-0" data-testid="history-import-done">{phase.undone ? t('The import was undone') : doneTitle(phase.counts)}</p>
            )}
            {!phase.error && !phase.undone ? rows(phase.counts, phase.found, t('Added')) : null}
          </>
        ) : null}

        <DialogFooter>
          {phase.kind === 'pick' ? (
            <>
              <Button type="button" variant="outline" className="border-g-hair" onClick={close}>{t('Cancel')}</Button>
              <Button type="button" onClick={() => input.current?.click()} data-testid="history-import-choose">{t('Choose file')}</Button>
            </>
          ) : null}
          {phase.kind === 'preview' ? (
            <>
              <Button type="button" variant="outline" className="border-g-hair" onClick={close}>{t('Cancel')}</Button>
              <Button type="button" onClick={() => void apply()} disabled={phase.counts.added === 0} data-testid="history-import-apply">{t('Import')}</Button>
            </>
          ) : null}
          {phase.kind === 'done' ? (
            <>
              {!phase.undone && !phase.error && phase.counts.added > 0 ? (
                <Button type="button" variant="outline" className="border-g-hair" onClick={() => void undo()} data-testid="history-import-undo">{t('Undo import')}</Button>
              ) : null}
              <Button type="button" onClick={close}>{t('Close')}</Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
