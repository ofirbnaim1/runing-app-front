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
};
