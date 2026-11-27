import { t } from '../i18n/i18n.ts';
import type { NotificationPreferencesDto } from '../api/contracts.ts';

// What a person can switch on or off in the "phone notifications" card. The set depends on the role:
// coaches (and owners/admins) hear about finished workouts and messages;
// athletes hear about plan changes and get an evening reminder about tomorrow.

export type PushAudience = 'coach' | 'athlete';
export type PushPreferenceKey = keyof NotificationPreferencesDto;

export interface PushToggleItem {
  key: PushPreferenceKey;
  label: string;
  hint: string;
  /** Coach settings put the switches under "Instant". */
  group?: PushToggleGroup;
}

export type PushToggleGroup = 'instant';

/** Every preference defaults to on on the server; this is what the card shows before (or without) a reply. */
export const DEFAULT_PUSH_PREFERENCES: NotificationPreferencesDto = {
  workoutCompleted: true,
  workoutChanges: true,
  tomorrowReminder: true,
  workoutComments: true,
  birthdays: true,
};

/** An older backend only knows `workoutCompleted`; anything it leaves out stays at its default (on). */
export function normalizePushPreferences(value: Partial<NotificationPreferencesDto> | null | undefined): NotificationPreferencesDto {
  return {
    workoutCompleted: value?.workoutCompleted ?? DEFAULT_PUSH_PREFERENCES.workoutCompleted,
    workoutChanges: value?.workoutChanges ?? DEFAULT_PUSH_PREFERENCES.workoutChanges,
    tomorrowReminder: value?.tomorrowReminder ?? DEFAULT_PUSH_PREFERENCES.tomorrowReminder,
    workoutComments: value?.workoutComments ?? DEFAULT_PUSH_PREFERENCES.workoutComments,
    birthdays: value?.birthdays ?? DEFAULT_PUSH_PREFERENCES.birthdays,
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
      {
        key: 'birthdays',
        label: t('Birthday greeting'),
        hint: t('At 08:00 on your birthday.'),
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
      key: 'workoutComments',
      label: t('Messages from athletes'),
      hint: t('Chat, a note after a run and a pain report.'),
      group: 'instant',
    },
    {
      key: 'birthdays',
      label: t("An athlete's birthday"),
      hint: t('At 07:30, so you can write a greeting before 08:00.'),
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
    : t('Get a notification on this device when an athlete finishes a workout or sends a message.');
}
