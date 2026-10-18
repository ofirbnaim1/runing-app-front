import type { Dictionary } from '../i18n.ts';

// Week autofill (השלמת שבוע אוטומטית) on the coach board: suggestions, approval, weekly targets.
// Keys are the English source strings.
export const weekAutofillHe: Dictionary = {
  // Names of the runs the approval creates
  'Easy run': 'ריצה קלה',
  'Easy long run': 'ריצה ארוכה קלה',
  'Easy run · morning': 'ריצה קלה · בוקר',
  'Easy run · evening': 'ריצה קלה · ערב',

  // Board header and menu
  'Show suggestions': 'הצגת הצעות',
  'Weekly targets': 'יעדים שבועיים',
  'Approve suggestions': 'אישור הצעות',
  'Cancel suggestions': 'ביטול הצעות',
  'Approve group': 'אישור קבוצה',
  'Approve all suggestions': 'אישור כל ההצעות',
  'Approve week': 'אישור שבוע',
  '{km} km suggested for {count} athletes': {
    one: '{km} ק"מ מוצעים למתאמן אחד',
    other: '{km} ק"מ מוצעים ל-{count} מתאמנים',
  },
  '{count} with a warning': { one: 'אחד עם אזהרה', other: '{count} עם אזהרה' },

  // Athlete week summary
  'Target {km}': 'יעד {km}',
  'Set a target': 'הגדרת יעד',
  'Set a weekly target': 'הגדרת יעד שבועי',
  'Weekly target {km}. Edit': 'יעד שבועי {km}. עריכה',
  'Edit weekly target': 'עריכת יעד שבועי',
  'Weekly target (km)': 'יעד שבועי (ק"מ)',
  'Continues from the previous week': 'ממשיך מהשבוע הקודם',
  '{km} quality': '{km} איכות',
  '{km} approved': '{km} אושרו',
  '{km} suggested': '{km} מוצע',
  '{planned} of {target} planned, {suggested} suggested': '{planned} מתוך {target} מתוכננים, {suggested} מוצעים',
  Warning: 'אזהרה',
  'Quality runs are over 30% of the weekly target': 'ריצות האיכות מעל 30% מהיעד השבועי',
  'The target is more than 10% above last week': 'היעד גבוה ביותר מ-10% משבוע שעבר',
  'Cannot fit every run without breaking the limits': 'אי אפשר לשבץ את כל הריצות בלי לחרוג מהמגבלות',
  'No pace for easy runs: add a race result or max heart rate': 'אין קצב לריצות קלות: יש להוסיף תוצאת מירוץ או דופק מרבי',
  'The week is not balanced': 'השבוע לא מאוזן',
  Rebalance: 'איזון מחדש',
  'Cancel rebalance': 'ביטול איזון מחדש',

  // Ghost chips and rest days
  Morning: 'בוקר',
  Evening: 'ערב',
  'Easy · {km}': 'קל · {km}',
  'Long · {km}': 'ארוכה · {km}',
  'Suggested run for {name}: {label}. Edit': 'ריצה מוצעת עבור {name}: {label}. עריכה',
  'Rest day this week': 'יום מנוחה השבוע',
  'Cancel rest day': 'ביטול יום מנוחה',
  'Cancel rest day on {day}': 'ביטול יום מנוחה ב-{day}',
  'Added a rest day on {day}.': 'נוסף יום מנוחה ב-{day}.',
  'Cancelled the rest day on {day}.': 'יום המנוחה ב-{day} בוטל.',
  'That day is not free for a run.': 'היום הזה לא פנוי לריצה.',

  // Suggestion editor
  'Edit the suggested run': 'עריכת הריצה המוצעת',
  'Edit the long run': 'עריכת הריצה הארוכה',
  'Run split': 'חלוקת הריצה',
  'One run': 'ריצה אחת',
  'Morning + evening': 'בוקר + ערב',
  'Morning (km)': 'בוקר (ק"מ)',
  'Evening (km)': 'ערב (ק"מ)',
  'Pace per km': 'קצב לק"מ',
  'Heart rate from': 'דופק מ-',
  'Heart rate to': 'דופק עד',
  'Decrease distance': 'הקטנת מרחק',
  'Increase distance': 'הגדלת מרחק',
  'Enter a distance in km': 'יש להזין מרחק בק"מ',
  'Enter a pace such as 5:35': 'יש להזין קצב כמו 5:35',
  'Enter a heart-rate range such as 150-155': 'יש להזין טווח דופק כמו 150-155',
  'The other runs of {name} will adjust to {target}': 'שאר הריצות של {name} יתאזנו ל-{target}',

  // Approval results
  'Approved {count} runs for {athletes} athletes.': 'אושרו {count} ריצות ל-{athletes} מתאמנים.',
  'The approved runs were removed.': 'הריצות שאושרו הוסרו.',
  'Could not approve: {message}': 'לא הצלחנו לאשר: {message}',
  'Could not save: {message}': 'לא הצלחנו לשמור: {message}',

  // Weekly targets sheet
  'Target, rest days and easy-run target for every athlete.': 'יעד, ימי מנוחה ויעד לריצות קלות לכל מתאמן.',
  'Rest days apply to': 'ימי המנוחה חלים על',
  'This week only': 'השבוע הזה בלבד',
  'Every week': 'כל שבוע',
  'Quick actions': 'פעולות מהירות',
  'Group target (km)': 'יעד לקבוצה (ק"מ)',
  'Target for the selected (km)': 'יעד למסומנים (ק"מ)',
  'Apply to the group': 'החלה על הקבוצה',
  'Apply to selected': 'החלה על המסומנים',
  'Select all athletes': 'בחירת כל המתאמנים',
  'Last week target': 'יעד שבוע שעבר',
  'Last week done': 'בוצע שבוע שעבר',
  'Target (km)': 'יעד (ק"מ)',
  'Rest days': 'ימי מנוחה',
  'Easy-run target': 'יעד לריצה קלה',
  'Target for {name} (km)': 'יעד עבור {name} (ק"מ)',
  'Rest days of {name}': 'ימי מנוחה של {name}',
  'Easy-run target of {name}': 'יעד לריצה קלה של {name}',
  'Enter a target between 1 and 300 km for {name}': 'יש להזין יעד בין 1 ל-300 ק"מ עבור {name}',
};
