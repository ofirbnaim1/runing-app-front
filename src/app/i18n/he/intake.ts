import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the intake questionnaire ("היכרות"): the onboarding step, the Home card and the coach's tab.
export const intakeHe: Dictionary = {
  // Onboarding step
  Intake: 'היכרות',

  // Intro
  'Let’s get to know you': 'נכיר קצת',
  'The plan is built around your life. A few short questions help your coach see where to start.':
    'התכנית נבנית סביב החיים שלך. כמה שאלות קצרות עוזרות למאמן להבין מאיפה מתחילים.',
  'Let’s start': 'מתחילים',
  'About 4 minutes · you can stop and go on later': 'כ-4 דקות · אפשר לעצור ולהמשיך אחר כך',
  'Optional answer': 'רשות',
  'Send to the coach': 'שליחה למאמן',

  // Screens
  'About you': 'עליך',
  'A few basic details.': 'כמה פרטים בסיסיים.',
  'Time for training': 'הזמן לאימונים',
  'The plan fits itself to your week.': 'התכנית מתאימה את עצמה לשבוע שלך.',
  'Sports background': 'רקע בספורט',
  'Every sport you did, even years ago.': 'כל ענף שעסקת בו, גם לפני שנים.',
  'Running today': 'הריצה היום',
  'What the last three months looked like.': 'מה היה בשלושת החודשים האחרונים.',
  'Body and health': 'גוף ובריאות',
  'What helps keep you free of injuries.': 'מה שעוזר לשמור עליך בלי פציעות.',
  'Where you want to get to.': 'לאן רוצים להגיע.',

  // 1. About you
  City: 'עיר מגורים',
  Occupation: 'עיסוק',
  'Height (cm)': 'גובה (ס"מ)',
  'Weight (kg)': 'משקל (ק"ג)',
  'How many hours do you sleep a night, on average?': 'כמה שעות ישנים בלילה, בממוצע?',
  'Less than 6': 'פחות מ-6',
  'More than 8': 'יותר מ-8',

  // 2. Time for training
  'How many hours a week can you give to sport?': 'כמה שעות בשבוע אפשר להקדיש לספורט?',
  'Up to 3': 'עד 3',
  'More than 10': 'יותר מ-10',
  'Preferred rest day · you can pick several': 'יום מנוחה מועדף · אפשר כמה',
  'No preference': 'אין העדפה',
  'Do you have access to a gym?': 'האם יש לך גישה לחדר כושר?',
  'Other things that take time and energy': 'עוד דברים שלוקחים זמן ואנרגיה',
  'Kids, shifts, hobbies…': 'ילדים, משמרות, תחביבים…',

  // 3. Sports background
  'Sports you did': 'באילו ענפים עסקת?',
  'Tap again to mark ★ your main sport': 'לחיצה נוספת מסמנת ★ ענף מרכזי',
  Football: 'כדורגל',
  Basketball: 'כדורסל',
  Swimming: 'שחייה',
  Cycling: 'אופניים',
  Gym: 'חדר כושר',
  CrossFit: 'קרוספיט',
  'Yoga / Pilates': 'יוגה / פילאטיס',
  'Martial arts': 'אומנויות לחימה',
  'I did not do any sport': 'לא עסקתי בספורט',
  'Which sport?': 'איזה ענף?',
  'How many years in {sport}?': 'כמה שנים ב{sport}?',
  'How many years in your main sport?': 'כמה שנים בענף המרכזי?',
  'Less than a year': 'פחות משנה',
  'Did you run regularly in the past?': 'האם רצת בעבר באופן קבוע?',
  'Tell us briefly': 'ספרו בקצרה',

  // 4. Running today
  'Did you run in the last three months?': 'האם רצת בשלושת החודשים האחרונים?',
  'How many runs a week?': 'כמה ריצות בשבוע?',
  'Km per week, on average': 'ק"מ בשבוע, בממוצע',
  'The longest run': 'הריצה הארוכה ביותר',
  'Your results': 'התוצאות שלך',
  'Remove the result': 'הסרת התוצאה',
  'Add a result': 'הוספת תוצאה',
  'Fill in the km per week.': 'יש למלא את מספר הק"מ בשבוע.',

  // 5. Body and health
  'Were you ever injured doing sport?': 'האם נפצעת בעבר מפעילות ספורט?',
  'Tap where it was · up to {max} areas': 'אפשר לסמן איפה · עד {max} אזורים',
  'What happened and when': 'מה קרה ומתי',
  'Do you do strength training?': 'האם יש לך אימוני כוח או חיזוקים?',
  'How often?': 'באיזו תדירות?',
  'Once a week': 'פעם בשבוע',
  Twice: 'פעמיים',
  '3 or more': '3 ומעלה',
  'What exactly': 'מה בדיוק',
  'When did you last replace your running shoes?': 'מתי החלפת נעלי ריצה לאחרונה?',
  'Less than 3 months': 'פחות מ-3 חודשים',
  '3–6 months': '⁦3–6⁩ חודשים',
  '6–12 months': '⁦6–12⁩ חודשים',
  'More than a year': 'יותר משנה',
  'I have no running shoes': 'אין לי נעלי ריצה',

  // 6. The goal
  'What is your goal?': 'מה היעד שלך?',
  'A specific race': 'מרוץ מסוים',
  'Improve a result': 'שיפור תוצאה',
  'Start running': 'להתחיל לרוץ',
  'Get back in shape': 'לחזור לכושר',
  'Health and routine': 'בריאות ושגרה',
  'What is the goal?': 'מה היעד?',
  'Race name': 'שם המרוץ',
  'Race goal time': 'זמן יעד',
  'Fill in the race date.': 'יש למלא את תאריך המרוץ.',
  'Did you have difficulties in training or races? Mental ones too': 'האם היו לך קשיים באימונים או בתחרויות? גם מנטליים',
  'For example: I find it hard to hold the pace at the start': 'למשל: קשה לי לשמור על קצב בהתחלה',
  'Anything else your coach should know?': 'עוד משהו שחשוב שהמאמן ידע?',

  // Finish
  'What happens now': 'מה קורה עכשיו',
  'It is all with your coach now. This is how it goes on:': 'הכול אצל המאמן. ככה זה ימשיך:',
  'The questionnaire was sent to {coach}': 'השאלון נשלח ל{coach}',
  'The questionnaire was sent to your coach': 'השאלון נשלח למאמן',
  'Your runs from Garmin are already syncing': 'הריצות מ-Garmin כבר מסתנכרנות',
  'Your first week is waiting for you': 'השבוע הראשון מחכה לך',
  'Your first week arrives by {when}, with a notification': 'השבוע הראשון יגיע עד {when}, עם התראה',
  'Your first week arrives soon, with a notification': 'השבוע הראשון יגיע בקרוב, עם התראה',
  'The workouts also appear on your watch': 'האימונים יופיעו גם בשעון',
  'To the Home page': 'לדף הבית',

  // Home card
  'Intake questionnaire': 'שאלון היכרות',
  'Your coach would like to know you a little better. 6 short screens, about 4 minutes.': 'המאמן ביקש להכיר אותך קצת יותר. 6 מסכים קצרים, כ-4 דקות.',
  'Fill in the questionnaire': 'למילוי השאלון',

  // Coach side
  'Filled in the intake questionnaire': 'מילא/ה שאלון היכרות',
  'Filled in on {date}': 'מולא ב-{date}',
  'From the old form': 'מהטופס הישן',
  '{name} has not filled in the questionnaire yet.': '{name} עדיין לא מילא/ה את השאלון.',
  'Update requested on {date}': 'נשלחה בקשת עדכון ב-{date}',
  'Ask for an update': 'בקשת עדכון שאלון',
  'Ask to fill it in': 'בקשה למלא את השאלון',
  'A request was sent to {name}': 'נשלחה בקשה ל{name}',
  'Filled on the profile: {fields}': 'נכנס לפרופיל: {fields}',
  'Welcome line for a new athlete': 'שורת פתיחה לספורטאי חדש',
  'For example: Glad you joined. Answer freely, there are no wrong answers.': 'למשל: שמח שהצטרפת. עונים בחופשיות, אין תשובות לא נכונות.',
  'Shown on the first screen of the questionnaire, with your name.': 'מוצגת במסך הראשון של השאלון, עם השם שלך.',
  'Your name as athletes see it': 'השם שלך כפי שהספורטאים רואים',
  'The first week arrives within (days)': 'השבוע הראשון יגיע תוך (ימים)',
};
