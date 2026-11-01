import { t } from '../i18n/i18n.ts';
import type { NotificationPreferencesDto } from '../api/contracts.ts';

// What a person can switch on or off in the "phone notifications" card. The set depends on the role:
// coaches (and owners/admins) hear about finished workouts and get the evening report;
// athletes hear about plan changes and get an evening reminder about tomorrow.

export type PushAudience = 'coach' | 'athlete';
export type PushPreferenceKey = keyof NotificationPreferencesDto;

export interface PushToggleItem {
  key: PushPreferenceKey;
  label: string;
  hint: string;
  /** Coach settings group them: sent at once, or once a day as a summary. */
  group?: PushToggleGroup;
}

export type PushToggleGroup = 'instant' | 'summary';

/** Every preference defaults to on on the server; this is what the card shows before (or without) a reply. */
export const DEFAULT_PUSH_PREFERENCES: NotificationPreferencesDto = {
  workoutCompleted: true,
  eveningReport: true,
  workoutChanges: true,
  tomorrowReminder: true,
  workoutComments: true,
};

/** An older backend only knows `workoutCompleted`; anything it leaves out stays at its default (on). */
export function normalizePushPreferences(value: Partial<NotificationPreferencesDto> | null | undefined): NotificationPreferencesDto {
  return {
    workoutCompleted: value?.workoutCompleted ?? DEFAULT_PUSH_PREFERENCES.workoutCompleted,
    eveningReport: value?.eveningReport ?? DEFAULT_PUSH_PREFERENCES.eveningReport,
    workoutChanges: value?.workoutChanges ?? DEFAULT_PUSH_PREFERENCES.workoutChanges,
    tomorrowReminder: value?.tomorrowReminder ?? DEFAULT_PUSH_PREFERENCES.tomorrowReminder,
    workoutComments: value?.workoutComments ?? DEFAULT_PUSH_PREFERENCES.workoutComments,
  };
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
      group: 'instant',
    },
    {
      key: 'eveningReport',
      label: t('Daily evening report'),
      hint: t('At 19:30: how many finished, how many partly and how many did not.'),
      group: 'summary',
    },
    {
      key: 'workoutComments',
      label: t('Messages from athletes'),
      hint: t('Chat, a note after a run and a pain report.'),
      group: 'instant',
    },
  ];
}

/** Coach notifications with no switch: they always arrive while notifications are on for the device. */
export function pushAlwaysSentItems(audience: PushAudience): string[] {
  if (audience === 'athlete') return [];
  return [
    t('An athlete marks days away'),
    t('An athlete finishes the first sign-up'),
    t('An athlete moves to the new address'),
  ];
}

export function pushIntroText(audience: PushAudience): string {
  return audience === 'athlete'
    ? t('Get a notification on this device when your coach changes your plan, and a reminder the evening before each workout.')
    : t('Get a notification on this device when an athlete finishes a workout, plus a daily evening report.');
}
