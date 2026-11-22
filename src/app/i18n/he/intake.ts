import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the intake questionnaire ("היכרות"): the onboarding step, the Home card and the coach's tab.
export const intakeHe: Dictionary = {
  // Onboarding step
  Intake: 'היכרות',

  // Intro
  'Let’s get to know you': 'נעים להכיר',
  'So the plan fits you exactly, your coach would like to know you a little: your routine, your sport background and what you want to reach.':
    'כדי שהתכנית תתאים בדיוק לך, המאמן רוצה להכיר אותך קצת: את השגרה, את הרקע בספורט ואת מה שחשוב לך להשיג.',
  'There are no right or wrong answers. Answer as it really is.': 'אין כאן תשובות נכונות או לא נכונות, רק מה שמתאים לך.',
  'Let’s start': 'מתחילים',
  'About 4 minutes · you can stop and go on later': 'כ-4 דקות · אפשר לעצור ולהמשיך מאוחר יותר',
  'Optional answer': 'רשות',
  'Send to the coach': 'שליחה למאמן',

  // Screens
  'About you': 'קצת עליך',
  'A few basic details.': 'כמה פרטים בסיסיים.',
  'Time for training': 'זמן לאימונים',
  'The plan fits itself to your week.': 'התכנית מתאימה את עצמה לשבוע שלך.',
  'Sports background': 'רקע בספורט',
  'Every sport you did, even years ago.': 'כל ענף שעסקת בו, גם לפני שנים.',
  'Running today': 'הריצה היום',
  'What the last three months looked like.': 'מה היה בשלושת החודשים האחרונים.',
  'Body and health': 'גוף ובריאות',
  'What helps keep you free of injuries.': 'כדי לשמור עליך בלי פציעות.',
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
  'Preferred rest day · you can pick several': 'יום מנוחה מועדף · אפשר לבחור כמה',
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
  'Tap where it was · up to {max} areas': 'סימון מקום הפציעה · עד {max} אזורים',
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
  'Did you have difficulties in training or races? Mental ones too': 'האם היו לך קשיים באימונים או במרוצים, גם מנטליים?',
  'For example: I find it hard to hold the pace at the start': 'למשל: קשה לי לשמור על קצב בהתחלה',
  'Anything else your coach should know?': 'האם יש עוד משהו שחשוב שהמאמן ידע?',

  // Finish
  'Thank you, that is all': 'תודה, סיימנו!',
  'From here your coach takes it on. This is what comes next:': 'מכאן המאמן ממשיך. ככה זה יתקדם:',
  'The questionnaire was sent': 'השאלון נשלח',
  'The answers are with {coach}': 'התשובות אצל {coach}',
  'The answers are with your coach': 'התשובות אצל המאמן',
  'Your coach builds your first week': 'המאמן בונה את השבוע הראשון',
  'From your answers and your goal': 'לפי התשובות שלך והיעד שבחרת',
  'Your first week is ready': 'השבוע הראשון מוכן',
  'It is waiting for you on the Home page': 'הוא מחכה לך בדף הבית',
  'A notification when it is ready': 'התראה כשהשבוע מוכן',
  'The workouts show on the Home page': 'האימונים יופיעו בדף הבית',
  'The workouts go to your watch': 'האימונים נשלחים לשעון',
  'Every workout reaches your Garmin by itself': 'כל אימון מגיע לשעון Garmin שלך לבד',
  'Your runs come back here': 'הריצות חוזרות לכאן',
  'After every run, its data shows in the app': 'אחרי כל ריצה, הנתונים שלה מופיעים באפליקציה',
  'To the Home page': 'לדף הבית',

  // Home card
  'Intake questionnaire': 'שאלון היכרות',
  'Your coach would like to know you a little better. 6 short screens, about 4 minutes.': 'המאמן רוצה להכיר אותך קצת יותר: 6 מסכים קצרים, כ-4 דקות.',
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
};
