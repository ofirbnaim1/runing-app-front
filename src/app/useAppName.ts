import { useSyncExternalStore } from 'react';
import { appName, subscribeAppName } from './brand.ts';

/** The app name, re-rendering when the club owner renames the app. */
export function useAppName(): string {
  return useSyncExternalStore(subscribeAppName, appName, appName);
}
