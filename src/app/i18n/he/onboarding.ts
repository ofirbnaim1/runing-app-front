import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the new athlete's first-run onboarding (Garmin, latest result, notifications) and the coach's side.
export const onboardingHe: Dictionary = {
  // Steps
  'Password': 'סיסמה',
  'Latest result': 'תוצאה אחרונה',
  'Notifications': 'התראות',
  '5 km': '5 ק"מ',
  '10 km': '10 ק"מ',
  '15 km': '15 ק"מ',
  'Getting started': 'מתחילים',
  'A few short steps and you are in.': 'עוד כמה צעדים קצרים ונכנסים לאפליקציה.',

  // Garmin
  'Garmin is connected': 'Garmin מחובר',
  'Your coach sends workouts to your watch, and your runs come back here by themselves.':
    'המאמן שולח אימונים לשעון, והריצות שלך חוזרות לכאן לבד.',

  // Latest result
  'Do you have a result from a race or a timed run?': 'האם יש לך תוצאה ממרוץ או מריצה מדודה?',
  'Your coach uses it to set your training paces.': 'לפי התוצאה המאמן קובע את קצבי האימון שלך.',
  'Your latest result': 'התוצאה האחרונה שלך',
  'Choose a distance and fill in the time and the date.': 'יש לבחור מרחק ולמלא זמן ותאריך.',

  // No result
  'Do you know your threshold pace?': 'האם ידוע לך קצב הסף שלך?',
  'The pace you can hold for about an hour of hard running.': 'הקצב שאפשר להחזיק בריצה מאומצת של כשעה.',
  'No, I will enter my easy pace': 'לא, אזין קצב קל',
  'Threshold pace (per km)': 'קצב סף (לק"מ)',
  'Easy pace (per km)': 'קצב קל (לק"מ)',
  'A pace you can hold a conversation at while running.': 'קצב שאפשר לנהל בו שיחה תוך כדי ריצה.',
  'An easy pace is between 4:00 and 12:00 per km.': 'קצב קל הוא בין 4:00 ל-12:00 לק"מ.',
  'Fill in your threshold pace.': 'יש למלא את קצב הסף.',
  'Fill in your easy pace.': 'יש למלא את הקצב הקל.',
  'Choose one of the options.': 'יש לבחור אחת מהאפשרויות.',

  // Notifications
  'You will get a notification when your coach sends a new workout or a message.':
    'תגיע אליך התראה כשהמאמן שולח אימון חדש או הודעה.',
  'Turning on...': 'מפעיל...',
  'You can change the notification settings at any time in your personal settings, in You.':
    'אפשר לשנות את הגדרות ההתראות בכל עת בהגדרות האישיות, במסך אני.',
  'On iPhone, notifications work only from the app on the home screen: in Safari tap Share, then "Add to Home Screen", and open the app from there.':
    'באייפון, התראות עובדות רק מהאפליקציה שבמסך הבית: בספארי לוחצים על שיתוף, אחר כך על "הוספה למסך הבית", ופותחים את האפליקציה משם.',
  'This browser does not support notifications. You can turn them on later from your phone, in You.':
    'הדפדפן הזה לא תומך בהתראות. אפשר להפעיל אותן בהמשך מהטלפון, במסך אני.',

  // Done
  'All done, everything is ready': 'סיימנו, הכול מוכן',

  // Coach side
  '{who} entered a result when signing up to the app on {entered}': '{who} הזין/ה תוצאה בהרשמה לאפליקציה ב-{entered}',
  '{who} entered a result when signing up to the app': '{who} הזין/ה תוצאה בהרשמה לאפליקציה',
  'The pace is worked out from this result (VDOT {vdot}). The result is more than six months old, so the pace is provisional.':
    'הקצב חושב מהתוצאה הזו (VDOT {vdot}). התוצאה ישנה מחצי שנה, ולכן הקצב זמני.',
  'The pace is worked out from this result. The result is more than six months old, so the pace is provisional.':
    'הקצב חושב מהתוצאה הזו. התוצאה ישנה מחצי שנה, ולכן הקצב זמני.',
  '{who} entered this when signing up to the app on {entered}': '{who} הזין/ה בהרשמה לאפליקציה ב-{entered}',
  '{who} entered this when signing up to the app': '{who} הזין/ה בהרשמה לאפליקציה',
  'easy pace {pace} (VDOT {vdot})': 'קצב קל {pace} (VDOT {vdot})',
};
