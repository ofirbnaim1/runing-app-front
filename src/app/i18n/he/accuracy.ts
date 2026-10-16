import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the pace / distance accuracy explanation. Keys are the English source strings.
export const accuracyHe: Dictionary = {
  'How is this calculated?': 'איך זה מחושב?',
  'Pace accuracy': 'דיוק קצב',
  'Distance accuracy': 'דיוק מרחק',
  'Got it': 'הבנתי',
  'Pace accuracy only looks at steps you ran at a target pace. Each step is graded by how close its average pace was to the target: full marks inside the allowed margin, falling to zero at twice the margin. Longer steps count for more than short ones. Skipped steps and heart-rate steps are not included.':
    'דיוק הקצב בודק רק שלבים שרצת בקצב יעד. כל שלב מקבל ציון לפי הקרבה של הקצב הממוצע שלו ליעד: ציון מלא בתוך הטווח המותר, שיורד בהדרגה עד אפס כשהסטייה כפולה מהטווח. שלב ארוך משפיע יותר משלב קצר. שלבים שלא בוצעו ושלבים עם יעד דופק לא נכללים בחישוב.',
  'Distance accuracy compares the distance you ran in the planned steps with the planned distance of those steps. A jog before or after the workout is ignored. Steps planned by time are measured at their target pace.':
    'דיוק המרחק משווה את המרחק שרצת בשלבי האימון למרחק המתוכנן באותם שלבים. ריצת שחרור לפני האימון או אחריו לא נספרת. שלבים שתוכננו לפי זמן נמדדים לפי קצב היעד שלהם.',
};
