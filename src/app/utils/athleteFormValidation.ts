// Required-field checks of the coach's create / edit athlete form. Pure: every missing field is reported
// at once so the form can mark each one under its own input instead of showing one general message.
import { t } from '../i18n/i18n.ts';

export type IdentityFieldErrors = Partial<Record<'firstName' | 'lastName' | 'email', string>>;

export const REQUIRED_ATHLETE_FIELDS = ['firstName', 'lastName', 'email', 'basePace'] as const;

export type MissingRequired = IdentityFieldErrors & { basePace?: string };

export function findMissingRequired(input: { firstName: string; lastName: string; email: string; basePace: string }): MissingRequired {
  const missing: MissingRequired = {};
  if (!input.firstName.trim()) missing.firstName = t('First name is required.');
  if (!input.lastName.trim()) missing.lastName = t('Last name is required.');
  if (!input.email.trim()) missing.email = t('Email is required.');
  if (!input.basePace.trim()) missing.basePace = t('Threshold pace is required.');
  return missing;
}
