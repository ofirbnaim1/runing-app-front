import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the coach board studio (Library card table, card actions, folder tabs, fit lens).
export const boardStudioHe: Dictionary = {
  Repeats: 'חזרות',
  'Target by VDOT': 'יעד לפי VDOT',
  'Intensity (% of VDOT)': 'עצימות',
  'This workout has no steps yet.': 'לאימון הזה עוד אין מקטעים.',
  'Workout actions': 'פעולות על האימון',
  'Assign to {count}': 'שיבוץ ל־{count}',
  Assign: 'שיבוץ',
  'Rename folders': 'שינוי שמות תיקיות',
  'Done renaming folders': 'סיום שינוי שמות',
  'Distance for the athletes it is for': 'המרחק עבור הספורטאים שהאימון מיועד להם',
  '{name}: show how it is built': '{name}: הצגת מבנה האימון',
  // Board studio 3: targets first and the fit lens
  'Fit lens': 'עדשת התאמה',
  'Fit lens height': 'גובה עדשת ההתאמה',
  'Open in a window': 'פתיחה בחלון',
  'Lap button': 'כפתור הקפה',
  each: 'לכל אחת',
  Warnings: 'אזהרות',
  Range: 'טווח',
  'Will be skipped': 'ידולג',
  'No paces, shown by time': 'אין קצבים, יוצג לפי זמן',
  'No laps for this run': 'אין הקפות לריצה הזו',
  // A workout already run: its parts table (owner 2026-12-18)
  'Round {n}': 'סבב {n}',
  'Set {n}': 'סט {n}',
  'More than 10% over the weekly target': 'מעל 10% מהיעד השבועי',
  'No day picked yet': 'עוד לא נבחר יום',
  'Other athletes': 'ספורטאים נוספים',
  'The whole group': 'כל הקבוצה',
  'Every athlete shown. Pick days or athletes on the board to assign.': 'כל הספורטאים המוצגים. בחרו ימים או ספורטאים בלוח כדי לשבץ.',
  'Pick days or athletes, then open a workout in the Library: its paces for each of them show here. Or click a day or a workout on the board.':
    'בחרו ימים או ספורטאים ופתחו אימון בספרייה: הקצבים שלו לכל אחד מהם יופיעו כאן. או לחצו על יום או על אימון בלוח.',
  'Click a day or a cell to pick it, Ctrl/⌘-click to add more, Shift-click for a block; then “Assign to N”, or “Assign” on a Library workout.':
    'לחיצה על יום או על תא בוחרת אותו, Ctrl/⌘ מוסיף עוד, Shift בוחר גוש; אחר כך “שיבוץ ל־N”, או “שיבוץ” באימון מהספרייה.',
  'Pick a workout to open the assign flow with the picked athletes.': 'בחרו אימון כדי לפתוח את השיבוץ עם הספורטאים שנבחרו.',
  '{count} targets': { one: 'יעד אחד', two: '2 יעדים', other: '{count} יעדים' },
  '{count} will be skipped': { one: 'אחד ידולג', two: '2 ידולגו', other: '{count} ידולגו' },
  // Board studio 4: the command palette
  Results: 'תוצאות',
  'Time or distance': 'זמן או מרחק',
  'Already has a workout on this day': 'כבר יש אימון ביום הזה',
  // Drop on a day adds, drop right on an easy run merges (owner 2026-11-28)
  'Merge into one run': 'איחוד לריצה אחת',
  'Merge into one run with': 'איחוד לריצה אחת עם',
  'Merged into one run on {day}: {name}.': 'שתי הריצות אוחדו לריצה אחת ב{day}: {name}.',
  'The two runs are separate again.': 'שתי הריצות חזרו להיות נפרדות.',
  'Could not merge the runs: {message}': 'לא ניתן היה לאחד את הריצות: {message}',
};
