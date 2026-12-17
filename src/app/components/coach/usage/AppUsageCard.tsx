import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { fetchCoachPageViews, type CoachPageViewAbsent, type CoachPageViewRow, type CoachPageViews } from '../../../api/page-views';
import { ltr, t, tn } from '../../../i18n/i18n.ts';
import { shortDate } from '../../../utils/raceForecast';
import { pageViewLabel, pageViewReach } from '../../../utils/pageViews';
import { BottomSheet, CardChevron, GlassSkeleton } from '../../glass';

/** The card on Today always shows this window; the panel can change it. */
const CARD_DAYS = 30;
const PERIODS = [7, 30, 90] as const;
/** The card shows the most opened screens; the panel shows all of them. */
const CARD_ROWS = 4;

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: CoachPageViews };

function useUsage(days: number, enabled: boolean): Load {
  const [state, setState] = useState<Load>({ status: 'loading' });
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    setState({ status: 'loading' });
    fetchCoachPageViews(days)
      .then((data) => { if (!cancelled) setState({ status: 'ready', data }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [days, enabled]);
  return state;
}

const rowKey = (row: CoachPageViewRow) => `${row.page}|${row.item}`;
const opensText = (count: number) => tn(count, '{count} opens', '{count} opens');
const reachText = (row: CoachPageViewRow, total: number) =>
  t('{opened} of {total} athletes', { opened: row.athletes.length, total: Math.max(total, row.athletes.length) });

/** One screen: its name and opens, then a bar of how much of the club opened it, labelled in words. */
function UsageLine({ row, athleteCount }: { row: CoachPageViewRow; athleteCount: number }) {
  const reach = pageViewReach(row, athleteCount);
  return (
    <span className="g-usage-line">
      <span className="g-usage-name t-body font-semibold text-g-text">{pageViewLabel(row)}</span>
      <span className="g-usage-opens g-small g-num text-g-text-2">{opensText(row.opens)}</span>
      <span className="g-cm-meter g-usage-meter" aria-hidden="true"><span style={{ width: `${Math.round(reach * 100)}%` }} /></span>
      <span className="g-usage-reach g-small g-muted g-num">{reachText(row, athleteCount)}</span>
    </span>
  );
}

/** Who did not open: the label with how many, then the names, which wrap only after a comma. */
function AbsentNames({ label, athletes, testId }: { label: string; athletes: CoachPageViewAbsent[]; testId: string }) {
  return (
    <div className="g-usage-absent flex min-w-0 flex-col gap-1" data-testid={testId}>
      <span className="g-small g-muted">{label}</span>
      <span className="g-usage-absent-names g-small text-g-text">
        {athletes.map((athlete) => <span key={athlete.athleteId}>{athlete.name}</span>)}
      </span>
    </div>
  );
}

function EmptyNote() {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="g-small text-g-text-2">{t('No screen was opened in this period')}</span>
      <span className="g-small g-muted">{t('Counting starts once this version reaches the athletes')}</span>
    </div>
  );
}

/**
 * Today: how much the athletes use each screen. The whole card opens the panel (a bottom sheet on a phone,
 * a side panel on a desktop) with every screen, a period switch, and who opened each one.
 */
export function AppUsageCard() {
  const [open, setOpen] = useState(false);
  const usage = useUsage(CARD_DAYS, true);

  if (usage.status === 'loading') return <GlassSkeleton height={168} style={{ borderRadius: 'var(--g-card-radius)' }} />;
  // The card is extra information: when it cannot load, Today stays as it is.
  if (usage.status === 'error') return null;

  const { data } = usage;
  return (
    <>
      <button
        type="button"
        className="g-glass g-card g-usage-card flex w-full min-w-0 flex-col gap-3 text-start"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-section="app-usage"
      >
        {/* In a narrow column the period drops under the title; neither one breaks in the middle. */}
        <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="g-label whitespace-nowrap">{t('App usage')}</span>
            <CardChevron />
          </span>
          <span className="g-small g-muted whitespace-nowrap">{t('Last {count} days', { count: data.days })}</span>
        </span>
        {data.pages.length > 0 ? (
          <span className="flex min-w-0 flex-col gap-3">
            {data.pages.slice(0, CARD_ROWS).map((row) => <UsageLine key={rowKey(row)} row={row} athleteCount={data.athleteCount} />)}
            {/* The names are in the panel; the card only says how many did not open the app at all. */}
            {data.notOpenedApp?.length ? (
              <span className="g-small text-g-text-2" data-testid="app-usage-absent-count">
                {t('Did not open the app · {count}', { count: data.notOpenedApp.length })}
              </span>
            ) : null}
          </span>
        ) : <EmptyNote />}
      </button>
      <AppUsageSheet open={open} onOpenChange={setOpen} />
    </>
  );
}

function AppUsageSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [days, setDays] = useState<number>(CARD_DAYS);
  const [expanded, setExpanded] = useState<string | null>(null);
  const usage = useUsage(days, open);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      side
      size="lg"
      title={t('App usage')}
      description={t('Which screens your athletes open')}
      data-testid="app-usage-sheet"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('Period')}>
          {PERIODS.map((period) => (
            <button key={period} type="button" className="g-chip g-chip-sm g-glass" aria-pressed={days === period} onClick={() => setDays(period)}>
              {tn(period, '{count} day', '{count} days')}
            </button>
          ))}
        </div>

        {usage.status === 'loading' ? (
          <GlassSkeleton height={220} style={{ borderRadius: 'var(--g-card-radius)' }} />
        ) : usage.status === 'error' ? (
          <p className="g-small text-partial m-0" role="alert">{t('Could not load the usage numbers')}</p>
        ) : usage.data.pages.length === 0 ? (
          <EmptyNote />
        ) : (
          <>
          {usage.data.notOpenedApp?.length ? (
            <div className="g-glass g-card g-usage-item g-usage-absent-card min-w-0">
              <AbsentNames
                label={t('Did not open the app · {count}', { count: usage.data.notOpenedApp.length })}
                athletes={usage.data.notOpenedApp}
                testId="app-usage-absent-app"
              />
            </div>
          ) : null}
          <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0" aria-label={t('All screens')}>
            {usage.data.pages.map((row) => {
              const key = rowKey(row);
              const isOpen = expanded === key;
              return (
                <li key={key} className="g-glass g-card g-usage-item min-w-0" data-testid="app-usage-row" data-page={row.page}>
                  <button type="button" className="g-usage-toggle" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : key)}>
                    <UsageLine row={row} athleteCount={usage.data.athleteCount} />
                    <ChevronDown aria-hidden="true" className="g-usage-caret h-4 w-4 shrink-0 text-g-muted" />
                  </button>
                  {isOpen ? (
                    <ul className="g-usage-athletes m-0 list-none p-0">
                      {row.athletes.map((athlete) => (
                        <li key={athlete.athleteId}>
                          <span className="g-small text-g-text">{athlete.name}</span>
                          <span className="g-small g-muted g-num">
                            {opensText(athlete.opens)} · {t('Last opened {date}', { date: ltr(shortDate(athlete.lastOpenedOn)) })}
                          </span>
                        </li>
                      ))}
                      {row.notOpened?.length ? (
                        <li>
                          <AbsentNames
                            label={t('Did not open · {count}', { count: row.notOpened.length })}
                            athletes={row.notOpened}
                            testId="app-usage-absent"
                          />
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
