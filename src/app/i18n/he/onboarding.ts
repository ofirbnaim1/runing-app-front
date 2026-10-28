import type { Dictionary } from '../i18n.ts';
import { gendered } from './gendered.ts';

// Hebrew strings for the new athlete's first-run onboarding (Garmin, latest result, notifications) and the coach's side.
export const onboardingHe: Dictionary = {
  // Steps
  'Password': 'סיסמה',
  'Latest result': 'תוצאה אחרונה',
  'Notifications': 'התראות',
  '5 km': '5 ק"מ',
  '10 km': '10 ק"מ',
  'Getting started': 'מתחילים',
  'A few short steps and you are in.': 'עוד כמה צעדים קצרים ונכנסים לאפליקציה.',

  // Garmin
  'Garmin is connected': 'Garmin מחובר',
  'Your coach sends workouts to your watch, and your runs come back here by themselves.':
    'המאמן שולח אימונים לשעון, והריצות שלך חוזרות לכאן לבד.',

  // Latest result
  'Do you have a result from a race or a timed run?': 'האם יש לך תוצאה ממרוץ או מריצה מדודה?',
  'Your coach uses it to set your training paces.': 'לפי התוצאה המאמן קובע את קצבי האימון שלך.',
  'I have a result': 'יש לי תוצאה',
  '5 km, 10 km, half marathon or marathon': '5 ק"מ, 10 ק"מ, חצי מרתון או מרתון',
  'I have no result': 'אין לי תוצאה',
  'That is fine, there are other ways': 'זה בסדר, יש דרכים אחרות',
  'Your latest result': 'התוצאה האחרונה שלך',
  'This result is more than six months old. Your coach will set provisional paces from it and schedule a test run with you.':
    'התוצאה הזו מלפני יותר מחצי שנה. המאמן יקבע ממנה קצבים זמניים ויתאם איתך ריצת מבחן.',
  'Choose a distance and fill in the time and the date.': 'יש לבחור מרחק ולמלא זמן ותאריך.',

  // No result
  'No result? That is fine.': 'אין תוצאה? זה בסדר.',
  'Choose how your coach will set your paces:': 'איך המאמן יקבע את הקצבים שלך?',
  'My watch measures VO2max': 'השעון שלי מודד VO2max',
  'Your coach will set your paces from the Garmin measurement.': 'המאמן יקבע את הקצבים לפי המדידה של Garmin.',
  'I know my threshold pace': gendered('אני יודע מה קצב הסף שלי', 'אני יודעת מה קצב הסף שלי', 'אני יודע/ת מה קצב הסף שלי'),
  'The pace you can hold for about an hour of hard running.': 'הקצב שאפשר להחזיק בריצה מאומצת של כשעה.',
  'A short test run': 'ריצת מבחן קצרה',
  'Your coach will schedule one with you. Recommended if you are not sure.': 'המאמן יתאם אותה איתך. מומלץ כשלא בטוחים.',
  'Threshold pace (per km)': 'קצב סף (לק"מ)',
  'Until then, your easy runs have no target pace.': 'עד אז, לריצות הקלות אין קצב יעד.',
  'Fill in your threshold pace.': 'יש למלא את קצב הסף.',
  'Choose one of the options.': 'יש לבחור אחת מהאפשרויות.',

  // Notifications
  'Notifications are on': 'ההתראות פעילות',
  'You will get a notification when your coach sends a new workout or a message.':
    'תגיע אליך התראה כשהמאמן שולח אימון חדש או הודעה.',
  'Turning on...': 'מפעיל...',
  'Notifications are blocked in the browser settings. You can turn them on later in You.':
    'ההתראות חסומות בהגדרות הדפדפן. אפשר להפעיל אותן בהמשך במסך אני.',
  'On iPhone, notifications work only from the app on the home screen: in Safari tap Share, then "Add to Home Screen", and open the app from there.':
    'באייפון, התראות עובדות רק מהאפליקציה שבמסך הבית: בספארי לוחצים על שיתוף, אחר כך על "הוספה למסך הבית", ופותחים את האפליקציה משם.',
  'This browser does not support notifications. You can turn them on later from your phone, in You.':
    'הדפדפן הזה לא תומך בהתראות. אפשר להפעיל אותן בהמשך מהטלפון, במסך אני.',

  // Done
  'You are all set': 'הכול מוכן',
  'Your coach will review the result and set your training paces.': 'המאמן יעבור על התוצאה ויקבע את קצבי האימון שלך.',
  'Your coach will set provisional paces from this result and schedule a test run with you.':
    'המאמן יקבע מהתוצאה קצבים זמניים ויתאם איתך ריצת מבחן.',
  'Your coach will set your paces from the VO2max your watch measures.': 'המאמן יקבע את הקצבים לפי ה-VO2max שהשעון מודד.',
  'Your coach will review your threshold pace and set your training paces.': 'המאמן יעבור על קצב הסף ויקבע את קצבי האימון שלך.',
  'Your coach will schedule a short test run with you to set your paces.': 'המאמן יתאם איתך ריצת מבחן קצרה כדי לקבוע את הקצבים.',
  'Your coach will set your training paces.': 'המאמן יקבע את קצבי האימון שלך.',

  // Coach side
  'Asked for a test run': 'ביקש/ה ריצת מבחן',
  'Schedule a test run': 'תיאום ריצת מבחן',
  'Sign-up result, older than six months · provisional paces': 'תוצאה מההרשמה, מלפני יותר מחצי שנה · קצבים זמניים',
  'Entered by the athlete at sign-up': 'הוזן בהרשמה',
};
