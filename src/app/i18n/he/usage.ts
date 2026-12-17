import type { Dictionary } from '../i18n.ts';

// Hebrew strings of the coach's "שימוש באפליקציה" card on Today (AppUsageCard.tsx, 2026-12-14).
// The screen names are the names the athlete sees on each screen.
export const usageHe: Dictionary = {
  'App usage': 'שימוש באפליקציה',
  'Which screens your athletes open': 'אילו מסכים הספורטאים פותחים',
  'Last {count} days': '{count} הימים האחרונים',
  '{count} opens': { one: 'פתיחה אחת', two: 'שתי פתיחות', other: '{count} פתיחות' },
  '{opened} of {total} athletes': '{opened} מתוך {total} ספורטאים',
  'Last opened {date}': 'פתיחה אחרונה {date}',
  'Did not open · {count}': 'לא פתחו · {count}',
  'Did not open the app · {count}': 'לא פתחו את האפליקציה · {count}',
  'No screen was opened in this period': 'אף מסך לא נפתח בתקופה הזו',
  'Counting starts once this version reaches the athletes': 'הספירה מתחילה מהרגע שהגרסה הזו מגיעה לספורטאים',
  'Could not load the usage numbers': 'נתוני השימוש לא נטענו',
  'All screens': 'כל המסכים',
  'Planned workout page': 'עמוד האימון המתוכנן',
  'Run page': 'עמוד הריצה',
  'Progress screen': 'התקדמות',
  'Strength workouts': 'אימוני כוח',
  'Strength · {name}': 'אימון כוח · {name}',
  'Profile screen': 'אני',
  'Past runs screen': 'ייבוא היסטוריית ריצות',
  'Tips corner': 'פינת הטיפים',
};
