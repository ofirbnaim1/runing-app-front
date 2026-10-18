import type { Dictionary } from '../i18n.ts';

// Hebrew strings for wave 4: bulk Garmin send, scheduling views, library panel and picker.
export const schedulingHe: Dictionary = {
  // Bulk send to Garmin (board)
  'Send pending workouts to Garmin': 'שליחת האימונים הממתינים ל-Garmin',
  'Each workout goes to the athlete it is assigned to.': 'כל אימון נשלח למתאמן שהוא משויך אליו.',
  'Send result': 'תוצאת השליחה',
  'No workouts are waiting to be sent': 'אין אימונים שממתינים לשליחה',
  '{count} workouts waiting': { one: 'אימון אחד ממתין', two: 'שני אימונים ממתינים', other: '{count} אימונים ממתינים' },
  'Sending… {done} of {total}': 'שולח… {done} מתוך {total}',
  'Keep this window open until it finishes.': 'כדאי להשאיר את החלון פתוח עד שהשליחה מסתיימת.',
  'Send {count} workouts': { one: 'שליחת אימון אחד', two: 'שליחת שני אימונים', other: 'שליחת {count} אימונים' },
  'Retry {count} failed': { one: 'ניסיון חוזר לאימון שנכשל', two: 'ניסיון חוזר לשני האימונים שנכשלו', other: 'ניסיון חוזר ל-{count} אימונים שנכשלו' },
  '{workouts} for {athletes}': '{workouts} · {athletes}',
  '{count} workouts ready to send': { one: 'אימון אחד מוכן לשליחה', two: 'שני אימונים מוכנים לשליחה', other: '{count} אימונים מוכנים לשליחה' },
  'Ready to send': 'מוכנים לשליחה',
  'Will not be sent': 'לא יישלחו',
  'Failed': 'נכשלו',
  '{count} workouts were skipped': { one: 'אימון אחד לא נשלח', two: 'שני אימונים לא נשלחו', other: '{count} אימונים לא נשלחו' },
  'to {count} athletes': { one: 'לספורטאי/ת אחד/ת', two: 'לשני ספורטאים', other: 'ל-{count} ספורטאים' },
  'Sent {count} workouts': { one: 'נשלח אימון אחד', two: 'נשלחו שני אימונים', other: 'נשלחו {count} אימונים' },
  '{count} failed': { one: 'אחד נכשל', two: 'שניים נכשלו', other: '{count} נכשלו' },
  'Nothing was sent': 'לא נשלח דבר',
  'Not connected to Garmin': 'לא מחובר ל-Garmin',
  'Garmin connection must be renewed': 'החיבור ל-Garmin דורש חידוש',
  'Workout import is off in Garmin': 'ייבוא אימונים כבוי ב-Garmin',
  'The date has passed': 'התאריך כבר עבר',
  'The athlete is archived': 'המתאמן בארכיון',
  'Cannot be sent': 'לא ניתן לשליחה',
  'Waiting to be sent to Garmin': 'ממתין לשליחה ל-Garmin',
  'Sending to Garmin failed': 'השליחה ל-Garmin נכשלה',
  'Sent to Garmin': 'נשלח ל-Garmin',

  // Unplanned runs filter (scheduled workouts list)
  'Showing the last 31 days.': 'מוצגים 31 הימים האחרונים.',
  'Runs nobody scheduled.': 'ריצות שאף אחד לא תיזמן.',
  '{count} runs': { one: 'ריצה אחת', two: 'שתי ריצות', other: '{count} ריצות' },
  'No unplanned runs in these dates.': 'אין ריצות לא מתוכננות בתאריכים האלה.',

  // Structure chart details (hover / tap)
  'Until the lap button is pressed': 'עד לחיצה על כפתור ההקפה',
  'Repetition {index} of {total}': 'חזרה {index} מתוך {total}',
};
