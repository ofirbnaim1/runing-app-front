// Sign-in form values and checks. Pure so it is unit-tested.
//
// iOS / password-manager autofill can fill the fields without firing change events, so React
// state may still be empty when the person taps Sign in. The submit handler reads the values
// from the form elements and falls back to state only when the form has none.

import { t } from '../i18n/i18n.ts';

export type LoginCredentials = { email: string; password: string };

export type LoginFieldProblem = { field: 'email' | 'password'; message: string };

type FormValueSource = { get(name: string): unknown } | null | undefined;

function readField(source: FormValueSource, name: string): string {
  const value = source?.get(name);
  return typeof value === 'string' ? value : '';
}

/** Values from the submitted form (FormData-like), else the values held in state. */
export function readLoginCredentials(source: FormValueSource, fallback: LoginCredentials): LoginCredentials {
  const email = readField(source, 'email').trim() || fallback.email.trim();
  // Passwords are sent as typed; only an all-empty value falls back.
  const password = readField(source, 'password') || fallback.password;
  return { email, password };
}

/** The first missing field, or null when both are filled in. */
export function findLoginProblem({ email, password }: LoginCredentials): LoginFieldProblem | null {
  if (!email.trim()) {
    return { field: 'email', message: t('Enter your email address.') };
  }
  if (!password) {
    return { field: 'password', message: t('Enter your password.') };
  }
  return null;
}
