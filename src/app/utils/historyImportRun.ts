import { importHistoryFiles, type HistoryImportFileResult, type HistoryImportTarget } from '../api/history-import';
import { batchFiles, collectActivityFiles, toBase64, type ExportActivityFile } from './garminExport';
import {
  HISTORY_IMPORT_BATCH_BYTES,
  HISTORY_IMPORT_BATCH_FILES,
  HISTORY_IMPORT_MAX_FILE_BYTES,
  historyImportNotBefore,
} from './historyImport';

/** The activity files of a picked export that are worth sending, and what was left out on this device. */
export type HistoryImportScan = {
  files: ExportActivityFile[];
  /** Activity files above the size one request can carry. */
  tooBig: number;
  /** Activity files created before the import window. */
  olderLocally: number;
  /** Every activity file the export held. */
  found: number;
};

/** Opens the picked files in the browser. Throws when a file is neither a Garmin export nor an activity file. */
export async function scanHistoryFiles(picked: File[], onProgress?: (seen: number, kept: number) => void): Promise<HistoryImportScan> {
  const scan = await collectActivityFiles(picked, { notBefore: historyImportNotBefore(new Date()), onProgress });
  const files = scan.files.filter((file) => file.bytes.byteLength <= HISTORY_IMPORT_MAX_FILE_BYTES);
  return {
    files,
    tooBig: scan.files.length - files.length,
    olderLocally: scan.olderThanWindow,
    found: scan.files.length + scan.olderThanWindow,
  };
}

/** Sends the files in batches and returns the outcome of each. apply=false writes nothing. */
export async function sendHistoryFiles(
  target: HistoryImportTarget,
  importId: string,
  files: ExportActivityFile[],
  apply: boolean,
  onProgress?: (done: number, total: number) => void,
) {
  const results = new Map<ExportActivityFile, HistoryImportFileResult>();
  let runsAlreadyInWindow = 0;
  let done = 0;
  onProgress?.(done, files.length);
  for (const batch of batchFiles(files, HISTORY_IMPORT_BATCH_FILES, HISTORY_IMPORT_BATCH_BYTES)) {
    const response = await importHistoryFiles(
      target,
      importId,
      apply,
      batch.map((file) => ({ name: file.name, contentBase64: toBase64(file.bytes) })),
    );
    runsAlreadyInWindow = Math.max(runsAlreadyInWindow, response.runsAlreadyInWindow);
    batch.forEach((file, index) => {
      const result = response.files[index];
      if (result) results.set(file, result);
    });
    done += batch.length;
    onProgress?.(done, files.length);
  }
  return { results, runsAlreadyInWindow };
}
