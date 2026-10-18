import { useState, type ReactNode } from 'react';
import { BellRing, ChevronRight, FileText, Footprints, KeyRound, Languages, LogOut, Ruler, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { CollapsibleCard, GlassAvatar, GlassCard, ToneBadge } from '../glass';
import { LanguageToggle } from '../../i18n/LanguageToggle';
import { t } from '../../i18n/i18n.ts';
import type { AthleteTrainingProfileDto, MyProfileDto } from '../../api/contracts';
import { mapPaceTableForDisplay, mapZonesForDisplay, describeZoneMethod } from '../../utils/trainingProfile';
import { personalRecordApprovalLabel } from '../../utils/athleteMetrics';
import {
  buildPersonalBestTiles,
  deriveTrainingPaces,
  hasDerivedPaces,
  hasUnseenWhatsNew,
  joinLabels,
  markWhatsNewSeen,
  runnerSectionTitle,
} from '../../utils/me';
import { usePrimaryNav } from '../shell/usePrimaryNav';
import { meRowClass } from './GarminSettingsCard';

const editButtonClass = 'g-btn g-btn-sm';

/** Section header: a title and, at the end, a quiet action (עריכה, + יעד). */
function SectionHead({ id, title, action }: { id: string; title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <h2 id={id} className="g-label m-0 min-w-0 break-words">{title}</h2>
      {action}
    </div>
  );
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
  const meta = [roleLabel, clubName].filter(Boolean).join(' · ');
  return (
    <GlassCard as="section" padding="md" aria-label={t('My details')} data-testid="me-identity">
      <div className="flex min-w-0 items-center gap-4">
        <GlassAvatar name={name} email={email} imageUrl={imageUrl} size="lg" className="h-14 w-14 shrink-0 text-[20px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="g-h3 m-0 break-words">{name}</p>
          {meta ? <p className="g-small g-sub m-0 break-words">{meta}</p> : null}
          <p className="g-small g-muted m-0 break-all" dir="ltr" style={{ textAlign: 'start' }}>
            {email}
            {age != null ? <span dir="rtl"> · {t('Age {age}', { age })}</span> : null}
          </p>
        </div>
        {onEdit ? (
          <button type="button" className={`${editButtonClass} shrink-0`} onClick={onEdit} data-testid="me-edit-identity">
            {t('Edit')}
          </button>
        ) : null}
      </div>
    </GlassCard>
  );
}

// ---- The runner section: personal bests (input), threshold pace and training paces (result) ----

export function MeRunnerCard({
  profile,
  training,
  trainingLoading,
  onEdit,
}: {
  profile: MyProfileDto;
  training: AthleteTrainingProfileDto | null;
  trainingLoading: boolean;
  onEdit: () => void;
}) {
  const tiles = buildPersonalBestTiles(profile.personalRecords, profile.personalBests);
  const paces = deriveTrainingPaces(profile.base10kPaceSeconds, training);
  const allPaces = mapPaceTableForDisplay(training);
  const anyBest = tiles.some((tile) => tile.time);
  const title = runnerSectionTitle(profile.gender);

  return (
    <GlassCard as="section" padding="md" aria-labelledby="me-runner-title" className="flex min-w-0 flex-col gap-4" data-testid="me-runner">
      <SectionHead
        id="me-runner-title"
        title={title}
        action={<button type="button" className={editButtonClass} onClick={onEdit} data-testid="me-edit-runner">{t('Edit')}</button>}
      />

      <div>
        <h3 className="g-small g-sub m-0 mb-2 inline-flex items-center gap-1.5">
          <Trophy aria-hidden="true" className="h-3.5 w-3.5 text-partial" />
          {t('Personal bests')}
        </h3>
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4" data-testid="me-bests">
          {tiles.map((tile) => (
            <li key={tile.key} className="g-tile flex min-w-0 flex-col gap-0.5 p-3" data-empty={tile.time ? undefined : 'true'}>
              <span className="g-label">{tile.label}</span>
              <span dir="ltr" className={`g-num text-start text-[20px] font-semibold leading-tight ${tile.time ? 'text-g-text' : 'text-g-muted'}`}>{tile.time || '—'}</span>
              <span className="g-small g-muted">{tile.time ? (tile.date || t('No date')) : t('Not set')}</span>
              {tile.status ? <ToneBadge tone={tile.status === 'rejected' ? 'missed' : 'neutral'} plain>{personalRecordApprovalLabel(tile.status)}</ToneBadge> : null}
            </li>
          ))}
        </ul>
        {!anyBest ? <p className="g-small g-muted m-0 mt-2">{t('Add a personal best with its date to get your training paces.')}</p> : null}
      </div>

      <div className="g-tile flex min-w-0 flex-col gap-2 p-3" data-testid="me-paces">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="g-small g-sub">{t('Threshold pace')}</span>
          <span className="g-num" dir="ltr">
            <span className="text-[22px] font-semibold text-g-text">{paces.threshold || '—'}</span>
            {paces.threshold ? <span className="g-small g-muted"> {t('/km')}</span> : null}
          </span>
        </div>
        {hasDerivedPaces(paces) ? (
          <dl className="m-0 grid grid-cols-3 gap-2" data-testid="me-derived-paces">
            {([['Easy', paces.easy], ['Medium', paces.medium], ['Fast', paces.fast]] as const).map(([label, value]) => (
              <div key={label} className="flex min-w-0 flex-col gap-0.5">
                <dt className="g-small g-muted">{t(label)}</dt>
                <dd dir="ltr" className="g-num m-0 text-start text-[16px] font-semibold text-g-text">{value || '—'}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="g-small g-muted m-0">
            {trainingLoading ? t('Loading training zones...') : t('Your training paces appear once you add a personal best or a threshold pace.')}
          </p>
        )}
        {allPaces.length > 0 ? (
          <details className="min-w-0">
            <summary className="g-small inline-flex min-h-11 cursor-pointer items-center text-g-accent">{t('All training paces')}</summary>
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

      <p className="g-small g-muted m-0">{t('Personal bests with a date are the input. The threshold pace and training paces are worked out from them.')}</p>
    </GlassCard>
  );
}

// ---- Collapsed rows ----

export function MeZonesCard({ training, loading, onEdit }: { training: AthleteTrainingProfileDto | null; loading: boolean; onEdit: () => void }) {
  const rows = mapZonesForDisplay(training);
  const maxHrUsed = training?.zones?.maxHrUsed;
  return (
    <CollapsibleCard
      cardId="me-zones"
      storageId="me.zones"
      title={t('Heart-rate zones')}
      description={rows.length ? describeZoneMethod(training?.zones?.method) : undefined}
    >
      {rows.length > 0 ? (
        <>
          {typeof maxHrUsed === 'number' ? <p className="g-small g-muted m-0">{t('Based on max HR {value} bpm', { value: maxHrUsed })}</p> : null}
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
      <button type="button" className={`${editButtonClass} self-start`} onClick={onEdit}>{t('Edit heart-rate details')}</button>
    </CollapsibleCard>
  );
}

export function MeAppCard() {
  return (
    <CollapsibleCard cardId="me-app" storageId="me.app" title={t('App and display')}>
      <div className="g-list flex min-w-0 flex-col">
        <div className={`${meRowClass} text-g-text`}>
          <Ruler className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Units')}</span>
          <span className="g-small g-sub shrink-0">{t('Kilometres · min/km')}</span>
        </div>
        <div className={`${meRowClass} text-g-text`}>
          <Languages className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t('Language')}</span>
          <LanguageToggle className="shrink-0" />
        </div>
      </div>
    </CollapsibleCard>
  );
}

export function MeAccountCard({ onSignOut }: { onSignOut: () => void }) {
  return (
    <CollapsibleCard cardId="me-account" storageId="me.account" title={t('Account')}>
      <div className="g-list flex min-w-0 flex-col">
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

// ---- What's new and guide ----

function GuideBlock({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h4 className="g-small m-0 inline-flex items-center gap-2 font-semibold text-g-text">
        <span aria-hidden="true" className="text-g-accent [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        {title}
      </h4>
      {children}
    </section>
  );
}

export function MeGuideCard({ isAthlete }: { isAthlete: boolean }) {
  const nav = usePrimaryNav();
  const [unseen, setUnseen] = useState(() => hasUnseenWhatsNew());
  const labels = nav.map((item) => item.label);
  const navSentence = t('Along the bottom of the screen (and the side on a computer): {places}. Your profile and settings moved into You.', { places: joinLabels(labels) });

  return (
    <CollapsibleCard
      cardId="me-guide"
      storageId="me.guide"
      title={(
        <span className="inline-flex flex-wrap items-center gap-2">
          {t("What's new and guide")}
          {unseen ? <ToneBadge tone="brand">{t('New')}</ToneBadge> : null}
        </span>
      )}
      onToggle={(open) => {
        if (open) {
          markWhatsNewSeen();
          setUnseen(false);
        }
      }}
    >
      <div className="flex min-w-0 flex-col gap-4" data-testid="me-guide">
        <GuideBlock icon={<Footprints />} title={t('The new navigation')}>
          <p className="g-small g-sub m-0">{navSentence}</p>
        </GuideBlock>

        <GuideBlock icon={<BellRing />} title={t('How to turn on notifications')}>
          <ol className="g-small g-sub m-0 flex list-decimal flex-col gap-1 ps-5">
            <li>{t('On an iPhone, first add the app to the home screen (Share, then Add to Home Screen) and open it from there.')}</li>
            <li>{t('Open You, then Phone notifications, and press Turn on notifications.')}</li>
            <li>{t('Allow the request from your device, then choose what to be told about.')}</li>
          </ol>
          <a href="#settings-notifications" className="g-btn g-btn-sm self-start">{t('Go to notifications')}</a>
        </GuideBlock>

        <GuideBlock icon={<Sparkles />} title={t('New capabilities')}>
          <ul className="g-small g-sub m-0 flex list-disc flex-col gap-1 ps-5">
            {(isAthlete
              ? [
                t('Several goals by date, each with a priority A, B or C, a race distance and a target time.'),
                t('Personal bests with a date. The threshold pace and the easy, medium and fast paces are worked out from them.'),
                t('The calendar holds the week and the month in one place.'),
                t('A run shows what was planned and what you did together, and you can talk with your coach on each workout.'),
              ]
              : [
                t('Profile and settings are one screen: You.'),
                t('The calendar holds the week and the month in one place.'),
                t('Phone notifications can be turned on from You.'),
              ]).map((line) => <li key={line}>{line}</li>)}
          </ul>
        </GuideBlock>
      </div>
    </CollapsibleCard>
  );
}
