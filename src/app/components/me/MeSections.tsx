import { useState, type ReactNode } from 'react';
import { Check, ChevronRight, FileText, HeartPulse, KeyRound, Languages, LogOut, Ruler, Shield, ShieldCheck, Trophy, UserRoundCog } from 'lucide-react';
import { Link } from 'react-router';
import { BottomSheet, CardFooter, CardHeader, CardHeaderAction, CollapsibleCard, GlassAvatar, GlassCard, ToneBadge } from '../glass';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { t, type Lang } from '../../i18n/i18n.ts';
import { withBackNavigation } from '../../navigation/backNavigation';
import { HEALTH_DECLARATION_PATH, athleteStatusLabel } from '../../utils/healthDeclaration.ts';
import type { AthleteTrainingProfileDto, MyProfileDto } from '../../api/contracts';
import { mapPaceTableForDisplay, mapZonesForDisplay, describeZoneMethod } from '../../utils/trainingProfile';
import { personalRecordApprovalLabel } from '../../utils/athleteMetrics';
import {
  buildPersonalBestTiles,
  deriveTrainingPaces,
  hasDerivedPaces,
  runnerSectionTitle,
} from '../../utils/me';
import { GarminSettingsCard, meRowClass } from './GarminSettingsCard';
import { SavedAccountsList } from './SavedAccountsList';
import { listSavedAccounts } from '../../saved-accounts';
import { FitOneLine } from '../brand/FitOneLine';

/** The Edit link keeps its 44px touch target but sits flush with the card padding, with no empty band under it. */
export const ME_FOOTER = '-mb-3 -mt-2';

/** Section header: the card title. The card action (Edit, Add goal) sits in CardFooter at the bottom-left corner. */
function SectionHead({ id, title }: { id: string; title: ReactNode }) {
  return <CardHeader id={id} title={title} titleClassName="g-h3" />;
}

export { SectionHead };

// ---- Identity ----

export function MeIdentityCard({
  name,
  email,
  imageUrl,
  roleLabel,
  clubName,
  age,
  onEdit,
}: {
  name: string;
  email: string;
  imageUrl: string;
  roleLabel: string;
  clubName: string;
  age?: number | null;
  onEdit?: () => void;
}) {
  const meta = [roleLabel, age != null ? t('Age {age}', { age }) : ''].filter(Boolean);
  return (
    <GlassCard as="section" padding="md" aria-label={t('My details')} className="flex min-w-0 flex-col gap-3" data-testid="me-identity">
      <div className="flex min-w-0 items-center gap-4">
        <GlassAvatar name={name} email={email} imageUrl={imageUrl} size="lg" className="h-14 w-14 shrink-0 text-[20px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="g-h3 m-0 break-words">{name}</p>
          {meta.length > 0 ? (
            <p className="g-small g-sub m-0 flex flex-wrap gap-x-1">
              {meta.map((part, index) => <span key={part} className="whitespace-nowrap">{index > 0 ? '· ' : ''}<bdi>{part}</bdi></span>)}
            </p>
          ) : null}
          {/* The club name has its own line: always whole, shrinking to fit instead of wrapping. */}
          {clubName ? <FitOneLine className="g-small g-sub"><bdi>{clubName}</bdi></FitOneLine> : null}
          {/* The email line carries the Edit action at its far end, so the card has no extra row under it. */}
          <div className="flex min-w-0 items-center justify-between gap-3">
            <p className="g-small g-muted m-0 min-w-0 truncate text-start" title={email}><bdi dir="ltr">{email}</bdi></p>
            {onEdit ? <span className="-my-3 flex shrink-0"><CardHeaderAction onClick={onEdit} data-testid="me-edit-identity">{t('Edit')}</CardHeaderAction></span> : null}
          </div>
        </div>
      </div>
    </GlassCard>
  );
}

// ---- The runner section: personal bests (input), threshold pace and training paces (result) ----

/** The coach's athlete profile renders this same card (no Edit, no athlete hints) so both sides see the same data. */
export function MeRunnerCard({
  profile,
  training,
  trainingLoading,
  onEdit,
  title: titleOverride,
}: {
  profile: Pick<MyProfileDto, 'personalRecords' | 'personalBests' | 'base10kPaceSeconds' | 'gender'>;
  training: AthleteTrainingProfileDto | null;
  trainingLoading: boolean;
  onEdit?: () => void;
  title?: string;
}) {
  const tiles = buildPersonalBestTiles(profile.personalRecords, profile.personalBests);
  const paces = deriveTrainingPaces(profile.base10kPaceSeconds, training);
  const allPaces = mapPaceTableForDisplay(training);
  const anyBest = tiles.some((tile) => tile.time);
  const title = titleOverride ?? runnerSectionTitle(profile.gender);
  const athleteView = Boolean(onEdit);

  return (
    <GlassCard as="section" padding="md" aria-labelledby="me-runner-title" className="flex min-w-0 flex-col gap-4" data-testid="me-runner">
      <SectionHead id="me-runner-title" title={title} />

      <div className="flex min-w-0 flex-col gap-2" data-testid="me-paces">
        {paces.threshold ? (
          <div className="g-tile me-pace-hero flex min-w-0 flex-col gap-1 px-4 py-3.5">
            <span className="g-small g-sub">{t('Threshold pace')}</span>
            <span className="g-num text-start">
              <bdi dir="ltr" className="text-[40px] font-bold leading-[1.05] tracking-[-0.01em] text-g-text">{paces.threshold}</bdi>
              <span className="g-small g-muted"> {t('/km')}</span>
            </span>
          </div>
        ) : null}
        {hasDerivedPaces(paces) ? (
          <dl className="m-0 grid grid-cols-3 gap-2" data-testid="me-derived-paces">
            {([['Easy', paces.easy, 'g-z1'], ['Medium', paces.medium, 'g-z3'], ['Fast', paces.fast, 'g-z4']] as const).map(([label, value, zone]) => (
              <div key={label} className="g-tile relative flex min-w-0 flex-col gap-0.5 overflow-hidden px-2.5 pb-2 pt-2.5">
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] opacity-85 ${zone}`} />
                <dt className="g-small g-muted">{t(label)}</dt>
                <dd className="g-num m-0 text-start text-[17px] font-semibold text-g-text"><bdi dir="ltr">{value || '—'}</bdi></dd>
              </div>
            ))}
          </dl>
        ) : trainingLoading ? (
          <p className="g-small g-muted m-0">{t('Loading training zones...')}</p>
        ) : anyBest && athleteView ? (
          <p className="g-small g-muted m-0">{t('Your training paces appear once you add a personal best or a threshold pace.')}</p>
        ) : null}
        {allPaces.length > 0 ? (
          <details className="min-w-0 border-t border-[var(--g-hair-soft)]">
            <summary className="g-small inline-flex min-h-11 cursor-pointer items-center text-g-text-2">{t('All training paces')}</summary>
            <ul className="g-small m-0 flex list-none flex-col p-0" aria-label={t('Training paces')}>
              {allPaces.map((row) => (
                <li key={`${row.code}-${row.name}`} className="flex min-w-0 items-center justify-between gap-3 border-t border-[var(--g-hair-soft)] py-2">
                  <span className="min-w-0 break-words"><span className="g-num text-g-muted">{row.code}</span> {row.name}</span>
                  <span dir="ltr" className="g-num shrink-0">{row.pace}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <div className="min-w-0">
        <h3 className="g-small g-sub m-0 mb-1 inline-flex items-center gap-1.5">
          <Trophy aria-hidden="true" className="h-3.5 w-3.5 text-partial" />
          {t('Personal bests')}
        </h3>
        <ul className="m-0 flex list-none flex-col p-0" data-testid="me-bests">
          {tiles.map((tile) => (
            <li key={tile.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 border-t border-[var(--g-hair-soft)] py-2.5 first:border-0" data-empty={tile.time ? undefined : 'true'}>
              <span className="t-body min-w-0 break-words text-g-text">{tile.label}</span>
              {tile.time
                ? <span className="g-num text-[20px] font-semibold text-g-text"><bdi dir="ltr">{tile.time}</bdi></span>
                : <span className="t-body text-g-muted">{t('Not set')}</span>}
              {tile.time ? (
                <span className="g-small g-muted col-span-2 flex min-w-0 flex-wrap items-center gap-2">
                  <span className="g-num">{tile.date || t('No date')}</span>
                  {tile.status ? <ToneBadge tone={tile.status === 'rejected' ? 'missed' : 'partial'} plain>{personalRecordApprovalLabel(tile.status)}</ToneBadge> : null}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {!anyBest && athleteView ? <p className="g-small g-muted m-0 mt-1">{t('Add a personal best with its date to get your training paces.')}</p> : null}
      </div>

      {onEdit ? <CardFooter className={ME_FOOTER}><CardHeaderAction onClick={onEdit} data-testid="me-edit-runner">{t('Edit')}</CardHeaderAction></CardFooter> : null}
    </GlassCard>
  );
}

// ---- Heart-rate zones (always open), language and the account card ----

export function MeZonesCard({ training, loading, onEdit }: { training: AthleteTrainingProfileDto | null; loading: boolean; onEdit: () => void }) {
  const rows = mapZonesForDisplay(training);
  const maxHrUsed = training?.zones?.maxHrUsed;
  const basis = rows.length
    ? [typeof maxHrUsed === 'number' ? t('Based on max HR {value} bpm', { value: maxHrUsed }) : '', describeZoneMethod(training?.zones?.method)].filter(Boolean).join(' · ')
    : '';
  return (
    <GlassCard as="section" padding="md" aria-labelledby="me-zones-title" className="flex min-w-0 flex-col gap-3" data-testid="me-zones">
      <SectionHead id="me-zones-title" title={t('Heart-rate zones')} />
      {rows.length > 0 ? (
        <>
          {basis ? <p className="g-small g-muted -mt-1.5 m-0">{basis}</p> : null}
          <ul className="m-0 flex list-none flex-col p-0" aria-label={t('Heart-rate zones')}>
            {rows.map((row) => (
              <li key={row.zone} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-t border-[var(--g-hair-soft)] py-2.5 first:border-0">
                <span className="flex min-w-0 items-center gap-2.5 t-body">
                  <span className={`g-dot ${row.colorClass}`} aria-hidden="true" />
                  <span className="min-w-0 break-words"><span className="g-num text-g-muted">Z{row.zone}</span> {row.name}</span>
                </span>
                <span className="g-num t-body text-g-text-2" dir="ltr">{row.range}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="g-small g-muted m-0">{loading ? t('Loading training zones...') : t('Add your max HR, resting HR or LTHR to see your five training zones.')}</p>
      )}
      <CardFooter className={ME_FOOTER}><CardHeaderAction onClick={onEdit} data-testid="me-edit-zones">{t('Edit heart-rate details')}</CardHeaderAction></CardFooter>
    </GlassCard>
  );
}

const LANGUAGES: ReadonlyArray<{ lang: Lang; label: string }> = [
  { lang: 'he', label: 'עברית' },
  { lang: 'en', label: 'English' },
];

/** Language as a settings row: the current language as plain value text (like Units) and a sheet to choose. */
export function MeLanguageRow({ rowClass = meRowClass }: { rowClass?: string } = {}) {
  const { lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const current = LANGUAGES.find((item) => item.lang === lang) ?? LANGUAGES[0];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${rowClass} cursor-pointer border-0 bg-transparent p-0 text-g-text hover:text-g-accent`} data-testid="me-language-row">
        <Languages className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">{t('Language')}</span>
        <span className="g-small g-sub shrink-0" lang={current.lang}>{current.label}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title={t('Language')} size="sm" data-testid="me-language-sheet">
        <ul className="g-list m-0 flex list-none flex-col p-0" role="radiogroup" aria-label={t('Language')}>
          {LANGUAGES.map((item) => (
            <li key={item.lang}>
              <button
                type="button"
                role="radio"
                aria-checked={item.lang === lang}
                lang={item.lang}
                onClick={() => { setLang(item.lang); setOpen(false); }}
                className={`${meRowClass} cursor-pointer border-0 bg-transparent p-0 text-[16px] text-g-text hover:text-g-accent`}
              >
                <span className="min-w-0 flex-1">{item.label}</span>
                {item.lang === lang ? <Check className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </>
  );
}

export function MeAccountCard({
  onSignOut,
  showGarmin = false,
  healthDeclaration,
}: {
  onSignOut: () => void;
  showGarmin?: boolean;
  /** Athletes: the health declaration row, with its status when known. */
  healthDeclaration?: { status?: string | null };
}) {
  return (
    <CollapsibleCard cardId="me-account" storageId="me.account" title={t('Account')}>
      <div className="g-list flex min-w-0 flex-col">
        {showGarmin ? <GarminSettingsCard /> : null}
        <div className={`${meRowClass} text-g-text`}>
          <Ruler className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Units')}</span>
          <span className="g-small g-sub shrink-0">{t('Kilometres · min/km')}</span>
        </div>
        <MeLanguageRow />
        {healthDeclaration ? (
          <Link to={HEALTH_DECLARATION_PATH} state={withBackNavigation({}, { to: '/me', label: t('You') })} className={`${meRowClass} text-g-text hover:text-g-accent`} data-testid="me-health-declaration-row">
            <HeartPulse className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Health declaration')}</span>
            {healthDeclaration.status ? <span className="g-small g-sub shrink-0" data-testid="me-health-declaration-status">{athleteStatusLabel(healthDeclaration.status)}</span> : null}
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </Link>
        ) : null}
        <Link to="/change-password" className={`${meRowClass} text-g-text hover:text-g-accent`}>
          <KeyRound className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Change password')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
        <Link to="/terms" className={`${meRowClass} text-g-text hover:text-g-accent`}>
          <FileText className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Terms of Service')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
        <Link to="/privacy" className={`${meRowClass} text-g-text hover:text-g-accent`}>
          <ShieldCheck className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Privacy Policy')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
        <button type="button" onClick={onSignOut} className={`${meRowClass} cursor-pointer border-0 bg-transparent text-[var(--g-missed)] hover:text-[var(--g-negative)]`}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Sign out')}</span>
        </button>
      </div>
    </CollapsibleCard>
  );
}

/**
 * Accounts signed in on this device (e.g. an athlete account and a coach account): one tap switches,
 * no password while that account's sign-in lasts. "Sign out" removes only the current account.
 */
export function MeAccountsCard({ currentEmail, onSwitch, onAdd }: { currentEmail?: string; onSwitch: (email: string) => boolean; onAdd: (email?: string) => void }) {
  const [accounts] = useState(() => listSavedAccounts());
  return (
    <CollapsibleCard
      cardId="me-accounts"
      storageId="me.accounts"
      title={t('Accounts on this device')}
      description={t('Switch between your accounts without a password. Sign out removes an account from this device.')}
    >
      <SavedAccountsList
        accounts={accounts}
        currentEmail={currentEmail}
        onPick={(account) => { if (!onSwitch(account.email)) onAdd(account.email); }}
        onAdd={() => onAdd()}
      />
    </CollapsibleCard>
  );
}

/**
 * Coach "You" settings: language, accounts on this device (a sheet) and password; then terms and privacy; then
 * system management (global owner only) and sign out on its own row. No Units row: a coach has nothing to set there.
 */
export function MeCoachSettings({
  rowClass,
  showAccounts,
  currentEmail,
  onSwitch,
  onAdd,
  showOwner,
  onSignOut,
}: {
  rowClass: string;
  showAccounts: boolean;
  currentEmail?: string;
  onSwitch: (email: string) => boolean;
  onAdd: (email?: string) => void;
  showOwner: boolean;
  onSignOut: () => void;
}) {
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [accounts] = useState(() => listSavedAccounts());
  return (
    <>
      <GlassCard as="section" padding="sm" aria-label={t('Settings')} className="g-list flex min-w-0 flex-col" data-testid="me-coach-settings">
        <MeLanguageRow rowClass={rowClass} />
        {showAccounts ? (
          <button type="button" onClick={() => setAccountsOpen(true)} className={`${rowClass} cursor-pointer border-0 bg-transparent p-0 text-g-text hover:text-g-accent`} data-testid="me-accounts-row">
            <UserRoundCog className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Accounts on this device')}</span>
            {accounts.length > 0 ? <span className="g-small g-sub g-num shrink-0">{accounts.length}</span> : null}
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </button>
        ) : null}
        <Link to="/change-password" className={`${rowClass} text-g-text hover:text-g-accent`}>
          <KeyRound className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Change password')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
      </GlassCard>
      <GlassCard as="section" padding="sm" aria-label={t('Terms of Service')} className="g-list flex min-w-0 flex-col">
        <Link to="/terms" className={`${rowClass} text-g-text hover:text-g-accent`}>
          <FileText className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Terms of Service')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
        <Link to="/privacy" className={`${rowClass} text-g-text hover:text-g-accent`}>
          <ShieldCheck className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Privacy Policy')}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
        </Link>
      </GlassCard>
      {showOwner ? (
        <GlassCard padding="sm">
          <Link to="/owner" className={`${rowClass} text-g-text hover:text-g-accent`} data-testid="me-owner-row">
            <Shield className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('System management')}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </Link>
        </GlassCard>
      ) : null}
      <GlassCard padding="sm">
        <button type="button" onClick={onSignOut} className={`${rowClass} cursor-pointer border-0 bg-transparent p-0 text-[var(--g-missed)] hover:text-[var(--g-negative)]`} data-testid="me-sign-out-row">
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Sign out')}</span>
        </button>
      </GlassCard>
      {showAccounts ? (
        <BottomSheet
          open={accountsOpen}
          onOpenChange={setAccountsOpen}
          title={t('Accounts on this device')}
          description={t('Switch between your accounts without a password. Sign out removes an account from this device.')}
          data-testid="me-accounts-sheet"
        >
          <SavedAccountsList
            accounts={accounts}
            currentEmail={currentEmail}
            onPick={(account) => { setAccountsOpen(false); if (!onSwitch(account.email)) onAdd(account.email); }}
            onAdd={() => { setAccountsOpen(false); onAdd(); }}
          />
        </BottomSheet>
      ) : null}
    </>
  );
}
