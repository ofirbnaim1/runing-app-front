// What the activity screen calls a run. An unscheduled run has ONE tag, "Unplanned" (לא מתוכנן); a run that has
// a name of its own shows that name. Garmin's generic sport words ("Running", "ריצה", "Garmin run") are not names.
import { t } from '../i18n/i18n.ts';

const GENERIC_NAME = /^(?:(?:trail |treadmill |outdoor |indoor )?running|run|free run|garmin run|ריצה|ריצה חופשית|ריצת garmin|ריצת גרמין|ריצת שטח|ריצה על הליכון)$/i;

/** The run's own name, or null when it has none (empty or just a generic sport word). */
export function resolveOwnRunName(...candidates: Array<string | null | undefined>): string | null {
  for (const candidate of candidates) {
    const name = typeof candidate === 'string' ? candidate.trim() : '';
    if (name && !GENERIC_NAME.test(name)) return name;
  }
  return null;
}

export type ActivityHeading = {
  /** The page title. */
  title: string;
  /** True when the title itself is the "Unplanned" tag, so no second tag may be shown. */
  titleIsUnplannedTag: boolean;
};

export function buildActivityHeading({ unplanned, routeTitle, displayTitle, workoutName }: { unplanned: boolean; routeTitle?: string | null; displayTitle?: string | null; workoutName?: string | null }): ActivityHeading {
  const own = resolveOwnRunName(routeTitle, displayTitle, workoutName);
  if (own) return { title: own, titleIsUnplannedTag: false };
  return unplanned ? { title: t('Unplanned'), titleIsUnplannedTag: true } : { title: t('Workout'), titleIsUnplannedTag: false };
}
