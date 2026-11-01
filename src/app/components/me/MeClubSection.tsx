import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronRight, ImagePlus, Palette, ShieldCheck, UsersRound } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { clubStaff, ClubStaffPanel, useClubMembers } from '../../screens/ClubMembers';
import { fetchClubBranding } from '../../api/runcompare';
import type { ClubBrandingDto } from '../../api/contracts';
import { BottomSheet } from '../glass';
import { ClubLogoCard } from '../club/ClubLogoCard';
import { AppNameCard } from '../club/AppNameCard';
import { FitOneLine } from '../brand/FitOneLine';
import { useIsDesktopShell } from '../shell/ShellSlots';
import { useAppName } from '../../useAppName';
import { withBackNavigation } from '../../navigation/backNavigation';
import { cn } from '../ui/utils';
import { meRowClass } from './GarminSettingsCard';

/** Coach "You" rows: a little larger on the computer. */
export const coachRowClass = cn(meRowClass, 'lg:text-[16px]');

/**
 * "You" > the club (coach, admin and owner workspaces): the logo, club name and app name, then the club staff
 * (owner and coaches, add coach, password resets), the athletes count (a link to their screen) and the branding sheet.
 * The phone opens the staff in a sheet; the computer lists them in the card. The old /planning/members URL redirects
 * to /me?section=club: the phone opens the staff sheet, the computer scrolls here.
 */
export function MeClubSection({ canEditAppName }: { canEditAppName: boolean }) {
  const state = useClubMembers();
  const isDesktop = useIsDesktopShell();
  const appName = useAppName();
  const [searchParams] = useSearchParams();
  const ref = useRef<HTMLElement | null>(null);
  const wanted = searchParams.get('section') === 'club';
  const [staffOpen, setStaffOpen] = useState(false);
  const [brandingOpen, setBrandingOpen] = useState(false);
  const [branding, setBranding] = useState<ClubBrandingDto | null>(null);

  const loadBranding = useCallback(() => {
    fetchClubBranding().then(setBranding).catch(() => { /* the card still opens the logo and name settings */ });
  }, []);
  useEffect(() => { loadBranding(); }, [loadBranding]);

  useEffect(() => {
    if (!wanted) return;
    if (isDesktop) ref.current?.scrollIntoView({ block: 'start' });
    else setStaffOpen(true);
  }, [wanted, isDesktop]);

  const staffCount = clubStaff(state.data).length;
  const athletesCount = state.data?.athletes.length ?? 0;
  const counted = Boolean(state.data);
  const logoUrl = branding?.clubLogoUrl || '';
  const brandingLabel = canEditAppName ? t('Logo and app name') : t('Club logo');

  return (
    <section ref={ref} id="me-club" aria-labelledby="me-club-title" className="g-glass g-card g-pad-md flex min-w-0 scroll-mt-24 flex-col gap-3" data-testid="me-club">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-g-md border border-g-hair">
          {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-contain" /> : <ImagePlus aria-hidden="true" className="h-5 w-5 text-g-muted" />}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="g-label m-0" id="me-club-title">{t('The club')}</h2>
          <FitOneLine className="g-h3"><bdi>{branding?.clubName || ''}</bdi></FitOneLine>
          <p className="g-small g-sub m-0 break-words" data-testid="me-club-app-name">{t('App name')}: <bdi>{appName}</bdi></p>
        </div>
      </div>

      <div className="g-list flex min-w-0 flex-col">
        {isDesktop ? (
          <div className="flex min-w-0 flex-col gap-1 py-2" data-testid="me-club-staff-inline">
            <p className="g-label m-0">{t('Club staff')}{counted ? ` · ${staffCount}` : ''}</p>
            <ClubStaffPanel state={state} />
          </div>
        ) : (
          <button type="button" onClick={() => setStaffOpen(true)} className={`${coachRowClass} cursor-pointer border-0 bg-transparent p-0 text-g-text hover:text-g-accent`} data-testid="me-club-staff-row">
            <ShieldCheck className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Club staff')}</span>
            {counted ? <span className="g-small g-sub g-num shrink-0">{staffCount}</span> : null}
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </button>
        )}
        <Link to="/planning/athletes" state={withBackNavigation({}, { to: '/me', label: t('You') })} className={`${coachRowClass} text-g-text hover:text-g-accent`} data-testid="me-club-athletes-row">
          <UsersRound className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Athletes')}</span>
          {counted ? <span className="g-small g-sub g-num shrink-0">{athletesCount}</span> : null}
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
        <button type="button" onClick={() => setBrandingOpen(true)} className={`${coachRowClass} cursor-pointer border-0 bg-transparent p-0 text-g-text hover:text-g-accent`} data-testid="me-club-branding-row">
          <Palette className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{brandingLabel}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>

      {isDesktop ? null : (
        <BottomSheet open={staffOpen} onOpenChange={setStaffOpen} title={t('Club staff')} description={t('The owner and the coaches who can open the coaching workspace')} data-testid="me-club-staff-sheet">
          <ClubStaffPanel state={state} />
        </BottomSheet>
      )}
      <BottomSheet
        open={brandingOpen}
        onOpenChange={(open) => { setBrandingOpen(open); if (!open) loadBranding(); }}
        title={brandingLabel}
        data-testid="me-club-branding-sheet"
      >
        <div className="flex min-w-0 flex-col gap-5">
          <ClubLogoCard plain />
          {canEditAppName ? <AppNameCard plain /> : null}
        </div>
      </BottomSheet>
    </section>
  );
}
