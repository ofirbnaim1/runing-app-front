import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { createClubLogoUploadUrl, deleteClubLogo, fetchClubBranding, saveClubLogo } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import type { ClubBrandingDto } from '../../api/contracts';
import { CollapsibleCard } from '../glass';
import { validateClubLogoFile } from '../../utils/clubLogo';
import { t } from '../../i18n/i18n.ts';
import { FitOneLine } from '../brand/FitOneLine';

/** Coach-side club settings: upload or remove the club logo that appears on athletes' share images. */
/** `plain`: only the body, for the club branding sheet on "You". */
export function ClubLogoCard({ plain = false }: { plain?: boolean } = {}) {
  const [branding, setBranding] = useState<ClubBrandingDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    fetchClubBranding().then((next) => { if (alive) setBranding(next); }).catch(() => { /* the card still lets the coach upload */ });
    return () => { alive = false; };
  }, []);

  const onPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = validateClubLogoFile(file);
    if (problem) { setMessage({ kind: 'error', text: problem }); return; }
    setBusy(true);
    setMessage(null);
    try {
      const target = await createClubLogoUploadUrl({ fileName: file.name, contentType: file.type, fileSizeBytes: file.size });
      const upload = await fetch(target.uploadUrl, { method: 'PUT', headers: { 'Content-Type': target.contentType || file.type }, body: file });
      if (!upload.ok) throw new Error('upload-failed');
      setBranding(await saveClubLogo(target.objectKey));
      setMessage({ kind: 'ok', text: t('The club logo was updated.') });
    } catch (err) {
      const apiMessage = (err as { isAxiosError?: boolean })?.isAxiosError ? toApiError(err).message : '';
      setMessage({ kind: 'error', text: apiMessage || t('Could not upload the logo. Try again.') });
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async () => {
    setBusy(true);
    setMessage(null);
    try {
      setBranding(await deleteClubLogo());
      setMessage({ kind: 'ok', text: t('The club logo was removed.') });
    } catch (err) {
      setMessage({ kind: 'error', text: toApiError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const logoUrl = branding?.clubLogoUrl || '';
  const body = (
    <>
      <p className="g-small g-sub m-0 leading-relaxed">{t("The logo and name of your club appear on the images athletes share. PNG, JPEG or WebP, up to 1 MB.")}</p>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-g-md border border-g-hair">
          {logoUrl ? <img src={logoUrl} alt={branding?.clubName || t('Club logo')} className="h-full w-full object-contain" /> : <ImagePlus aria-hidden="true" className="h-6 w-6 text-g-muted" />}
        </div>
        <FitOneLine className="g-h3 flex-1"><bdi>{branding?.clubName || ''}</bdi></FitOneLine>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="g-btn g-btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
          {logoUrl ? t('Replace logo') : t('Upload logo')}
        </button>
        {logoUrl ? (
          <button type="button" className="g-btn g-btn-sm" disabled={busy} onClick={() => void onRemove()}>
            <Trash2 aria-hidden="true" />
            {t('Remove logo')}
          </button>
        ) : null}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPick(e)} data-testid="club-logo-input" />
      </div>
      <p role="status" aria-live="polite" className={`m-0 min-h-5 text-sm ${message?.kind === 'error' ? 'text-[var(--g-negative)]' : 'text-g-muted'}`}>{message?.text ?? ''}</p>
    </>
  );

  if (plain) {
    return (
      <section aria-label={t('Club logo')} className="flex min-w-0 flex-col gap-3" data-testid="settings-club-logo">
        <h3 className="g-label m-0">{t('Club logo')}</h3>
        {body}
      </section>
    );
  }
  return (
    <CollapsibleCard cardId="settings-club-logo" storageId="settings.clubLogo" title={t('Club logo')} forceOpen={message?.kind === 'error'}>
      {body}
    </CollapsibleCard>
  );
}
