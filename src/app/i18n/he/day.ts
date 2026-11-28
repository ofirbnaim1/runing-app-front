import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the coach Training Day page (/planning/day). Keys are the English source strings.
export const dayHe: Dictionary = {
  // Page
  'Training day': 'יום האימונים',
  // A workout planned for another day and run on this one (25.11).
  'Planned for {date}': 'תוכנן ל־{date}',
  // A done workout shown on the day it was run leaves this trace on its planned day (coach + athlete screens).
  'Moved to {date}': 'הוזז ל־{date}',
  // Coach Home "to review" card: the day the athlete ran it (25.11), not when the run was linked.
  'Ran on {date}': 'רץ/ה ב־{date}',
  'Day summary': 'סיכום היום',
  'Training day: who did what': 'יום האימונים: מי ביצע מה',
  'Previous day': 'היום הקודם',
  'Next day': 'היום הבא',
  'Loading the training day...': 'טוענים את יום האימונים...',
  'Could not load the training day': 'לא הצלחנו לטעון את יום האימונים',
  'Could not load the training day.': 'לא הצלחנו לטעון את יום האימונים.',
  'The training day is not available yet': 'יום האימונים עדיין לא זמין',
  'The daily report will appear here once it is enabled for your club.': 'הדוח היומי יופיע כאן ברגע שיופעל עבור המועדון שלך.',
  'Day totals': 'סיכום היום',
  '{done} of {planned} athletes did their workout': '{done} מתוך {planned} ספורטאים ביצעו את האימון',
  'Team distance': 'מרחק הקבוצה',
  'vs plan on finished workouts': 'מהתוכנית באימונים שבוצעו',
  'Avg compliance': 'עמידה ממוצעת בתוכנית',
  'Unplanned runs': 'ריצות לא מתוכננות',
  'Updated {time}': 'עודכן ב-{time}',
  '{count} without a workout': {
    one: 'אחד בלי אימון',
    two: 'שניים בלי אימון',
    other: '{count} בלי אימון',
  },
  'Filter by status': 'סינון לפי סטטוס',
  'No athletes match this filter': 'אין ספורטאים שמתאימים לסינון הזה',
  'Show everyone': 'הצגת כולם',
  'No athletes in the club yet': 'עדיין אין ספורטאים במועדון',
  'Add athletes and schedule workouts to see their day here.': 'צריך להוסיף ספורטאים ולשבץ אימונים כדי לראות כאן את היום שלהם.',

  // Headline
  'No athletes in the club yet.': 'עדיין אין ספורטאים במועדון.',
  'Nobody has a workout this day.': 'אף אחד לא מתוכנן לאימון ביום הזה.',
  '{count} athletes have a workout planned': {
    one: 'ספורטאי אחד מתוכנן לאימון',
    two: 'שני ספורטאים מתוכננים לאימון',
    other: '{count} ספורטאים מתוכננים לאימון',
  },
  'Waiting on {count} athletes': {
    one: 'מחכים לספורטאי אחד',
    two: 'מחכים לשני ספורטאים',
    other: 'מחכים ל-{count} ספורטאים',
  },

  // Filters and sort
  Flagged: 'לבדיקה',
  'By status': 'לפי סטטוס',
  'By deviation': 'לפי סטייה',
  'By name': 'לפי שם',

  // Deviation
  'Exactly on plan': 'בדיוק לפי התוכנית',
  '{percent}% over the plan': '{percent}% מעל התוכנית',
  '{percent}% under the plan': '{percent}% מתחת לתוכנית',
  'Distance vs plan': 'מרחק מול תוכנית',
  'Time vs plan': 'זמן מול תוכנית',
  'Pace accuracy': 'דיוק קצב',

  // Flags
  'Pain reported': 'דווח על כאב',
  'Very hard effort': 'מאמץ קשה מאוד',
  'Missed key session': 'אימון מפתח שלא בוצע',
  'Far from the plan': 'רחוק מהתוכנית',
  'Easy run too fast': 'ריצה קלה מהירה מדי',
  'Needs a look': 'כדאי לבדוק',

  // Cards
  'Open {name} of {athlete}': 'פתיחת {name} של {athlete}',
  'Open {athlete}': 'פתיחת {athlete}',
  'Open unplanned run of {athlete}': 'פתיחת ריצה לא מתוכננת של {athlete}',
  'Unplanned run': 'ריצה לא מתוכננת',
  'No workout planned and no run recorded.': 'אין אימון מתוכנן ולא נרשמה ריצה.',

  // Hub teaser
  'Workouts today': 'אימוני היום',
  'All workouts today': 'לכל אימוני היום',
  'No workouts scheduled for today.': 'אין אימונים משובצים להיום.',
  'Not seen': 'לא נצפה',
  'No personal bests recorded yet.': 'עדיין לא הוזנו שיאים אישיים.',
};
