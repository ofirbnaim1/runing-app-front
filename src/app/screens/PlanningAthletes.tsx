import { AppSelect } from '../components/glass';
import { cloneElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import axios from 'axios';
import { t, tk, tn } from '../i18n/i18n.ts';
import { FixedLayer } from '../components/shell/FixedLayer';
import { ArrowDown, ArrowDownUp, ArrowUp, CalendarPlus, LayoutGrid, List, Plus, Search, SlidersHorizontal, SquareCheck, UserRound, Users, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { HealthDeclarationChip } from '../components/health/HealthDeclarationChip';
import { fetchHealthDeclarationStatuses, type HealthDeclarationStatus } from '../api/health-declaration';
import { ProfileImageCropper } from '../components/me/ProfileImageCropper';
import type { CroppedProfileImage } from '../components/me/ProfileImageCropper';
import { validatePickedImage } from '../utils/profileImage';
import { AthleteProfileEditorSections, type AthleteProfileEditorValues } from '../components/profile/AthleteProfileEditorSections';
import { AthleteActionsMenu, PaymentDotMark, ReasonChipLink, type AthleteMenuAction } from '../components/coach/AthleteRosterParts';
import { NewAthleteSheet, type CreatedAthleteSummary, type NewAthleteStep } from '../components/coach/NewAthleteSheet';
import { GenderField } from '../components/me/GenderField';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { AthleteForecastSheet } from '../components/coach/race-forecast/AthleteForecastSheet';
import { CalendarEventDialog } from '../components/calendar-events/CalendarEventDialog';
import { formatDuration } from '../components/coach-board/race-plan.ts';
import { WeekProposalRow } from '../components/coach-board/WeekProposalCard';
import { birthdayAgeToday } from '../components/birthday/birthday.ts';
import { PushBell, PushStatusChip } from '../components/coach/PushBell';
import { fetchAthletePushStatuses } from '../api/notifications';
import type { CoachAthletePushStatusDto } from '../api/contracts';
import { AthletePeek, AthleteStatusNotes, AthleteStatusSheet, AthleteTilesSkeleton, AthleteTilesView, AvatarWithBadge, type AthletesMobileView, type TileItem } from '../components/coach/AthletesMobile';
import { sendGarminReminder } from '../components/coach/garminReminder';
import { buildRing, groupTiles, type RingState } from '../utils/athleteTiles.ts';
import { PlanningGroupsPanel } from './PlanningGroups';
import { PlanningPaymentsPanel } from './PlanningPayments';
import { PlanningHealthDeclarationsPanel } from './PlanningHealthDeclarations';
import { GLOSSARY } from '../copy/glossary';
import { fetchPaymentsMonth } from '../api/payments';
import { currentMonth } from '../utils/payments.ts';
import {
  DEFAULT_ROSTER_COLUMNS,
  ROSTER_COLUMNS_STORAGE_KEY,
  describeNearestGoal,
  describeNextWorkout,
  rosterReasonFlags,
  formatWeekKm,
  parseRosterColumns,
  paymentStatusByAthlete,
  resolveAthletesTab,
  toggleRosterColumn,
  type AthletesTab,
  type RosterColumnId,
} from '../utils/athletesScreen.ts';
import { WeekNavigator } from '../components/coach/WeekNavigator';
import { WeekStrip } from '../components/coach/WeekStrip';
import { buildAssignFlowPath } from '../components/planning/assign-athlete-link';
import {
  createAthleteProfileImageUploadUrl,
  createPlanningAthlete,
  deletePlanningAthlete,
  getCoachRoster,
  getPlanningAthletes,
  getPlanningGroups,
  updatePlanningAthlete,
  updatePlanningGroup,
} from '../api/coach';
import type { Athlete, AthleteGroup, AthletePersonalBests, CoachRosterGroup, CoachRosterResponse, CreatePlanningAthleteRequest } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { buildApiUrl, toApiError } from '../api/client';
import {
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
  ToneBadge,
} from '../components/glass';
import type { Gender } from '../api/contracts';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { PLAN_SCORE_TEXT_CLASS, PlanScoresInline } from '../components/PlanScores';
import { isAthleteGarminLinked } from '../utils/athleteDelete';
import { buildPlanScores, type PlanScores } from '../utils/planScores';
import { getConversationLink } from '../utils/needsAttention';
import { buildWeekStrip } from '../utils/weekStrip';
import {
  describeAddToGroupPreview,
  describeAddToGroupResult,
  describeSelectedCount,
  planAddToGroup,
  pruneSelected,
  setVisibleSelected,
  toggleSelected,
  visibleSelectionState,
} from '../utils/rosterSelection';
import { COACH_ROSTER_ORIGIN, resolveBackNavigation, withBackNavigation, type BackNavigationTarget } from '../navigation/backNavigation';
import { previousEntryFor, readTrail, resolveBackAction } from '../navigation/historyTrail';
import type { LadderRungKey } from '../utils/raceForecast.ts';
import {
  DEFAULT_ROSTER_SORT,
  buildRosterRows,
  defaultSortDirection,
  describeAttentionReason,
  describeGarminStatus,
  filterRosterRows,
  formatLastRun,
  getWeekStart,
  isEndpointUnavailable,
  ROSTER_SORT_OPTIONS,
  sortRosterRows,
  toLocalIsoDay,
  type RosterRow,
  type RosterSortKey,
  type RosterView,
  type SortDirection,
} from '../utils/coachGlass';
import { REQUIRED_ATHLETE_FIELDS, findMissingRequired, type IdentityFieldErrors } from '../utils/athleteFormValidation';

type AthleteFormState = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  base10kPaceSeconds: string;
  maxHr: string;
  fiveKm: string;
  tenKm: string;
  fifteenKm: string;
  halfMarathon: string;
  marathon: string;
  fiveKmDate: string;
  tenKmDate: string;
  fifteenKmDate: string;
  halfMarathonDate: string;
  marathonDate: string;
  profileImageDataUrl: string;
  gender: Gender;
};

type ActionErrorDialogState = {
  open: boolean;
  title: string;
  message: string;
};

type PbFieldKey = 'fiveKm' | 'tenKm' | 'fifteenKm' | 'halfMarathon' | 'marathon';

type PbFieldErrors = Partial<Record<PbFieldKey, string>>;
type LoadAthletesOptions = {
  surfaceError?: boolean;
  showLoading?: boolean;
  clearDataOnError?: boolean;
};


function toAbsoluteUrl(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';

  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) {
    return normalized;
  }

  return buildApiUrl(normalized);
}

function extractObjectKey(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';
  if (normalized.startsWith('clubs/') || normalized.startsWith('coach-athletes/')) {
    return normalized;
  }

  try {
    const resolved = new URL(normalized, window.location.origin);
    const objectKey = resolved.searchParams.get('objectKey');
    if (objectKey) return objectKey.trim();
    if (resolved.hostname.includes('.amazonaws.com') && resolved.pathname.length > 1) {
      return decodeURIComponent(resolved.pathname.replace(/^\/+/, '').trim());
    }
    return '';
  } catch {
    return '';
  }
}

function resolveProfileImageUrl(rawUrl: string) {
  const normalized = rawUrl.trim();
  if (!normalized) return '';
  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) return normalized;
  return toAbsoluteUrl(normalized);
}

function emptyForm(): AthleteFormState {
  return {
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    workplaceName: '',
    base10kPaceSeconds: '',
    maxHr: '',
    fiveKm: '',
    tenKm: '',
    fifteenKm: '',
    halfMarathon: '',
    marathon: '',
    fiveKmDate: '',
    tenKmDate: '',
    fifteenKmDate: '',
    halfMarathonDate: '',
    marathonDate: '',
    profileImageDataUrl: '',
    gender: '',
  };
}

function toText(value: number | null | undefined) {
  return value == null ? '' : String(value);
}

function formatSecondsToHHMMSS(seconds: number | null | undefined) {
  if (seconds == null || seconds < 0) return '';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

/** `fieldLabel` is an English key (use tk()): it is translated inside the message. */
function pbFormatMessage(fieldLabel: string) {
  return t('{label}: Use HH:MM:SS format.', { label: t(fieldLabel) });
}

function parseTimeToSeconds(value: string, fieldLabel: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;

  const parts = normalized.split(':');
  if (parts.length !== 3 || !parts.every((part) => /^\d+$/.test(part))) {
    throw new Error(pbFormatMessage(fieldLabel));
  }

  const [hoursText, minutesText, secondsText] = parts;
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  const seconds = Number(secondsText);
  if (minutes > 59 || seconds > 59) {
    throw new Error(pbFormatMessage(fieldLabel));
  }

  return (hours * 3600) + (minutes * 60) + seconds;
}

function toNullableInt(value: string, fieldLabel: string) {
  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(t('{label} must be a non-negative whole number.', { label: t(fieldLabel) }));
  }

  return parsed;
}

function toFormState(athlete: Athlete): AthleteFormState {
  return {
    firstName: athlete.firstName,
    lastName: athlete.lastName,
    email: athlete.email,
    phone: athlete.phone,
    address: athlete.address,
    workplaceName: athlete.workplaceName,
    base10kPaceSeconds: toText(athlete.base10kPaceSeconds),
    maxHr: toText(athlete.maxHr),
    fiveKm: formatSecondsToHHMMSS(athlete.personalBests.fiveKm),
    tenKm: formatSecondsToHHMMSS(athlete.personalBests.tenKm),
    fifteenKm: formatSecondsToHHMMSS(athlete.personalBests.fifteenKm),
    halfMarathon: formatSecondsToHHMMSS(athlete.personalBests.halfMarathon),
    marathon: formatSecondsToHHMMSS(athlete.personalBests.marathon),
    fiveKmDate: athlete.personalRecords?.fiveKm?.date ?? '',
    tenKmDate: athlete.personalRecords?.tenKm?.date ?? '',
    fifteenKmDate: athlete.personalRecords?.fifteenKm?.date ?? '',
    halfMarathonDate: athlete.personalRecords?.halfMarathon?.date ?? '',
    marathonDate: athlete.personalRecords?.marathon?.date ?? '',
    profileImageDataUrl: resolveProfileImageUrl(athlete.profileImageUrl ?? ''),
    gender: athlete.gender === 'male' || athlete.gender === 'female' ? athlete.gender : '',
  };
}

type RosterState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachRosterResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

// Back to this screen as it was left: the same tab, filters and (when one was open) the same athlete's peek.
const rosterBack = (search = '') => ({ to: search ? `/planning/athletes?${search}` : '/planning/athletes', label: t('Athletes') });

/** The open peek lives in the link (`?peek=<athleteId>`), so a page opened from it comes back to it. */
const PEEK_PARAM = 'peek';
/** The open forecast: `?forecast=<athleteId>&fkm=<distance>&frung=<rung>`. */
const FORECAST_PARAM = 'forecast';
const FORECAST_KM_PARAM = 'fkm';
const FORECAST_RUNG_PARAM = 'frung';

function athleteViewPath(athleteId: string) {
  return `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
}

function RosterWeek({ row }: { row: RosterRow }) {
  if (!row.hasStats) return <span className="g-small g-muted">—</span>;
  const distance = row.weekDistanceKm ?? 0;
  if (row.weekTargetKm !== null && row.weekTargetKm > 0) {
    return (
      <span className="g-num whitespace-nowrap text-g-text" aria-label={t('{distance} of {target} kilometres in the week', { distance: distance.toFixed(1), target: row.weekTargetKm.toFixed(0) })}>
        {formatWeekKm(distance, row.weekTargetKm)}
      </span>
    );
  }
  return <span className="g-small g-num">{distance.toFixed(1)} {t('km')} <span className="g-muted">· {t('no goal')}</span></span>;
}

// Adherence (done of due) and execution (on target) stay two numbers. An older roster without
// weekAdherence falls back to done + missed; a null rate with nothing due hides adherence.
function rosterScores(row: RosterRow): PlanScores {
  return buildPlanScores({
    doneCount: row.doneCount,
    dueCount: row.dueCount,
    missedCount: row.missedCount,
    adherenceRate: row.weekAdherence ?? undefined,
    executionScore: row.weekCompliance,
  });
}

function groupScores(group: CoachRosterGroup): PlanScores {
  return buildPlanScores({
    doneCount: group.doneCount,
    dueCount: group.dueCount,
    missedCount: group.missedCount,
    adherenceRate: group.adherence,
    executionScore: group.compliance,
  });
}

function RosterAdherence({ row }: { row: RosterRow }) {
  const adherence = rosterScores(row).adherence;
  if (!adherence) return <span className="g-muted">—</span>;
  return <span className={`g-num ${PLAN_SCORE_TEXT_CLASS[adherence.tone]}`} aria-label={adherence.ariaLabel}>{adherence.value}</span>;
}

function RosterExecution({ row }: { row: RosterRow }) {
  const execution = rosterScores(row).execution;
  if (!execution) return <span className="g-muted">—</span>;
  return <span className={`g-num ${PLAN_SCORE_TEXT_CLASS[execution.tone]}`} aria-label={execution.ariaLabel}>{execution.value}</span>;
}

function RosterGarmin({ row }: { row: RosterRow }) {
  const badge = describeGarminStatus(row.garminStatus);
  return badge ? <ToneBadge tone={badge.tone}>{badge.label}</ToneBadge> : <span className="g-muted">—</span>;
}

// B6: the week's days as shapes (done, partial, missed, planned, unplanned run, rest).
function RosterWeekStrip({ row, todayIso }: { row: RosterRow; todayIso: string }) {
  return <WeekStrip days={buildWeekStrip(row.weekDays, todayIso)} name={row.name} doneCheck />;
}

// "השבוע" on the computer (2026-11-08): "10 / 15 ק"מ" over the 7 days (✓ done, ✕ missed); no ring, no bar. The phone keeps its ring.
function RosterWeekCell({ row, ring, todayIso }: { row: RosterRow; ring: RingState | undefined; todayIso: string }) {
  if (!row.hasStats || !ring) return <RosterWeek row={row} />;
  return (
    // 2026-11-23 desktop redesign: the km and the days side by side, so a row is one line high.
    <div className="flex min-w-0 items-center gap-4" data-testid="roster-week-cell">
      <span className="g-num whitespace-nowrap text-g-text" dir="auto">
        {/* "11 / 15" isolated left-to-right, or the Hebrew line flips it to "15 / 11" (2026-12-09). */}
        {ring.target !== null ? (
          <>
            <bdi dir="ltr"><b className="font-semibold">{ring.unit === 'minutes' ? Math.round(ring.done) : ring.valueText}</b><span className="g-sub">{` / ${ring.targetShort.slice(1)}`}</span></bdi>
            {' '}<span className="g-sub">{ring.unit === 'minutes' ? t('min') : t('km')}</span>
          </>
        ) : (
          <><b className="font-semibold">{ring.valueText}</b> <span className="g-sub">{`${ring.unit === 'minutes' ? t('min') : t('km')} · ${t('no goal')}`}</span></>
        )}
      </span>
      <RosterWeekStrip row={row} todayIso={todayIso} />
    </div>
  );
}

// "הבא": a day tag, the Library type with its km, the full code small under it; or a gray "לא מתוכנן".
function RosterNext({ row, todayIso }: { row: RosterRow; todayIso: string }) {
  const next = describeNextWorkout(row.tile.nextWorkout, todayIso);
  if (!next) return <span className="g-muted whitespace-nowrap" data-testid="roster-next">{t('Unplanned')}</span>;
  return (
    <span className="flex min-w-0 max-w-[22rem] items-start gap-2.5" data-testid="roster-next">
      <span className={`g-roster-when g-num${next.isToday ? ' is-today' : ''}`}>{next.when}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-g-text" dir="auto">{next.title}</span>
        {next.code ? <span className="g-roster-code" dir="ltr" title={next.code}>{next.code}</span> : null}
      </span>
    </span>
  );
}

// "יעד קרוב": the race over its date and countdown; a week or less in the warm colour.
function RosterGoal({ goal, todayIso }: { goal: Athlete['nearestGoal'] | undefined; todayIso: string }) {
  const view = describeNearestGoal(goal, todayIso);
  if (!view) return <span className="g-muted" data-testid="nearest-goal">—</span>;
  return (
    <span className="flex flex-col gap-0.5 whitespace-nowrap" data-testid="nearest-goal">
      <span className="font-medium text-g-text">{view.name}</span>
      <span className={`g-roster-countdown t-caption g-num${view.soon ? ' is-soon' : ''}`}>{view.date} · {view.countdown}</span>
    </span>
  );
}

function normalizeAthlete(athlete: Athlete): Athlete {
  return {
    ...athlete,
    profileImageUrl: resolveProfileImageUrl(athlete.profileImageUrl ?? ''),
  };
}

function upsertAthlete(athletes: Athlete[], athlete: Athlete) {
  const normalized = normalizeAthlete(athlete);
  const existingIndex = athletes.findIndex((item) => item.athleteId === normalized.athleteId);
  if (existingIndex === -1) {
    return [...athletes, normalized];
  }

  const next = [...athletes];
  next[existingIndex] = normalized;
  return next;
}

const MOBILE_VIEW_STORAGE_KEY = 'rc.athletes.mobileView';

function readStoredMobileView(): AthletesMobileView {
  try {
    return window.localStorage.getItem(MOBILE_VIEW_STORAGE_KEY) === 'list' ? 'list' : 'tiles';
  } catch {
    return 'tiles';
  }
}

function sortLabel(key: RosterSortKey): string {
  return ROSTER_SORT_OPTIONS.find((option) => option.value === key)?.label ?? key;
}

function readStoredColumns(): RosterColumnId[] {
  try {
    return parseRosterColumns(window.localStorage.getItem(ROSTER_COLUMNS_STORAGE_KEY));
  } catch {
    return [...DEFAULT_ROSTER_COLUMNS];
  }
}

export function PlanningAthletes() {
  const { clubId, coachEmail } = getPlanningSession();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: AthletesTab = resolveAthletesTab(`?${searchParams.toString()}`);
  const selectTab = (next: AthletesTab) => {
    if (next === tab) return;
    const params = new URLSearchParams(searchParams);
    if (next === 'roster') params.delete('tab'); else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  // The edit dialog (full profile). A new athlete uses the stepped sheet below.
  const [formOpen, setFormOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState<NewAthleteStep>(0);
  const [createGroupId, setCreateGroupId] = useState('');
  const [createError, setCreateError] = useState('');
  const [createdAthlete, setCreatedAthlete] = useState<CreatedAthleteSummary | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<Map<string, string>>(() => new Map());
  const [columns, setColumns] = useState<RosterColumnId[]>(readStoredColumns);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<Athlete | null>(null);
  const [form, setForm] = useState<AthleteFormState>(emptyForm);
  const [deletingAthleteId, setDeletingAthleteId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Athlete | null>(null);
  const [selectedProfileImageFile, setSelectedProfileImageFile] = useState<File | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [pbFieldErrors, setPbFieldErrors] = useState<PbFieldErrors>({});
  const [basePaceError, setBasePaceError] = useState('');
  // Required-field errors shown under the field itself (the create / edit athlete form).
  const [identityErrors, setIdentityErrors] = useState<IdentityFieldErrors>({});
  const formBodyRef = useRef<HTMLDivElement>(null);
  const [actionErrorDialog, setActionErrorDialog] = useState<ActionErrorDialogState>({
    open: false,
    title: '',
    message: '',
  });
  const [roster, setRoster] = useState<RosterState>({ status: 'loading' });
  const currentWeekStart = useMemo(() => getWeekStart(toLocalIsoDay()), []);
  // The filters live in the link (?view=…&q=…&week=…&group=…), so back from an athlete returns to the same list.
  const weekParam = searchParams.get('week') ?? '';
  const [weekStart, setWeekStart] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(weekParam) && getWeekStart(weekParam) === weekParam ? weekParam : currentWeekStart));
  const isCurrentWeek = weekStart === currentWeekStart;
  const rosterRequest = useRef(0);
  const [rosterSearch, setRosterSearch] = useState(() => searchParams.get('q') ?? '');
  const [rosterView, setRosterView] = useState<RosterView>(() => {
    const view = searchParams.get('view');
    return view === 'attention' || view === 'paused' ? view : 'all';
  });
  // A tap on a group card opens the roster filtered to it: /planning/athletes?group=<id>.
  const groupParam = searchParams.get('group') ?? '';
  const [groupFilter, setGroupFilter] = useState(groupParam);
  useEffect(() => {
    if (groupParam) setGroupFilter(groupParam);
  }, [groupParam]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const put = (key: string, value: string) => { if (value) params.set(key, value); else params.delete(key); };
    put('view', rosterView === 'all' ? '' : rosterView);
    put('q', rosterSearch.trim() ? rosterSearch : '');
    put('week', weekStart === currentWeekStart ? '' : weekStart);
    put('group', groupFilter);
    if (params.toString() !== window.location.search.replace(/^\?/, '')) setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterView, rosterSearch, weekStart, groupFilter, currentWeekStart]);
  // Default order: needs attention first (most urgent reason, then most reasons), then by name.
  const [sortKey, setSortKey] = useState<RosterSortKey>(DEFAULT_ROSTER_SORT);
  const [sortDirection, setSortDirection] = useState<SortDirection>(defaultSortDirection(DEFAULT_ROSTER_SORT));
  // B6 multi-select: checkboxes, then "Schedule workout" or "Add to group" for everyone selected.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [groupTargetId, setGroupTargetId] = useState('');
  const [groupSaving, setGroupSaving] = useState(false);
  const [groupError, setGroupError] = useState('');
  // Phone: tiles (default) or list, remembered on this device; the peek and status sheets. The sort above is shared by both sides.
  const [mobileView, setMobileView] = useState<AthletesMobileView>(readStoredMobileView);
  const peekId = searchParams.get(PEEK_PARAM)?.trim() || '';
  const setPeekId = (athleteId: string | null) => {
    const params = new URLSearchParams(window.location.search);
    if (athleteId) params.set(PEEK_PARAM, athleteId); else params.delete(PEEK_PARAM);
    setSearchParams(params, { replace: true });
  };
  // The open forecast lives in the link too (athlete, distance, breakdown rung), so Back from a run opened in its
  // breakdown returns to the same forecast.
  const forecastId = searchParams.get(FORECAST_PARAM)?.trim() || '';
  const forecastKmParam = Number(searchParams.get(FORECAST_KM_PARAM));
  const forecastKm = Number.isFinite(forecastKmParam) && forecastKmParam > 0 ? forecastKmParam : null;
  const forecastRung = (searchParams.get(FORECAST_RUNG_PARAM)?.trim() || null) as LadderRungKey | null;
  const setForecastFor = (athlete: { athleteId: string } | null) => {
    const params = new URLSearchParams(window.location.search);
    params.delete(FORECAST_KM_PARAM);
    params.delete(FORECAST_RUNG_PARAM);
    if (athlete) params.set(FORECAST_PARAM, athlete.athleteId); else params.delete(FORECAST_PARAM);
    setSearchParams(params, { replace: true });
  };
  const [raceFromForecast, setRaceFromForecast] = useState<{ athleteId: string; distanceKm: number; goalTime: string } | null>(null);
  const [statusAthleteId, setStatusAthleteId] = useState<string | null>(null);

  const openActionErrorDialog =(title: string, message: string) => {
    setActionErrorDialog({
      open: true,
      title,
      message,
    });
  };

  const loadAthletes = useCallback(async ({
    surfaceError = true,
    showLoading = true,
    clearDataOnError = true,
  }: LoadAthletesOptions = {}) => {
    try {
      if (showLoading) {
        setLoading(true);
      }
      if (surfaceError) {
        setError('');
      }
      const [athletesResponse, groupsResponse] = await Promise.all([
        getPlanningAthletes(clubId),
        getPlanningGroups(clubId),
      ]);
      setGroups(groupsResponse.items);
      setAthletes(athletesResponse.items.map(normalizeAthlete));
      return { ok: true as const };
    } catch (err) {
      const message = toApiError(err).message;
      if (surfaceError) {
        setError(message);
      }
      if (clearDataOnError) {
        setAthletes([]);
        setGroups([]);
      }
      return { ok: false as const, message };
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, [clubId]);

  // D3 roster: weekly stats per athlete for the chosen week; the current week is requested without
  // weekStart so the backend uses the athlete-local week. Group tabs filter on the client by
  // groupIds (one request), as the contract allows. 404 / 501 keep the plain list without stats.
  // Only the latest request lands, so quick week clicks never show an older week.
  const loadRoster = useCallback(async () => {
    const request = ++rosterRequest.current;
    setRoster({ status: 'loading' });
    try {
      const data = await getCoachRoster(weekStart === currentWeekStart ? {} : { weekStart });
      if (request === rosterRequest.current) setRoster({ status: 'ready', data });
    } catch (err) {
      if (request !== rosterRequest.current) return;
      setRoster(isEndpointUnavailable(err)
        ? { status: 'unavailable' }
        : { status: 'error', message: toApiError(err).message || t('Could not load weekly stats.') });
    }
  }, [currentWeekStart, weekStart]);

  // The roster tab loads its data when it opens (and again after a visit to Groups or Payments).
  useEffect(() => {
    if (tab === 'roster') void loadAthletes();
  }, [loadAthletes, tab]);

  useEffect(() => {
    if (tab === 'roster') void loadRoster();
  }, [loadRoster, tab]);

  // Coach-only payment dot: this month's status per athlete. A failed call just hides the dots.
  useEffect(() => {
    if (tab !== 'roster') return undefined;
    let cancelled = false;
    fetchPaymentsMonth(currentMonth())
      .then((data) => { if (!cancelled) setPaymentStatus(paymentStatusByAthlete(data.rows)); })
      .catch(() => { if (!cancelled) setPaymentStatus(new Map()); });
    return () => { cancelled = true; };
  }, [tab]);

  const changeColumn = (id: RosterColumnId, visible: boolean) => {
    setColumns((current) => {
      const next = toggleRosterColumn(current, id, visible);
      try {
        window.localStorage.setItem(ROSTER_COLUMNS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage can be blocked (private window): the choice then lasts for this visit only.
      }
      return next;
    });
  };

  // S10-02: signed / expired / missing per athlete. The chip is extra information, so a failed call hides it.
  const [declarationStatus, setDeclarationStatus] = useState<Map<string, HealthDeclarationStatus>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    fetchHealthDeclarationStatuses()
      .then((rows) => {
        if (!cancelled) setDeclarationStatus(new Map(rows.map((row) => [row.athleteId, row.status])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Phone notifications per athlete (the bell beside the name). Extra information: a failed call hides the bells.
  const [pushStatus, setPushStatus] = useState<Map<string, CoachAthletePushStatusDto>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    fetchAthletePushStatuses()
      .then((rows) => {
        if (!cancelled) setPushStatus(new Map(rows.map((row) => [row.athleteId, row])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const todayIso = useMemo(() => toLocalIsoDay(), []);
  const rosterData = roster.status === 'ready' ? roster.data : null;
  const athleteById = useMemo(() => new Map(athletes.map((athlete) => [athlete.athleteId, athlete])), [athletes]);
  const rosterRows = useMemo(
    () => buildRosterRows(athletes, rosterData?.athletes ?? null, groups),
    [athletes, groups, rosterData],
  );
  const forecastRow = forecastId ? rosterRows.find((row) => row.athleteId === forecastId) ?? null : null;
  const forecastFor = forecastRow ? { athleteId: forecastRow.athleteId, name: forecastRow.name } : null;
  // A run in the forecast breakdown: Back returns here with the same forecast, distance and rung open.
  const openForecastRun = (run: { activityId: string; title?: string; rung: LadderRungKey; distanceKm: number }) => {
    if (!forecastRow) return;
    const params = new URLSearchParams(window.location.search);
    params.set(FORECAST_PARAM, forecastRow.athleteId);
    params.set(FORECAST_KM_PARAM, String(run.distanceKm));
    params.set(FORECAST_RUNG_PARAM, run.rung);
    // Back may step through history, so the entry it returns to carries the distance and rung too.
    setSearchParams(params, { replace: true });
    navigate(`/workout/${encodeURIComponent(run.activityId)}`, {
      state: withBackNavigation(
        { clubId, athleteEmail: forecastRow.email, source: 'coach-forecast', workoutTitle: run.title ?? null },
        rosterBack(params.toString()),
      ),
    });
  };
  // A connected or expired-but-linked Garmin has stored history that the delete also removes.
  const deleteTargetHasGarmin = isAthleteGarminLinked(rosterRows.find((row) => row.athleteId === deleteTarget?.athleteId)?.garminStatus);
  const groupChips = useMemo(() => {
    const source = rosterData?.groups?.length
      ? rosterData.groups.map((group) => ({ groupId: group.groupId, name: group.name }))
      : groups.filter((group) => group.status !== 'archived').map((group) => ({ groupId: group.groupId, name: group.name }));
    return [...source].sort((a, b) => a.name.localeCompare(b.name));
  }, [groups, rosterData]);
  const activeGroupId = groupChips.some((group) => group.groupId === groupFilter) ? groupFilter : '';
  const selectedRosterGroup = rosterData?.groups?.find((group) => group.groupId === activeGroupId) ?? null;
  const visibleRows = useMemo(
    () => sortRosterRows(filterRosterRows(rosterRows, { search: rosterSearch, view: rosterView, groupId: activeGroupId }), sortKey, sortDirection),
    [activeGroupId, rosterRows, rosterSearch, rosterView, sortDirection, sortKey],
  );
  const attentionCount = rosterRows.filter((row) => row.flags.length > 0).length;
  const asOfDate = rosterData?.asOfDate ?? (isCurrentWeek ? todayIso : null);
  const rings = useMemo(
    () => new Map<string, RingState>(visibleRows.map((row) => [row.athleteId, buildRing(row, { weekStart, asOfDate, todayIso })])),
    [asOfDate, todayIso, visibleRows, weekStart],
  );
  // Attention sort: sections (need attention / on track / on a break / no data); any other sort is one run in the roster order.
  const tileGroups = useMemo(() => {
    const toItem = (row: RosterRow): TileItem => ({
      row,
      ring: rings.get(row.athleteId)!,
      imageUrl: athleteById.get(row.athleteId)?.profileImageUrl,
      birthdayAge: birthdayAgeToday(athleteById.get(row.athleteId)?.dateOfBirth, todayIso),
      days: buildWeekStrip(row.weekDays, todayIso),
      push: pushStatus.get(row.athleteId),
    });
    if (sortKey === 'attention') {
      return groupTiles(visibleRows).map((group) => ({ section: group.section, items: group.rows.map(toItem) }));
    }
    return [{ section: null, items: visibleRows.map(toItem) }];
  }, [athleteById, pushStatus, rings, sortKey, todayIso, visibleRows]);
  const tileItems = useMemo(() => tileGroups.flatMap((group) => group.items), [tileGroups]);
  const peekFound = peekId ? tileItems.findIndex((item) => item.row.athleteId === peekId) : -1;
  const peekIndex = peekFound >= 0 ? peekFound : null;
  const peekItem = peekIndex !== null ? tileItems[peekIndex] : null;
  const peekCovered = Boolean(statusAthleteId || forecastFor || raceFromForecast || formOpen || deleteTarget);
  // A peek link for an athlete who is gone (deleted, or not on this roster) closes instead of waiting.
  const peekGone = Boolean(peekId) && roster.status === 'ready' && rosterRows.length > 0 && !rosterRows.some((row) => row.athleteId === peekId);
  useEffect(() => {
    if (peekGone && !deleteTarget) setPeekId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peekGone, deleteTarget]);
  const statusRow = statusAthleteId ? rosterRows.find((row) => row.athleteId === statusAthleteId) ?? null : null;

  const changeMobileView = (next: AthletesMobileView) => {
    setMobileView(next);
    try {
      window.localStorage.setItem(MOBILE_VIEW_STORAGE_KEY, next);
    } catch {
      // Blocked storage: the choice lasts for this visit.
    }
  };

  // A deleted athlete leaves the selection.
  useEffect(() => {
    setSelectedIds((current) => pruneSelected(current, athletes.map((athlete) => athlete.athleteId)));
  }, [athletes]);
  const visibleIds = useMemo(() => visibleRows.map((row) => row.athleteId), [visibleRows]);
  const headerSelection = visibleSelectionState(selectedIds, visibleIds);
  const selectedList = useMemo(() => [...selectedIds], [selectedIds]);
  const activeGroups = useMemo(
    () => groups.filter((group) => group.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name)),
    [groups],
  );
  const groupPlan = groupTargetId ? planAddToGroup(groups, groupTargetId, selectedList) : null;

  const clearSelection = () => setSelectedIds(new Set());

  // "שיבוץ אימון": the one assign flow, at בחירה, with the selected athletes (or the peek's one athlete); closing it
  // comes back here.
  const openBulkSchedule = () => navigate(buildAssignFlowPath({ athleteIds: selectedList, from: 'athletes' }));

  // From the peek (or a row's ⋯) the flow's close comes back one step: the same peek, or the list as it was.
  const openScheduleFor = (athleteId: string) => {
    navigate(buildAssignFlowPath({ athleteId, from: 'athletes', back: rosterBack(searchParams.toString()).to }));
  };

  const openAddToGroup = () => {
    setGroupTargetId(activeGroups[0]?.groupId ?? '');
    setGroupError('');
    setGroupDialogOpen(true);
  };

  // Old groups first (an athlete is in one active group at a time), then the chosen group: one PUT each.
  const submitAddToGroup = async () => {
    const plan = groupPlan;
    const target = groups.find((group) => group.groupId === groupTargetId);
    if (!plan || !target) {
      setGroupError(t('Choose a group.'));
      return;
    }
    let saved = 0;
    try {
      setGroupSaving(true);
      setGroupError('');
      for (const update of plan.updates) {
        await updatePlanningGroup(update.groupId, {
          clubId,
          coachEmail,
          name: update.name,
          notes: update.notes,
          memberAthleteIds: update.memberAthleteIds,
        });
        saved += 1;
      }
      setGroupDialogOpen(false);
      setSuccess(describeAddToGroupResult(plan, target.name));
      clearSelection();
    } catch (err) {
      const message = toApiError(err).message;
      setGroupError(saved > 0 ? t('Saved {saved} of {total} group changes. {message}', { saved, total: plan.updates.length, message }) : message);
    } finally {
      setGroupSaving(false);
      if (saved > 0) {
        void loadAthletes({ surfaceError: false, showLoading: false, clearDataOnError: false });
        void loadRoster();
      }
    }
  };

  const changeSort = (key: RosterSortKey) => {
    if (key === sortKey) {
      setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection(defaultSortDirection(key));
    }
  };

  const refreshAll = () => {
    void loadAthletes();
    void loadRoster();
  };
  const basePaceOptions = useMemo(() => {
    const options = new Set<number>();
    for (let seconds = 180; seconds <= 420; seconds += 5) {
      options.add(seconds);
    }

    const currentSeconds = Number(form.base10kPaceSeconds);
    if (form.base10kPaceSeconds.trim() && Number.isInteger(currentSeconds) && currentSeconds > 0) {
      options.add(currentSeconds);
    }

    return [...options].sort((a, b) => a - b);
  }, [form.base10kPaceSeconds]);

  const openCreate = () => {
    selectTab('roster');
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setPbFieldErrors({});
    setBasePaceError('');
    setIdentityErrors({});
    setSelectedProfileImageFile(null);
    setCreateStep(0);
    setCreateGroupId('');
    setCreateError('');
    setCreatedAthlete(null);
    setCreateOpen(true);
  };

  const openEdit = (athlete: Athlete) => {
    setEditing(athlete);
    setForm(toFormState(athlete));
    setFormError('');
    setPbFieldErrors({});
    setBasePaceError('');
    setIdentityErrors({});
    setSelectedProfileImageFile(null);
    setFormOpen(true);
  };

  // Edit and Status opened from an athlete's page go back to it when they close, whether saved or not.
  const location = useLocation();
  const athletePageBack = useRef<BackNavigationTarget | null>(null);
  const rememberAthletePage = () => {
    const target = resolveBackNavigation(location.state, COACH_ROSTER_ORIGIN, [{ to: '/planning/athlete-view', label: 'Athlete' }]);
    athletePageBack.current = target.label === 'Athlete' ? target : null;
  };
  const returnToAthletePage = () => {
    const target = athletePageBack.current;
    if (!target) return;
    athletePageBack.current = null;
    const action = resolveBackAction(target, previousEntryFor(readTrail(), location.key));
    if (action.kind === 'history') navigate(-1);
    else navigate(action.to, { replace: true });
  };
  const closeEdit = () => {
    setFormOpen(false);
    returnToAthletePage();
  };

  // The athlete view's "Edit" opens this screen with ?edit=<athleteId>: open that athlete's form once, then clear the param.
  const editParam = searchParams.get('edit');
  useEffect(() => {
    if (!editParam) return;
    const target = athletes.find((athlete) => athlete.athleteId === editParam);
    if (!target) return;
    rememberAthletePage();
    openEdit(target);
    const params = new URLSearchParams(searchParams);
    params.delete('edit');
    setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam, athletes]);

  // The athlete view's "Status" lands here (?status=<athleteId>) and opens the same sheet once the week loaded.
  const statusParam = searchParams.get('status');
  useEffect(() => {
    if (!statusParam || roster.status === 'loading' || !rosterRows.some((row) => row.athleteId === statusParam)) return;
    rememberAthletePage();
    setStatusAthleteId(statusParam);
    const params = new URLSearchParams(searchParams);
    params.delete('status');
    setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusParam, roster.status, rosterRows]);

  const setField = (key: keyof AthleteFormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  // Picking a photo opens the crop sheet; only the cropped square (a small JPEG) is ever uploaded.
  const handleImageSelect = (file: File | undefined) => {
    if (!file) return;
    const problem = validatePickedImage(file);
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError('');
    setPendingCropFile(file);
  };

  const handleCropConfirmed = ({ file, previewUrl }: CroppedProfileImage) => {
    setPendingCropFile(null);
    setFormError('');
    setSelectedProfileImageFile(file);
    setField('profileImageDataUrl', previewUrl);
  };

  const uploadSelectedProfileImage = async (file: File, targetAthleteId?: string, targetAthleteEmail?: string) => {
    const uploadTarget = await createAthleteProfileImageUploadUrl({
      clubId,
      coachEmail,
      athleteId: targetAthleteId,
      athleteEmail: targetAthleteEmail,
      fileName: file.name,
      contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
      fileSizeBytes: file.size,
    });

    const uploadResponse = await fetch(uploadTarget.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type,
      },
      body: file,
    });

    if (!uploadResponse.ok) {
      throw new Error(t('Could not upload profile image. Upload returned {status}.', { status: uploadResponse.status }));
    }

    const objectKey = (uploadTarget.objectKey || '').trim();
    if (!objectKey) {
      throw new Error(t('Image upload did not return objectKey.'));
    }
    return objectKey;
  };

  const buildPersonalBests = (): AthletePersonalBests => ({
    fiveKm: parseTimeToSeconds(form.fiveKm, tk('5K PB')),
    tenKm: parseTimeToSeconds(form.tenKm, tk('10K PB')),
    fifteenKm: parseTimeToSeconds(form.fifteenKm, tk('15K PB')),
    halfMarathon: parseTimeToSeconds(form.halfMarathon, tk('Half Marathon PB')),
    marathon: parseTimeToSeconds(form.marathon, tk('Marathon PB')),
  });

  // Step 1 of "New athlete": every missing required field is marked at once, each under its own input.
  const validateDetails = () => {
    const missing = findMissingRequired({
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      basePace: form.base10kPaceSeconds,
    });
    if (Object.keys(missing).length > 0) {
      setIdentityErrors({ firstName: missing.firstName, lastName: missing.lastName, email: missing.email });
      setBasePaceError(missing.basePace ?? '');
      window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="new-athlete-sheet"] [aria-invalid="true"]')?.focus());
      return false;
    }
    setIdentityErrors({});
    setBasePaceError('');
    return true;
  };

  const saveAthlete = async () => {
    let attemptedServerAction = false;
    try {
      setFormError('');
      setPbFieldErrors({});
      setBasePaceError('');
      setError('');
      setSuccess('');

      const firstName = form.firstName.trim();
      const lastName = form.lastName.trim();
      const email = form.email.trim();
      const displayName = `${firstName} ${lastName}`.trim();

      // Every missing required field is marked at once, each under its own input.
      const missing = findMissingRequired({ firstName, lastName, email, basePace: form.base10kPaceSeconds });
      const base10kPaceSeconds = toNullableInt(form.base10kPaceSeconds, tk('Threshold pace'));
      if (Object.keys(missing).length > 0 || base10kPaceSeconds == null || base10kPaceSeconds <= 0) {
        setIdentityErrors({ firstName: missing.firstName, lastName: missing.lastName, email: missing.email });
        setBasePaceError(missing.basePace ?? (base10kPaceSeconds == null || base10kPaceSeconds <= 0 ? t('Threshold pace is required.') : ''));
        window.requestAnimationFrame(() => formBodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        return;
      }
      setIdentityErrors({});

      let profileImageUrl = (editing?.profileImageUrl ?? '').trim();
      const existingImageObjectKey = extractObjectKey(editing?.profileImageUrl ?? '');
      if (selectedProfileImageFile) {
        attemptedServerAction = true;
        profileImageUrl = await uploadSelectedProfileImage(selectedProfileImageFile, editing?.athleteId, email);
      } else if (form.profileImageDataUrl.trim() === '') {
        profileImageUrl = '';
      } else if (!form.profileImageDataUrl.startsWith('data:image/')) {
        profileImageUrl = extractObjectKey(form.profileImageDataUrl.trim());
      }

      const payload: CreatePlanningAthleteRequest = {
        firstName,
        lastName,
        displayName,
        email,
        phone: form.phone.trim(),
        address: form.address.trim(),
        workplaceName: form.workplaceName.trim(),
        profileImageUrl,
        removeProfileImage: Boolean(editing && !selectedProfileImageFile && form.profileImageDataUrl.trim() === '' && existingImageObjectKey),
        personalBests: buildPersonalBests(),
        personalRecords: {
          fiveKm: { timeSeconds: parseTimeToSeconds(form.fiveKm, '5K PB'), date: form.fiveKmDate, eventLocation: editing?.personalRecords?.fiveKm?.eventLocation ?? '', notes: editing?.personalRecords?.fiveKm?.notes ?? '' },
          tenKm: { timeSeconds: parseTimeToSeconds(form.tenKm, '10K PB'), date: form.tenKmDate, eventLocation: editing?.personalRecords?.tenKm?.eventLocation ?? '', notes: editing?.personalRecords?.tenKm?.notes ?? '' },
          fifteenKm: { timeSeconds: parseTimeToSeconds(form.fifteenKm, '15K PB'), date: form.fifteenKmDate, eventLocation: editing?.personalRecords?.fifteenKm?.eventLocation ?? '', notes: editing?.personalRecords?.fifteenKm?.notes ?? '' },
          halfMarathon: { timeSeconds: parseTimeToSeconds(form.halfMarathon, 'Half Marathon PB'), date: form.halfMarathonDate, eventLocation: editing?.personalRecords?.halfMarathon?.eventLocation ?? '', notes: editing?.personalRecords?.halfMarathon?.notes ?? '' },
          marathon: { timeSeconds: parseTimeToSeconds(form.marathon, 'Marathon PB'), date: form.marathonDate, eventLocation: editing?.personalRecords?.marathon?.eventLocation ?? '', notes: editing?.personalRecords?.marathon?.notes ?? '' },
        },
        base10kPaceSeconds,
        maxHr: toNullableInt(form.maxHr, tk('Max HR')),
        // Optional. Only a new athlete sends it: the coach routes treat gender as read-only afterwards.
        ...(!editing && form.gender ? { gender: form.gender } : {}),
      };

      setSaving(true);
      attemptedServerAction = true;
      console.info('[athlete-add-debug] create/update called', { editing: Boolean(editing) });
      let successMessage = '';
      if (editing) {
        const updatedAthlete = await updatePlanningAthlete(editing.athleteId, payload);
        setAthletes((current) => upsertAthlete(current, updatedAthlete));
        successMessage = t('Athlete updated.');
      } else {
        const createdAthlete = await createPlanningAthlete(payload);
        setAthletes((current) => upsertAthlete(current, createdAthlete));
        // Step 2 chose a group: join it now (old groups first, one PUT each), a failure is reported but keeps the athlete.
        let groupWarning: string | undefined;
        if (createGroupId) {
          try {
            const plan = planAddToGroup(groups, createGroupId, [createdAthlete.athleteId]);
            for (const update of plan.updates) {
              await updatePlanningGroup(update.groupId, {
                clubId,
                coachEmail,
                name: update.name,
                notes: update.notes,
                memberAthleteIds: update.memberAthleteIds,
              });
            }
          } catch (groupErr) {
            groupWarning = t('The athlete was added, but joining the group failed. {message}', { message: toApiError(groupErr).message });
          }
        }
        setCreatedAthlete({ name: displayName, email, temporaryPassword: createdAthlete.temporaryPassword?.trim() ?? '', gender: form.gender, groupWarning });
        setCreateStep(2);
        void loadAthletes({ surfaceError: false, showLoading: false, clearDataOnError: false });
        void loadRoster();
        void fetchPaymentsMonth(currentMonth()).then((data) => setPaymentStatus(paymentStatusByAthlete(data.rows))).catch(() => {});
        return;
      }

      setSuccess(successMessage);
      closeEdit();
      setEditing(null);
      setSelectedProfileImageFile(null);
      void loadAthletes({ surfaceError: false, showLoading: false, clearDataOnError: false });
    } catch (err) {
      setSuccess('');
      const apiError = toApiError(err);
      if (attemptedServerAction) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        const apiMessage = apiError.message || '';
        const isDuplicateAthleteConflict =
          status === 409 && /already exists/i.test(apiMessage);
        const isCrossClubConflict =
          status === 403 && /belongs to another club/i.test(apiMessage);
        const isMultipleMembershipsConflict =
          status === 403 && /multiple active memberships|supports exactly one/i.test(apiMessage);
        const isMissingPermission =
          status === 403 && /not permitted|forbidden|not allowed/i.test(apiMessage);
        const title = isDuplicateAthleteConflict
          ? editing
            ? t('Could not update athlete')
            : t('Could not create athlete')
          : isCrossClubConflict
          ? t('Athlete belongs to another club')
          : isMultipleMembershipsConflict
          ? t('Invalid athlete membership data')
          : isMissingPermission
          ? t('Missing planning permission')
          : selectedProfileImageFile && /upload/i.test(apiError.message)
          ? t('Could not upload image')
          : editing
            ? t('Could not update athlete')
            : t('Could not create athlete');
        const fallback = isDuplicateAthleteConflict
          ? t('An athlete with this email already exists in this club.')
          : isCrossClubConflict
          ? t('This user already belongs to another club and cannot be added here.')
          : isMultipleMembershipsConflict
          ? t('This user has multiple active memberships. Please contact an admin to fix memberships first.')
          : isMissingPermission
          ? t('Your account does not have permission to add athletes.')
          : selectedProfileImageFile && /upload/i.test(apiError.message)
          ? t('We could not upload this image. Please try again.')
          : editing
            ? t('We could not update this athlete. Please try again.')
            : t('We could not create this athlete. Please try again.');
        openActionErrorDialog(title, apiError.message || fallback);
      } else {
        const message = apiError.message;
        const nextPbErrors: PbFieldErrors = {};
        if (message.includes(pbFormatMessage(tk('5K PB')))) nextPbErrors.fiveKm = t('Use HH:MM:SS format.');
        if (message.includes(pbFormatMessage(tk('10K PB')))) nextPbErrors.tenKm = t('Use HH:MM:SS format.');
        if (message.includes(pbFormatMessage(tk('15K PB')))) nextPbErrors.fifteenKm = t('Use HH:MM:SS format.');
        if (message.includes(pbFormatMessage(tk('Half Marathon PB')))) nextPbErrors.halfMarathon = t('Use HH:MM:SS format.');
        if (message.includes(pbFormatMessage(tk('Marathon PB')))) nextPbErrors.marathon = t('Use HH:MM:SS format.');

        if (Object.keys(nextPbErrors).length > 0) {
          setPbFieldErrors(nextPbErrors);
          setFormError('');
          return;
        }

        if (message.includes(t('Threshold pace is required.'))) {
          setBasePaceError(t('Threshold pace is required.'));
          setFormError('');
          return;
        }

        setFormError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (athlete: Athlete) => {
    try {
      setDeletingAthleteId(athlete.athleteId);
      setError('');
      setSuccess('');
      await deletePlanningAthlete(clubId, coachEmail, athlete.athleteId);
      setAthletes((current) => current.filter((item) => item.athleteId !== athlete.athleteId));
      setDeleteTarget(null);
      setSuccess(t('Athlete deleted.'));
      void loadAthletes({ surfaceError: false, showLoading: false, clearDataOnError: false });
    } catch (err) {
      const apiError = toApiError(err);
      openActionErrorDialog(
        t('Could not delete athlete'),
        apiError.message || t('We could not delete this athlete. Please try again in a moment.'),
      );
    } finally {
      setDeletingAthleteId('');
    }
  };

  const editorValues: AthleteProfileEditorValues = {
    firstName: form.firstName,
    lastName: form.lastName,
    email: form.email,
    phone: form.phone,
    address: form.address,
    workplaceName: form.workplaceName,
    profileImageUrl: form.profileImageDataUrl,
    basePace: form.base10kPaceSeconds,
    maxHr: form.maxHr,
    pb5k: form.fiveKm,
    pb10k: form.tenKm,
    pb15k: form.fifteenKm,
    pbHalf: form.halfMarathon,
    pbMarathon: form.marathon,
    pb5kDate: form.fiveKmDate,
    pb10kDate: form.tenKmDate,
    pb15kDate: form.fifteenKmDate,
    pbHalfDate: form.halfMarathonDate,
    pbMarathonDate: form.marathonDate,
  };

  const handleEditorFieldChange = (key: keyof AthleteProfileEditorValues, value: string) => {
    const mapping: Partial<Record<keyof AthleteProfileEditorValues, keyof AthleteFormState>> = {
      firstName: 'firstName',
      lastName: 'lastName',
      email: 'email',
      phone: 'phone',
      address: 'address',
      workplaceName: 'workplaceName',
      profileImageUrl: 'profileImageDataUrl',
      basePace: 'base10kPaceSeconds',
      maxHr: 'maxHr',
      pb5k: 'fiveKm',
      pb10k: 'tenKm',
      pb15k: 'fifteenKm',
      pbHalf: 'halfMarathon',
      pbMarathon: 'marathon',
      pb5kDate: 'fiveKmDate',
      pb10kDate: 'tenKmDate',
      pb15kDate: 'fifteenKmDate',
      pbHalfDate: 'halfMarathonDate',
      pbMarathonDate: 'marathonDate',
    };
    const targetKey = mapping[key];
    if (!targetKey) return;
    setField(targetKey, value);
    if (key === 'firstName' || key === 'lastName' || key === 'email') {
      setIdentityErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
    }
    if (key === 'basePace') setBasePaceError('');
    if (key === 'pb5k') setPbFieldErrors((current) => ({ ...current, fiveKm: undefined }));
    if (key === 'pb10k') setPbFieldErrors((current) => ({ ...current, tenKm: undefined }));
    if (key === 'pb15k') setPbFieldErrors((current) => ({ ...current, fifteenKm: undefined }));
    if (key === 'pbHalf') setPbFieldErrors((current) => ({ ...current, halfMarathon: undefined }));
    if (key === 'pbMarathon') setPbFieldErrors((current) => ({ ...current, marathon: undefined }));
  };

  const remindToConnect = async (row: RosterRow) => {
    setError('');
    setSuccess('');
    const result = await sendGarminReminder(row.athleteId);
    if (result.ok) setSuccess(`${result.message} · ${row.name}`);
    else setError(result.message);
  };

  // The row's ⋯: the same actions as the phone peek (message, schedule, status, forecast), then edit and delete.
  // The row itself opens the athlete page and the reason chip opens what needs handling.
  const rowMenuActions = (row: RosterRow): AthleteMenuAction[] => {
    const athlete = athleteById.get(row.athleteId);
    const backState = withBackNavigation({}, rosterBack(searchParams.toString()));
    const actions: AthleteMenuAction[] = [
      { key: 'message', label: t('Message'), to: getConversationLink(row.athleteId), state: backState },
      { key: 'schedule', label: t('Schedule'), onSelect: () => openScheduleFor(row.athleteId) },
      { key: 'status', label: t('Status'), onSelect: () => setStatusAthleteId(row.athleteId) },
      { key: 'forecast', label: t('Forecast'), onSelect: () => setForecastFor({ athleteId: row.athleteId, name: row.name }) },
    ];
    if (row.garminStatus === 'not_connected') actions.push({ key: 'reminder', label: t('Send reminder'), onSelect: () => void remindToConnect(row) });
    if (athlete) {
      actions.push({ key: 'edit', label: t('Edit'), onSelect: () => openEdit(athlete), separatorBefore: true });
      actions.push({ key: 'delete', label: t('Delete'), onSelect: () => setDeleteTarget(athlete), destructive: true });
    }
    return actions;
  };

  const pausedCount = rosterRows.filter((row) => Boolean(row.tile.coachStatus)).length;
  const selectionMode = selectedIds.size > 0;
  const show = (id: RosterColumnId) => columns.includes(id);

  // One sort for both sides: the phone tiles and list, and the computer table (its column headers sort too).
  const sortMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-chip g-chip-sm g-glass" aria-label={t('Sort: {sort}', { sort: t(sortLabel(sortKey)) })} data-testid="athletes-sort">
          <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
          {t(sortLabel(sortKey))}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] min-w-48">
        <DropdownMenuLabel>{t('Sort')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sortKey} onValueChange={(value) => changeSort(value as RosterSortKey)}>
          {ROSTER_SORT_OPTIONS.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>{t(option.label)}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))} data-testid="athletes-sort-reverse">
          {sortDirection === 'asc' ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />}
          {t('Reverse order')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const columnLabels: Record<RosterColumnId, string> = {
    group: t('Group'),
    days: t('7 days'),
    week: isCurrentWeek ? t('This week') : t('Week'),
    next: t('Next'),
    goal: t('Nearest goal'),
    garmin: t('Garmin'),
    payment: t('Payment'),
    reason: t('Need attention'),
    vdot: t('VDOT'),
    adherence: t('Done'),
    compliance: t('On target'),
    lastRun: t('Last run'),
    health: t('Health declaration'),
  };
  const sortKeyOf: Partial<Record<RosterColumnId, RosterSortKey>> = {
    group: 'group', week: 'week', vdot: 'vdot', adherence: 'adherence', compliance: 'compliance', lastRun: 'lastRun',
  };
  const visibleColumnIds = columns;

  const renderCell = (id: RosterColumnId, row: RosterRow, athlete: Athlete | undefined) => {
    switch (id) {
      case 'group': return <td key={id} className="g-sub whitespace-nowrap">{row.groupName || '—'}</td>;
      case 'week': return <td key={id} className="min-w-[11rem]"><RosterWeekCell row={row} ring={rings.get(row.athleteId)} todayIso={todayIso} /></td>;
      case 'next': return <td key={id}><RosterNext row={row} todayIso={todayIso} /></td>;
      case 'goal': return <td key={id}><RosterGoal goal={athlete?.nearestGoal} todayIso={todayIso} /></td>;
      case 'garmin': return <td key={id}><RosterGarmin row={row} /></td>;
      case 'payment': return <td key={id}><PaymentDotMark status={paymentStatus.get(row.athleteId)} withLabel /></td>;
      case 'reason': {
        // Only what needs handling: the reason chip and a break. The race ("מירוץ קרוב" too) and the taper live in "יעד קרוב".
        const ring = rings.get(row.athleteId);
        return (
          <td key={id}>
            <div className="flex min-w-0 flex-col items-start gap-1">
              <ReasonChipLink flags={rosterReasonFlags(row.flags)} athleteId={row.athleteId} backState={withBackNavigation({}, rosterBack(searchParams.toString()))} className="lg:whitespace-nowrap" />
              {ring ? <AthleteStatusNotes row={row} ring={ring} todayIso={todayIso} compact pauseOnly /> : null}
            </div>
          </td>
        );
      }
      case 'vdot': return <td key={id} className="g-num">{row.vdot !== null ? row.vdot.toFixed(1) : '—'}</td>;
      case 'adherence': return <td key={id}><RosterAdherence row={row} /></td>;
      case 'compliance': return <td key={id}><RosterExecution row={row} /></td>;
      case 'lastRun': return <td key={id} className="g-sub">{formatLastRun(row.lastRunDate, todayIso) ?? '—'}</td>;
      case 'health': return (
        <td key={id}>
          {declarationStatus.has(row.athleteId) ? <HealthDeclarationChip status={declarationStatus.get(row.athleteId)} /> : <span className="g-muted">—</span>}
        </td>
      );
      default: return null;
    }
  };

  // The peek's chips beside the race: payment (only when something is owed) and the health declaration.
  const peekChips = (row: RosterRow) => {
    const payment = paymentStatus.get(row.athleteId);
    return (
      <>
        {payment === 'unpaid' || payment === 'partial' ? <span className="g-peek-chip" data-testid="peek-payment"><PaymentDotMark status={payment} withLabel /></span> : null}
        {declarationStatus.has(row.athleteId) ? <HealthDeclarationChip status={declarationStatus.get(row.athleteId)} withLabel /> : null}
        <PushStatusChip row={pushStatus.get(row.athleteId)} />
      </>
    );
  };

  const groupSelectOptions = [
    { value: '', label: t('All groups') },
    ...groupChips.map((group) => ({ value: group.groupId, label: group.name })),
  ];
  const newAthleteGroupOptions = [
    { value: '', label: t('No group') },
    ...activeGroups.map((group) => ({ value: group.groupId, label: group.name })),
  ];

  const unpaidCount = [...paymentStatus.values()].filter((status) => status === 'unpaid').length;
  const tabOptions = [
    { value: 'roster' as const, label: t('Roster') },
    { value: 'groups' as const, label: t(GLOSSARY.groups) },
    // The unpaid count of this month beside the word, as the phone's header ⋯ once showed it.
    { value: 'payments' as const, label: unpaidCount > 0 ? `${t('Payments')} · ${unpaidCount}` : t('Payments') },
    { value: 'health' as const, label: t('Declarations') },
  ];

  const renderEditor = (mode: 'create' | 'edit') => (
    <>
    <ProfileImageCropper file={pendingCropFile} onCancel={() => setPendingCropFile(null)} onConfirm={handleCropConfirmed} />
    <AthleteProfileEditorSections
      values={editorValues}
      requiredFields={REQUIRED_ATHLETE_FIELDS}
      fieldErrors={identityErrors}
      onFieldChange={handleEditorFieldChange}
      onImageSelect={(file) => void handleImageSelect(file)}
      onRemoveImage={() => {
        setField('profileImageDataUrl', '');
        setSelectedProfileImageFile(null);
      }}
      basePaceOptions={basePaceOptions}
      showAthleteFields
      emailNote={t('This email must be the same email connected to Garmin.')}
      basePaceNote={t('The pace the athlete can hold for about 60 minutes at a controlled effort.')}
      imageNote={t('Choose any photo and crop it. The photo is saved when you save the athlete.')}
      basePaceError={basePaceError}
      personalBestErrors={{
        pb5k: pbFieldErrors.fiveKm,
        pb10k: pbFieldErrors.tenKm,
        pb15k: pbFieldErrors.fifteenKm,
        pbHalf: pbFieldErrors.halfMarathon,
        pbMarathon: pbFieldErrors.marathon,
      }}
      showPersonalRecordDates
      saving={saving}
      {...(mode === 'create'
        ? {
          sections: ['personal', 'running'] as const,
          showImageSection: false,
          flat: true,
          personalExtra: (
            <div className="sm:col-span-2">
              <GenderField value={form.gender} onChange={(value) => setField('gender', value)} disabled={saving} />
            </div>
          ),
        }
        : {})}
    />
    </>
  );

  return (
    <div className={`app-screen flex min-w-0 flex-col gap-4 px-4 pt-4 lg:gap-5 lg:px-0 lg:pt-0 ${selectionMode ? 'pb-28' : 'pb-24 lg:pb-6'}`}>
      {tab === 'roster' ? (
        <ShellTopbarActions>
          <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openCreate}>{t('New athlete')}</button>
        </ShellTopbarActions>
      ) : null}

      <PageHeader
        title={t('Athletes')}
        subtitle={tab === 'roster' ? [
          tn(rosterRows.length, '{count} athlete', '{count} athletes'),
          groupChips.length ? tn(groupChips.length, '{count} group', '{count} groups') : '',
          attentionCount ? t('{count} need attention', { count: attentionCount }) : '',
        ].filter(Boolean).join(' · ') : undefined}
      />

      <SegmentedControl<AthletesTab> ariaLabel={t('Athletes sections')} value={tab} onChange={selectTab} options={tabOptions} className="g-seg-fill g-seg-tabs self-start max-lg:self-stretch" />

      {tab === 'groups' ? <PlanningGroupsPanel /> : null}
      {tab === 'payments' ? <PlanningPaymentsPanel /> : null}
      {tab === 'health' ? <PlanningHealthDeclarationsPanel /> : null}

      {tab === 'roster' ? (
        <>
          {success ? (
            <GlassCard padding="sm" role="status" className="g-small text-g-accent-soft">{success}</GlassCard>
          ) : null}
          {error ? (
            <GlassCard padding="sm" role="alert" className="g-small text-missed">{error}</GlassCard>
          ) : null}

          <WeekProposalRow />

          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-3 max-lg:contents">
            <div className="g-athletes-sticky lg:contents">
            <div className="flex w-full min-w-0 items-center gap-2 lg:w-80">
              <label className="g-search min-w-0 flex-1">
                <Search className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="sr-only">{t('Search athletes')}</span>
                <input
                  type="search"
                  value={rosterSearch}
                  onChange={(event) => setRosterSearch(event.target.value)}
                  placeholder={t('Search athletes')}
                />
              </label>
              <button type="button" className="g-icon-btn text-g-accent shrink-0 lg:hidden" onClick={openCreate} aria-label={t('New athlete')} title={t('New athlete')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="g-chip-scroller lg:hidden" role="group" aria-label={t('Athlete filter')}>
              <button type="button" className="g-chip g-chip-sm g-glass" aria-pressed={rosterView === 'all'} onClick={() => setRosterView('all')}>
                {t('All')}
              </button>
              {roster.status === 'ready' ? (
                <button type="button" className="g-chip g-chip-sm g-glass" aria-pressed={rosterView === 'attention'} onClick={() => setRosterView('attention')}>
                  {t('To handle')}
                  <span className="g-num" dir="ltr">{attentionCount}</span>
                </button>
              ) : null}
              {roster.status === 'ready' && pausedCount > 0 ? (
                <button type="button" className="g-chip g-chip-sm g-glass" aria-pressed={rosterView === 'paused'} onClick={() => setRosterView('paused')} data-testid="athletes-filter-paused">
                  {t('On a break')}
                  <span className="g-num" dir="ltr">{pausedCount}</span>
                </button>
              ) : null}
              {sortMenu}
              <button
                type="button"
                className="g-chip g-chip-sm g-glass g-view-toggle"
                onClick={() => changeMobileView(mobileView === 'tiles' ? 'list' : 'tiles')}
                aria-label={mobileView === 'tiles' ? t('Show as a list') : t('Show as tiles')}
                title={mobileView === 'tiles' ? t('Show as a list') : t('Show as tiles')}
                data-testid="athletes-view-toggle"
              >
                {mobileView === 'tiles' ? <List className="h-4 w-4" aria-hidden="true" /> : <LayoutGrid className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            </div>

            <div className="hidden w-full min-w-0 flex-wrap items-center gap-2 lg:flex lg:w-auto" role="group" aria-label={t('Athlete filter')}>
              <button type="button" className="g-chip g-chip-sm g-glass" aria-pressed={rosterView === 'all'} onClick={() => setRosterView('all')}>
                {t('All')}
              </button>
              {roster.status === 'ready' ? (
                <>
                  <button type="button" className="g-chip g-chip-sm g-glass" aria-pressed={rosterView === 'attention'} onClick={() => setRosterView('attention')}>
                    {t('To handle')}
                    <span className="g-num" dir="ltr">{attentionCount}</span>
                  </button>
                  {pausedCount > 0 ? (
                    <button type="button" className="g-chip g-chip-sm g-glass" aria-pressed={rosterView === 'paused'} onClick={() => setRosterView('paused')}>
                      {t('On a break')}
                      <span className="g-num" dir="ltr">{pausedCount}</span>
                    </button>
                  ) : null}
                </>
              ) : null}
              {sortMenu}
            </div>

            <div className="flex w-full min-w-0 items-center justify-between gap-2 lg:contents">
              {groupChips.length > 0 ? (
                <AppSelect
                  className="min-w-0 w-36"
                  aria-label={t('Group')}
                  value={activeGroupId}
                  onChange={setGroupFilter}
                  options={groupSelectOptions}
                />
              ) : null}
              <span className="hidden flex-1 lg:block" />
              {roster.status !== 'unavailable' ? (
                // On the computer it sits in the "השבוע" column header, unless that column is hidden.
                <WeekNavigator label={t('Roster week')} weekStart={weekStart} currentWeekStart={currentWeekStart} onChange={setWeekStart} compact className={show('week') ? 'lg:hidden' : ''} />
              ) : null}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="g-btn g-btn-sm hidden lg:inline-flex" data-testid="roster-columns">
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Columns')}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} collisionPadding={16} className="z-[60] min-w-52">
                <DropdownMenuLabel>{t('Columns')}</DropdownMenuLabel>
                {(Object.keys(columnLabels) as RosterColumnId[]).map((id) => (
                  <DropdownMenuCheckboxItem
                    key={id}
                    checked={show(id)}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(checked) => changeColumn(id, Boolean(checked))}
                  >
                    {columnLabels[id]}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {roster.status === 'unavailable' ? (
            <p className="g-small g-muted m-0">{t('Weekly stats (distance, done, on target, Garmin status) are not available yet. The athlete list still works.')}</p>
          ) : roster.status === 'error' ? (
            <p className="g-small g-warn m-0" role="alert">{t('Weekly stats could not be loaded: {message}', { message: roster.message })}</p>
          ) : null}

          {selectedRosterGroup ? (
            <GlassCard padding="sm" as="section" aria-label={isCurrentWeek ? t('{name} this week', { name: selectedRosterGroup.name }) : t('{name} that week', { name: selectedRosterGroup.name })} className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">
              <span className="g-h3">{selectedRosterGroup.name}</span>
              <span className="g-small g-sub"><span className="g-num text-g-text">{selectedRosterGroup.athleteCount ?? 0}</span> {t('athletes')}</span>
              <span className="g-small g-sub"><span className="g-num text-g-text">{selectedRosterGroup.plannedCount ?? 0}</span> {t('planned')}</span>
              <PlanScoresInline scores={groupScores(selectedRosterGroup)} />
              {selectedRosterGroup.missedCount ? <span className="g-small text-missed"><span className="g-num">{selectedRosterGroup.missedCount}</span> {t('missed')}</span> : null}
            </GlassCard>
          ) : null}

          {loading ? (
            <>
              <div className="hidden lg:block"><GlassLoadingState label={t('Loading athletes...')} /></div>
              <AthleteTilesSkeleton view={mobileView} />
            </>
          ) : error && athletes.length === 0 ? (
            <GlassEmptyState
              title={t('Could not load the athletes.')}
              action={<button type="button" className="g-btn g-btn-accent" onClick={refreshAll}>{t('Try again')}</button>}
            />
          ) : rosterRows.length === 0 ? (
            <GlassEmptyState
              icon={<UserRound />}
              title={t('No athletes yet in this club.')}
              action={<button type="button" className="g-btn g-btn-accent" onClick={openCreate}>{t('New athlete')}</button>}
            />
          ) : visibleRows.length === 0 ? (
            <GlassEmptyState title={t('No athletes match these filters.')} description={t('Clear the search or pick another group.')} />
          ) : (
            <>
              <GlassCard padding="none" as="section" aria-label={t('Athletes')} className="hidden min-w-0 lg:block">
                <div className="g-table-scroll">
                  <table className="g-table g-roster-table [&_td]:px-2.5 [&_td]:py-2 [&_th]:px-2.5">
                    <thead>
                      <tr>
                        <th scope="col" className="w-12">
                          <label className="inline-flex h-9 w-9 cursor-pointer items-center justify-center">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-[var(--g-accent-strong)]"
                              checked={headerSelection === 'all'}
                              ref={(input) => { if (input) input.indeterminate = headerSelection === 'some'; }}
                              onChange={(event) => setSelectedIds((current) => setVisibleSelected(current, visibleIds, event.target.checked))}
                              aria-label={t('Select all athletes shown')}
                            />
                          </label>
                        </th>
                        <th scope="col" aria-sort={sortKey === 'name' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'} className="sticky start-12 z-[2] bg-[var(--g-card-fallback)]">
                          <button type="button" className="inline-flex items-center gap-1" onClick={() => changeSort('name')}>
                            {t('Athlete')}
                            {sortKey === 'name' ? (
                              sortDirection === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />
                            ) : null}
                          </button>
                        </th>
                        {visibleColumnIds.map((id) => {
                          const key = sortKeyOf[id];
                          const active = key !== undefined && sortKey === key;
                          return (
                            <th key={id} data-col={id} scope="col" aria-sort={key ? (active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}>
                              {id === 'week' && roster.status !== 'unavailable' ? (
                                <span className="flex items-center gap-1.5 whitespace-nowrap" data-testid="roster-week-header">
                                  <button type="button" className="inline-flex items-center gap-1" onClick={() => changeSort('week')}>
                                    {columnLabels[id]}
                                    {active ? (sortDirection === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />) : null}
                                  </button>
                                  <WeekNavigator label={t('Roster week')} weekStart={weekStart} currentWeekStart={currentWeekStart} onChange={setWeekStart} compact />
                                </span>
                              ) : key ? (
                                <button type="button" className="inline-flex items-center gap-1" onClick={() => changeSort(key)}>
                                  {columnLabels[id]}
                                  {active ? (
                                    sortDirection === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                  ) : null}
                                </button>
                              ) : columnLabels[id]}
                            </th>
                          );
                        })}
                        <th scope="col"><span className="sr-only">{t('Actions')}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row) => {
                        const athlete = athleteById.get(row.athleteId);
                        return (
                          <tr
                            key={row.athleteId}
                            className={`cursor-pointer ${selectedIds.has(row.athleteId) ? 'bg-white/[0.06]' : ''}`}
                            data-athlete-row={row.athleteId}
                            onClick={(event) => {
                              if ((event.target as HTMLElement).closest('a,button,input,label,[role="menu"],[role="menuitem"]')) return;
                              // A plain click opens the side peek (the name / avatar link and the peek's open button go to the athlete page).
                              setPeekId(row.athleteId);
                            }}
                          >
                            <td>
                              <label className="inline-flex h-9 w-9 cursor-pointer items-center justify-center">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 accent-[var(--g-accent-strong)]"
                                  checked={selectedIds.has(row.athleteId)}
                                  onChange={(event) => setSelectedIds((current) => toggleSelected(current, row.athleteId, event.target.checked))}
                                  aria-label={t('Select {name}', { name: row.name })}
                                />
                              </label>
                            </td>
                            <td className="sticky start-12 z-[1] bg-[var(--g-card-fallback)]">
                              <Link
                                to={athleteViewPath(row.athleteId)}
                                state={withBackNavigation({}, rosterBack(searchParams.toString()))}
                                className="flex min-w-0 items-center gap-3 text-g-text no-underline"
                                aria-label={t('Open {name}', { name: row.name })}
                              >
                                <AvatarWithBadge row={row} imageUrl={athlete?.profileImageUrl} size="sm" unpaid={paymentStatus.get(row.athleteId) === 'unpaid'} birthdayAge={birthdayAgeToday(athlete?.dateOfBirth, todayIso)} />
                                <span className="flex min-w-0 flex-col">
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="g-roster-name whitespace-nowrap">{row.name}</span>
                                    <PushBell row={pushStatus.get(row.athleteId)} />
                                  </span>
                                  {!show('group') ? <span className="t-caption g-sub whitespace-nowrap">{row.groupName || t('No group')}</span> : null}
                                </span>
                              </Link>
                            </td>
                            {visibleColumnIds.map((id) => { const cell = renderCell(id, row, athlete); return cell ? cloneElement(cell, { 'data-col': id }) : null; })}
                            <td className="g-roster-actions"><AthleteActionsMenu name={row.name} actions={rowMenuActions(row)} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </GlassCard>

              {roster.status === 'loading' ? <AthleteTilesSkeleton view={mobileView} /> : (
                <AthleteTilesView
                  groups={tileGroups}
                  view={mobileView}
                  todayIso={todayIso}
                  selectionMode={selectionMode}
                  selectedIds={selectedIds}
                  onOpen={(athleteId) => setPeekId(athleteId)}
                  onToggleSelect={(athleteId) => setSelectedIds((current) => toggleSelected(current, athleteId, !current.has(athleteId)))}
                  onStartSelect={(athleteId) => setSelectedIds((current) => toggleSelected(current, athleteId, true))}
                />
              )}
            </>
          )}
        </>
      ) : null}

      {selectionMode && tab === 'roster' ? (
        <FixedLayer>
        <div
          className="g-glass g-dock-floating flex min-w-0 flex-wrap items-center justify-center gap-2 rounded-g-lg border border-g-hair px-3 py-2"
          role="region"
          aria-label={t('Selected athletes')}
          data-testid="roster-bulk-bar"
        >
          <span className="g-small g-num px-1 text-g-text" aria-live="polite">{describeSelectedCount(selectedIds.size)}</span>
          {visibleIds.some((id) => !selectedIds.has(id)) ? (
            <button type="button" className="g-btn lg:hidden" onClick={() => setSelectedIds((current) => setVisibleSelected(current, visibleIds, true))} data-testid="athletes-select-all">
              <SquareCheck aria-hidden="true" />
              {t('Select all athletes shown')}
            </button>
          ) : null}
          <button type="button" className="g-btn g-btn-accent" onClick={openBulkSchedule}>
            <CalendarPlus aria-hidden="true" />
            {t('Schedule workout')}
          </button>
          <button type="button" className="g-btn" onClick={openAddToGroup} disabled={activeGroups.length === 0} title={activeGroups.length === 0 ? t('Create a group first') : undefined}>
            <Users aria-hidden="true" />
            {t('Add to group')}
          </button>
          <button type="button" className="g-btn" onClick={clearSelection}>
            <X aria-hidden="true" />
            {t('Clear')}
          </button>
        </div>
        </FixedLayer>
      ) : null}

      <AthleteForecastSheet
        clubId={clubId}
        athlete={forecastFor}
        initialDistanceKm={forecastKm}
        initialRung={forecastRung}
        onOpenRun={openForecastRun}
        onOpenChange={(open) => { if (!open) setForecastFor(null); }}
        onSetRace={({ distanceKm, goalSeconds }) => {
          if (!forecastFor) return;
          setRaceFromForecast({ athleteId: forecastFor.athleteId, distanceKm, goalTime: formatDuration(goalSeconds) });
          setForecastFor(null);
        }}
      />
      <CalendarEventDialog
        open={raceFromForecast !== null}
        onOpenChange={(open) => { if (!open) setRaceFromForecast(null); }}
        mode="coach"
        event={null}
        initialDate=""
        initialAthleteId={raceFromForecast?.athleteId}
        initialRace={raceFromForecast ? { distanceKm: raceFromForecast.distanceKm, goalTime: raceFromForecast.goalTime } : undefined}
        athletes={athletes}
        groups={groups}
        onSaved={() => { setRaceFromForecast(null); refreshAll(); }}
        onDeleted={() => setRaceFromForecast(null)}
      />

      <AthletePeek
        items={tileItems}
        // A sheet opened from the peek (status, forecast, edit, delete) takes its place and gives it back on close.
        index={peekItem && !peekCovered ? peekIndex : null}
        onIndexChange={(index) => setPeekId(index === null ? null : tileItems[index]?.row.athleteId ?? null)}
        todayIso={todayIso}
        weekStart={weekStart}
        vdot={peekItem?.row.vdot ?? null}
        chips={peekItem ? peekChips(peekItem.row) : undefined}
        openPath={peekItem ? athleteViewPath(peekItem.row.athleteId) : ''}
        linkState={withBackNavigation({}, rosterBack(searchParams.toString()))}
        onSchedule={() => { if (peekItem) openScheduleFor(peekItem.row.athleteId); }}
        onStatus={() => { if (peekItem) setStatusAthleteId(peekItem.row.athleteId); }}
        onForecast={() => { if (peekItem) setForecastFor({ athleteId: peekItem.row.athleteId, name: peekItem.row.name }); }}
      />
      <AthleteStatusSheet
        row={statusRow}
        todayIso={todayIso}
        onClose={() => {
          setStatusAthleteId(null);
          returnToAthletePage();
        }}
        onSaved={() => {
          setSuccess(t('Status saved.'));
          void loadRoster();
        }}
      />

      <Dialog open={groupDialogOpen} onOpenChange={(open) => { if (!groupSaving) setGroupDialogOpen(open); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Add to group')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('{selected}. Pick the group they join.', { selected: describeSelectedCount(selectedIds.size) })}
            </DialogDescription>
          </DialogHeader>
          <label className="g-field">
            <span className="g-field-label">{t('Group')}</span>
            <AppSelect
              aria-label={t('Group')}
              value={groupTargetId}
              onChange={(selected) => { setGroupTargetId(selected); setGroupError(''); }}
            >
              {activeGroups.map((group) => (
                <option key={group.groupId} value={group.groupId}>{group.name}</option>
              ))}
            </AppSelect>
          </label>
          {groupPlan && describeAddToGroupPreview(groupPlan) ? (
            <p className="g-small g-sub m-0">{describeAddToGroupPreview(groupPlan)}</p>
          ) : null}
          {groupError ? <p className="g-small m-0 text-missed" role="alert">{groupError}</p> : null}
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setGroupDialogOpen(false)} disabled={groupSaving}>{t('Cancel')}</button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              onClick={() => void submitAddToGroup()}
              disabled={groupSaving || !groupPlan || groupPlan.updates.length === 0}
            >
              {groupSaving ? t('Saving...') : t('Add to group')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NewAthleteSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        step={createStep}
        details={renderEditor('create')}
        groupOptions={newAthleteGroupOptions}
        groupId={createGroupId}
        onGroupChange={setCreateGroupId}
        saving={saving}
        error={createError}
        created={createdAthlete}
        onNext={() => { if (validateDetails()) { setCreateError(''); setCreateStep(1); } }}
        onBack={() => { setCreateError(''); setCreateStep(0); }}
        onCreate={() => {
          setCreateError('');
          if (!validateDetails()) { setCreateStep(0); return; }
          void saveAthlete();
        }}
      />

      <Dialog open={formOpen} onOpenChange={(open) => { if (!open) closeEdit(); }}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('Edit athlete')}</DialogTitle>
            <DialogDescription className="text-g-text-2">
              {t("Update the athlete's details and photo.")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3" ref={formBodyRef}>
            <p className="g-small g-muted m-0">
              <span aria-hidden="true" className="text-[var(--g-negative,#ff6b6b)]">*</span> {t('Required field')}
            </p>
            {renderEditor('edit')}
          </div>

          {formError ? (
            <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{formError}</Card>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-g-hair" onClick={closeEdit}>
              {t('Cancel')}
            </Button>
            <Button type="button" onClick={() => void saveAthlete()} disabled={saving}>
              {saving ? t('Saving...') : t('Save athlete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={actionErrorDialog.open}
        onOpenChange={(open) => setActionErrorDialog((current) => ({ ...current, open }))}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{actionErrorDialog.title}</DialogTitle>
            <DialogDescription className="text-g-text-2">
              {actionErrorDialog.message}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              onClick={() => setActionErrorDialog((current) => ({ ...current, open: false }))}
            >
              {t('Close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Delete athlete?')}</DialogTitle>
            <DialogDescription className="text-g-text-2">
              {deleteTargetHasGarmin
                ? t('This will permanently remove this athlete from the current club, disconnect their Garmin and delete their Garmin history.')
                : t('This will permanently remove this athlete from the current club.')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button type="button" variant="outline" className="border-g-hair" onClick={() => setDeleteTarget(null)}>
              {t('Cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={!deleteTarget || deletingAthleteId === deleteTarget.athleteId}
            >
              {deleteTarget && deletingAthleteId === deleteTarget.athleteId ? t('Deleting...') : t('Delete athlete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
