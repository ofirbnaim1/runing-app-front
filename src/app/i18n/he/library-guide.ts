import type { Dictionary } from '../i18n.ts';

// The Library guide (ⓘ in the Library header): workout types, naming rules, notation and the intensity legend.
// Keys are the English source strings of components/planning/library-guide-data.ts and LibraryGuide.tsx.
export const libraryGuideHe: Dictionary = {
  'Library guide': 'מדריך הספרייה',
  'Codes, names and notation of the Library workouts.': 'קודים, שמות וסימונים של אימוני הספרייה.',
  'Open the Library guide': 'פתיחת מדריך הספרייה',
  'Symbol': 'סימן',
  'Meaning': 'משמעות',
  'Example': 'דוגמה',

  // Section titles
  'Workout types': 'סוגי אימון',
  'How names are built': 'איך נבנה שם אימון',
  'Notation': 'סימונים',
  'Intensity legend': 'מקרא עצימות',

  // What each type includes
  'Alternating running and walking, to build endurance step by step or to return from injury.': 'ריצה והליכה לסירוגין, לבניית סיבולת בהדרגה או לחזרה מפציעה.',
  'Continuous easy running at conversation pace; the base of the training week.': 'ריצה קלה ורציפה בקצב שיחה; הבסיס של שבוע האימונים.',
  'A short, very slow run after a hard session or a race.': 'ריצה קצרה ואיטית מאוד אחרי אימון קשה או מירוץ.',
  'The long continuous run of the week at an easy pace, sometimes with a faster finish.': 'הריצה הארוכה והרציפה של השבוע בקצב קל, לפעמים עם סיום מהיר יותר.',
  'Marathon pace work: long blocks at the goal pace of the marathon.': 'עבודה בקצב מרתון: קטעים ארוכים בקצב היעד של המרתון.',
  'Half-marathon pace work: long blocks at the goal pace of the half marathon.': 'עבודה בקצב חצי מרתון: קטעים ארוכים בקצב היעד של חצי המרתון.',
  'One continuous run at a comfortably hard pace, close to threshold, without breaks.': 'ריצה רציפה אחת בקצב קשה בנוחות, קרוב לקצב סף, בלי הפסקות.',
  'Repeats or blocks at threshold pace with short recoveries, for example 3 blocks of 10 minutes.': 'חזרות או קטעים בקצב סף עם התאוששות קצרה, למשל 3 קטעים של 10 דקות.',
  'Fast repeats at 10K, interval or repetition pace with recovery, usually 400 to 2000 meters each.': 'חזרות מהירות בקצב 10K, אינטרוולים או חזרות מהירות עם התאוששות, בדרך כלל 400 עד 2000 מטר כל אחת.',
  'A run with free or structured changes of pace by time, for example one fast minute and one easy minute.': 'ריצה עם שינויי קצב חופשיים או מובנים לפי זמן, למשל דקה מהירה ודקה קלה.',
  'A run that gets faster step by step, each part quicker than the one before.': 'ריצה שהקצב בה עולה בהדרגה, כל קטע מהיר מקודמו.',
  'Short or long uphill repeats with a jog or walk down to recover.': 'חזרות עלייה קצרות או ארוכות, עם ריצה קלה או הליכה בירידה להתאוששות.',
  'Short fast repeats of about 100 meters with full recovery, for form and speed.': 'חזרות קצרות ומהירות של כ-100 מטר עם התאוששות מלאה, לטכניקה ולמהירות.',
  'A fitness test or time trial, used to measure the athlete and update the VDOT.': 'מבחן כושר או ניסיון זמן, למדידת הספורטאי/ת ועדכון ה-VDOT.',
  'A race or competition, including its warm-up and cool-down.': 'מירוץ או תחרות, כולל החימום והשחרור שלה.',

  // Naming rules
  'An automatic name has three parts joined by dots: TYPE·main block·total.': 'שם אוטומטי בנוי משלושה חלקים המחוברים בנקודה: סוג·מקטע ראשי·סה"כ.',
  'The type is a four-letter code, one per workout type.': 'הסוג הוא קוד בן ארבע אותיות, אחד לכל סוג אימון.',
  'The main block is the central set of the workout, never the warm-up or the cool-down.': 'המקטע הראשי הוא הסט המרכזי של האימון, אף פעם לא החימום או השחרור.',
  'The total is the whole session in KM with one decimal.': 'הסה"כ הוא כל האימון בק"מ (KM) עם ספרה אחת אחרי הנקודה.',
  'A ~ before the total means it is an estimate, because some step is timed. No ~ means every step is measured by distance.': 'הסימן ~ לפני הסה"כ אומר שזו הערכה, כי יש מקטע לפי זמן. בלי ~ כל המקטעים נמדדים לפי מרחק.',
  'The total is left out when it only repeats a plain distance, for example LONG·18K.': 'הסה"כ לא מופיע כשהוא רק חוזר על מרחק פשוט, למשל LONG·18K.',

  // Notation
  'Kilometers': 'קילומטרים',
  'A bare number is meters': 'מספר בלי אות הוא מטרים',
  'Minutes': 'דקות',
  'Seconds': 'שניות',
  'Repeat the part in brackets N times': 'חזרה על החלק שבסוגריים N פעמים',
  'Recovery that follows the effort': 'התאוששות שבאה אחרי המאמץ',
  'Walk, written after the size': 'הליכה, נכתבת אחרי הגודל',
  'Standing rest, written after the size': 'עמידה במקום, נכתבת אחרי הגודל',
  'Intensity of the step (E M HM T 10K I R)': 'עצימות המקטע (E M T 10K I R)',
  'Continuous change of pace inside one step': 'שינוי קצב רציף בתוך מקטע אחד',
  'A set of repeats, with a recovery between the sets': 'סט של חזרות, עם התאוששות בין הסטים',

  // Intensity legend
  'Easy, conversational running.': 'ריצה קלה, בקצב שיחה.',
  'The pace of a marathon.': 'הקצב של מרתון.',
  'A comfortably hard pace the athlete can hold for about an hour.': 'קצב קשה בנוחות שהספורטאי/ת יכול/ה להחזיק כשעה.',
  'The pace of a half marathon, between marathon and threshold pace.': 'הקצב של חצי מרתון, בין קצב מרתון לקצב סף.',
  'The pace of a 10K race, between threshold and interval pace.': 'הקצב של מירוץ 10K, בין קצב סף לקצב אינטרוולים.',
  'The pace of a 5K race, between 10K and interval pace.': 'הקצב של מירוץ 5K, בין קצב 10K לקצב אינטרוולים.',
  'Hard repeats of up to five minutes, close to the maximal aerobic effort.': 'חזרות קשות של עד חמש דקות, קרוב למאמץ האירובי המרבי.',
  'Fast, short repeats with long recoveries, for speed and form.': 'חזרות קצרות ומהירות עם התאוששות ארוכה, למהירות ולטכניקה.',
};
