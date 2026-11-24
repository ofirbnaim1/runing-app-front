import { useEffect, useRef, useState } from 'react';
import { fetchClubBranding } from '../../api/runcompare';
import { useAppName } from '../../useAppName';
import { cn } from '../ui/utils';
import { useFitOneLine } from './FitOneLine';
import { ClubMark } from './ClubMark';

/** The club's uploaded logo, or '' while loading / when the club has none (then only the name shows). */
export function useClubLogoUrl() {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    fetchClubBranding().then((branding) => { if (alive) setUrl(branding.clubLogoUrl?.trim() || ''); }).catch(() => { /* the name alone stays */ });
    return () => { alive = false; };
  }, []);
  return url;
}

function ClubLogo({ url, name, className }: { url: string; name: string; className?: string }) {
  return url
    ? <img src={url} alt={name} className={cn('aspect-square shrink-0 rounded-[28%] border border-[var(--g-hair-strong)] bg-[rgba(255,255,255,0.06)] object-contain p-[0.12em]', className)} />
    : null;
}

/**
 * The club's logo (when one is uploaded) and name on the first-run steps (password, declaration, onboarding). `hero` is the large,
 * centred version on the last card. The row sits centred above the title. The name is always whole and on one line: the row shrinks as one.
 */
export function ClubBrand({ hero = false, className }: { hero?: boolean; className?: string }) {
  const name = useAppName();
  const logoUrl = useClubLogoUrl();
  const nameRef = useRef<HTMLSpanElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  useFitOneLine(nameRef, name);
  useFitOneLine(rowRef, name);

  if (hero) {
    return (
      <div className={cn('flex w-full min-w-0 flex-col items-center gap-3', className)} data-testid="club-brand-hero">
        {/* No uploaded logo: the app's stopwatch mark, so the finish card never shows a bare name. */}
        {logoUrl ? <ClubLogo url={logoUrl} name={name} className="w-24 text-[96px]" /> : <span className="w-20 shrink-0" aria-hidden="true"><ClubMark /></span>}
        <span ref={nameRef} className="block min-w-0 max-w-full whitespace-nowrap text-[26px] font-semibold tracking-tight text-g-text"><bdi>{name}</bdi></span>
      </div>
    );
  }

  return (
    <div className={cn('flex w-full min-w-0 justify-center', className)} data-testid="club-brand">
      {/* The centring wrapper keeps the row's own box at its content width, so a long name still measures and shrinks. */}
      <div ref={rowRef} className="flex min-w-0 max-w-full items-center gap-[0.55em] whitespace-nowrap text-[15px]">
        <ClubLogo url={logoUrl} name={name} className="w-[2.2em]" />
        <span className="shrink-0 font-semibold tracking-tight text-g-text"><bdi>{name}</bdi></span>
      </div>
    </div>
  );
}
