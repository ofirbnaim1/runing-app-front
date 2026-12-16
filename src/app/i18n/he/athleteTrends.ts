import type { Dictionary } from '../i18n.ts';

// Coach athlete page, "Performance" tab: one period (week, 1–4 months) drives the hero, volume,
// cumulative, signals, load and the sheet of quality workouts not done.
export const athleteTrendsHe: Dictionary = {
  // periods
  'Not enough data for {period}': 'אין מספיק נתונים לטווח של {period}',
  'The first saved run is from {date}, so this range would show the same as a shorter one': 'הריצה הראשונה שנשמרה באפליקציה היא מ-{date}, ולכן כאן היו מוצגים אותם נתונים כמו בטווח קצר יותר',
  'Show {period}': 'הצגת {period}',
  'Last month': 'החודש האחרון',
  'Last 2 months': 'החודשיים האחרונים',
  'Last 4 months': '4 החודשים האחרונים',
  'The month before': 'החודש שלפני',
  'The 2 months before': 'החודשיים שלפני',
  'The 4 months before': '4 החודשים שלפני',
  '2 months': 'חודשיים',
  '4 months': '4 חודשים',

  // hero
  '{km} km more than {previous} at the same point': '{km} ק"מ יותר לעומת {previous} באותה נקודה',
  '{km} km less than {previous} at the same point': '{km} ק"מ פחות לעומת {previous} באותה נקודה',
  '{done} km · {total} planned': '{done} ק"מ · תוכננו {total}',
  'Average a week': 'ממוצע לשבוע',
  'Quality workouts': 'אימוני איכות',

  // volume
  'Is the volume steady?': 'האם הנפח יציב?',
  'Steady in most weeks:': 'יציב ברוב השבועות:',
  'Not steady:': 'לא יציב:',
  '{steady} of {closed} weeks within ±20% of the average': '{steady} מתוך {closed} שבועות בטווח ±20% מהממוצע',
  'a jump in the week of {date}': 'קפיצה בשבוע של {date}',
  'Peak week': 'שבוע שיא',

  // cumulative
  'Is there progress against the period before?': 'האם יש התקדמות לעומת התקופה שלפני?',

  // signals
  'What else to check?': 'מה עוד כדאי לבדוק?',
  'Signals to watch': 'סימנים למעקב',
  'What stands out, first': 'מה שבולט, ראשון',
  'Not enough runs yet to show signals': 'אין עדיין מספיק ריצות כדי להציג סימנים',
  'Volume jump': 'קפיצה בנפח',
  'Week {date}: {km} km against an average of {base} in the 4 weeks before': 'שבוע {date}: {km} ק"מ לעומת ממוצע {base} ב-4 השבועות שלפני',
  ' · {km} km of them unplanned': ' · {km} ק"מ מהם לא מתוכננים',
  'Steady volume': 'נפח יציב',
  'The biggest rise: week {date} against the 4 weeks before': 'העלייה הגדולה ביותר: שבוע {date} לעומת 4 השבועות שלפני',
  'No week above the 4 weeks before it': 'אין שבוע מעל 4 השבועות שלפניו',
  'Easy runs too fast': 'ריצות קלות מהירות מדי',
  'Easy runs in range': 'ריצות קלות בטווח',
  '{over} of {total}': '{over} מתוך {total}',
  'Easy runs above the heart-rate ceiling (70%: {ceiling})': 'ריצות קלות מעל תקרת הדופק (70%: {ceiling})',
  'Effort on easy runs': 'מאמץ בריצות הקלות',
  'Average "How was it?" against {previous}': 'ממוצע "איך היה?" לעומת {previous}',
  'Quality accuracy': 'דיוק באימוני האיכות',
  'Execution score of the quality workouts against {previous}': 'ציון הביצוע של אימוני האיכות לעומת {previous}',
  'Km in the longest run: last week against this week': 'ק"מ בריצה הארוכה: שבוע שעבר לעומת השבוע',
  'Km in the longest run of the week: the first week against the last': 'ק"מ בריצה הארוכה של השבוע: השבוע הראשון לעומת האחרון',
  'Days without a run': 'ימים בלי ריצה',
  'Longest in the period: {range}': 'הרצף הארוך בתקופה: {range}',
  ' · last run: {date}': ' · ריצה אחרונה: {date}',

  // missed quality sheet
  'Quality workouts not done': 'אימוני איכות שלא בוצעו',
  '{period} · {done} of {due} done': '{period} · {done} מתוך {due} בוצעו',
  'All the quality workouts in the period were done': 'כל אימוני האיכות בתקופה בוצעו',
  '{count} of {total} on {day}. Maybe move the quality to another day': '{count} מתוך {total} ב{day}. אולי כדאי להעביר את האיכות ליום אחר',
  'To all the workouts': 'לכל האימונים',

  // load, folded on the phone
  'Training load and fitness': 'עומס אימונים וכושר',
  'TRIMP, fitness and form': 'TRIMP, כושר ורעננות',

  // the bottom line on the paces
  'The bottom line': 'השורה התחתונה',
  'The paces are improving': 'הקצבים משתפרים',
  'The paces are steady': 'הקצבים יציבים',
  'A slowdown worth checking': 'יש האטה שכדאי לבדוק',
  'Not enough quality sessions to tell yet': 'עדיין אין מספיק אימוני איכות כדי לקבוע',
  'Main-part pace of each type: the first sessions of the period against the last': 'קצב החלק המרכזי בכל סוג: האימונים הראשונים בתקופה מול האחרונים',
  'A trend needs at least 3 sessions of a type in the period': 'כדי לזהות מגמה צריך לפחות 3 אימונים מאותו סוג בתקופה',
  'Steady, within the usual spread of {spread}': 'יציב, בתוך הפיזור הרגיל של {spread}',
  'Faster by {gap} per km': 'מהיר יותר ב־{gap} לק"מ',
  'Slower by {gap} per km': 'איטי יותר ב־{gap} לק"מ',
  'Worth a look': 'כדאי לבדוק',
  '{count} sessions of the type': { one: 'אימון אחד', two: 'שני אימונים', other: '{count} אימונים' },
  '{count} quality workouts not done': { one: 'אימון איכות אחד לא בוצע', two: 'שני אימוני איכות לא בוצעו', other: '{count} אימוני איכות לא בוצעו' },

  // main-part pace by week
  'Are the paces getting faster?': 'האם הקצבים משתפרים?',
  'Main-part pace by week': 'קצב החלק המרכזי לפי שבוע',
  'Work reps only, without warm-up, cool-down and rests': 'רק מקטעי העבודה, בלי חימום, שחרור ומנוחות',
  'No quality sessions or long runs with a main part in the period': 'אין בתקופה אימוני איכות או ריצות ארוכות עם חלק מרכזי',

  // runs by week
  'How did each run go?': 'איך הייתה כל ריצה?',
  'Runs by week': 'ריצות לפי שבוע',
  'Main part: work reps only. Whole run: with warm-up, cool-down and rests': 'חלק מרכזי: רק מקטעי העבודה. כל הריצה: כולל חימום, שחרור ומנוחות',
  'Run type': 'סוג ריצה',
  'plan {km}': 'תכנון {km}',
  'Loading the main parts…': 'טוען את החלקים המרכזיים…',
  'until': 'עד',
  'No runs of the chosen types': 'אין ריצות מהסוגים שנבחרו',
  'No run type chosen. Tap a type to show only it': 'לא נבחר סוג ריצה. לחיצה על סוג מציגה רק אותו',
  'Lilac background = main part': 'רקע לילך = חלק מרכזי',
  '— = no main part (easy, unplanned)': '— = אין חלק מרכזי (קל, לא מתוכנן)',
  // Phone: a card per quality run, the rest folded into one line per week (owner 2026-12-16, option B).
  '{count} easy runs': { one: 'ריצה קלה אחת', two: 'שתי ריצות קלות', other: '{count} ריצות קלות' },
  '{count} more runs': { one: 'ריצה נוספת', two: 'שתי ריצות נוספות', other: '{count} ריצות נוספות' },
  'Show list': 'הצגה',
  'Hide list': 'הסתרה',
  'More weeks': 'עוד שבועות',
  'None of the chosen types': 'אין מהסוגים שנבחרו',
};
