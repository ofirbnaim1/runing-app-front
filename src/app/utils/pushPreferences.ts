import { t } from '../i18n/i18n.ts';
import type { NotificationPreferencesDto } from '../api/contracts.ts';

// What a person can switch on or off in the "phone notifications" card. The set depends on the role:
// coaches (and owners/admins) hear about finished workouts and get the evening report;
// athletes hear about plan changes and get an evening reminder about tomorrow.

export type PushAudience = 'coach' | 'athlete';
/** The on/off preferences (the day and time of the suggestions push are not toggles). */
export type PushPreferenceKey = Exclude<keyof NotificationPreferencesDto, 'suggestionsReadyDay' | 'suggestionsReadyTime'>;
export type SuggestionsSchedule = Pick<NotificationPreferencesDto, 'suggestionsReadyDay' | 'suggestionsReadyTime'>;

export interface PushToggleItem {
  key: PushPreferenceKey;
  label: string;
  hint: string;
}

/** Every preference defaults to on on the server; this is what the card shows before (or without) a reply. */
export const DEFAULT_PUSH_PREFERENCES: NotificationPreferencesDto = {
  workoutCompleted: true,
  eveningReport: true,
  workoutChanges: true,
  tomorrowReminder: true,
  workoutComments: true,
  suggestionsReady: true,
  suggestionsReadyDay: 4,
  suggestionsReadyTime: '20:00',
};

/** An older backend only knows `workoutCompleted`; anything it leaves out stays at its default (on). */
export function normalizePushPreferences(value: Partial<NotificationPreferencesDto> | null | undefined): NotificationPreferencesDto {
  return {
    workoutCompleted: value?.workoutCompleted ?? DEFAULT_PUSH_PREFERENCES.workoutCompleted,
    eveningReport: value?.eveningReport ?? DEFAULT_PUSH_PREFERENCES.eveningReport,
    workoutChanges: value?.workoutChanges ?? DEFAULT_PUSH_PREFERENCES.workoutChanges,
    tomorrowReminder: value?.tomorrowReminder ?? DEFAULT_PUSH_PREFERENCES.tomorrowReminder,
    workoutComments: value?.workoutComments ?? DEFAULT_PUSH_PREFERENCES.workoutComments,
    suggestionsReady: value?.suggestionsReady ?? DEFAULT_PUSH_PREFERENCES.suggestionsReady,
    suggestionsReadyDay: value?.suggestionsReadyDay ?? DEFAULT_PUSH_PREFERENCES.suggestionsReadyDay,
    suggestionsReadyTime: value?.suggestionsReadyTime ?? DEFAULT_PUSH_PREFERENCES.suggestionsReadyTime,
  };
}

const DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** "א׳".."ש׳" chips for the day of the suggestions push, Sunday first. */
export function suggestionsDayOptions(): { day: number; label: string }[] {
  return DAY_KEYS.map((key, day) => ({ day, label: t(key) }));
}

/** Moves "HH:mm" by `minutes` (a multiple of 30), wrapping around midnight. */
export function stepSuggestionsTime(time: string | undefined, minutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
  const current = match ? Number(match[1]) * 60 + Number(match[2]) : 20 * 60;
  const slot = Math.round(current / 30) * 30;
  const next = (((slot + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

export function pushAudienceForRole(role: string | null | undefined): PushAudience {
  return (role || '').trim().toLowerCase() === 'athlete' ? 'athlete' : 'coach';
}

export function pushToggleItems(audience: PushAudience): PushToggleItem[] {
  if (audience === 'athlete') {
    return [
      {
        key: 'workoutChanges',
        label: t('Workout changes'),
        hint: t('When your coach adds, moves, edits or cancels a workout.'),
      },
      {
        key: 'tomorrowReminder',
        label: t("Evening reminder for tomorrow's workout"),
        hint: t('At 20:00, with the details of the workout.'),
      },
      {
        key: 'workoutComments',
        label: t('New comments from your coach'),
        hint: t('When your coach writes on one of your workouts.'),
      },
    ];
  }

  return [
    {
      key: 'workoutCompleted',
      label: t('When an athlete finishes a scheduled workout'),
      hint: t('A notification the moment a workout is synced.'),
    },
    {
      key: 'eveningReport',
      label: t('Daily evening report'),
      hint: t('At 19:30: how many finished, how many partly and how many did not.'),
    },
    {
      key: 'workoutComments',
      label: t('New comments from athletes'),
      hint: t('When an athlete writes on one of their workouts.'),
    },
    {
      key: 'suggestionsReady',
      label: t('Suggestions for next week are ready'),
      hint: t('Once a week, on the day and time you pick: how many athletes are short of their weekly goal.'),
    },
  ];
}

export function pushIntroText(audience: PushAudience): string {
  return audience === 'athlete'
    ? t('Get a notification on this device when your coach changes your plan, and a reminder the evening before each workout.')
    : t('Get a notification on this device when an athlete finishes a workout, plus a daily evening report.');
}
