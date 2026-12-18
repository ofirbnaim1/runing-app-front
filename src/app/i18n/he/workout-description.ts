import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the workout description the builder suggests (workout-description.ts).
export const workoutDescriptionHe: Dictionary = {
  // Purpose of each workout type
  'Running and walking in turns. The walks are part of the workout, not a break: they let you keep going longer and come back fresh.':
    'ריצה והליכה לסירוגין. ההליכות הן חלק מהאימון ולא הפסקה, והן מה שמאפשר להמשיך לאורך זמן ולחזור לכל קטע ריצה רענן.',
  'An easy run at a pace you can talk at. It builds the aerobic base without tiring the body, so keep it relaxed even when you feel great.':
    'ריצה קלה בקצב שאפשר לדבר בו. היא בונה את הבסיס האירובי בלי להעייף את הגוף, אז כדאי לשמור עליה רגועה גם כשמרגישים מצוין.',
  'A short, calm recovery run. The goal is to get blood flowing to the legs after a hard day, not to train, so slower is better.':
    'ריצת התאוששות קצרה ורגועה. המטרה היא להזרים דם לרגליים אחרי יום קשה, לא להתאמן, אז לאט יותר זה טוב יותר.',
  'Short, fast repeats to sharpen speed, form and running economy. Run fast but loose, and rest enough for every repeat to be a good one.':
    'חזרות קצרות ומהירות לחידוד המהירות, הטכניקה וחסכוניות הריצה. רצים מהר אבל משוחררים, ונחים מספיק כדי שכל חזרה תהיה איכותית.',
  'Intervals to raise your VO2max, the most oxygen your body can use. The effort is hard but controlled, and the recoveries matter as much as the repeats.':
    'אינטרוולים לשיפור ה-VO2max, כמות החמצן המרבית שהגוף מנצל. המאמץ קשה אבל בשליטה, וההתאוששות בין החזרות חשובה בדיוק כמו החזרות עצמן.',
  'A fartlek, playing with pace. Switch between faster and calmer stretches by feel, without staring at the watch.':
    'פארטלק, משחק עם הקצב. מחליפים בין קטעים מהירים לרגועים לפי התחושה, בלי להסתכל כל הזמן על השעון.',
  'A Progression run. Start calm and pick up the pace bit by bit, so the last part is the fastest of the day.':
    'ריצת פרוגרשיין. מתחילים רגוע ומעלים את הקצב בהדרגה, כך שהחלק האחרון הוא המהיר ביותר באימון.',
  'The long run. It builds endurance, strengthens the legs and teaches the body to run on fat. Keep it calm, the distance does the work.':
    'הריצה הארוכה. היא בונה סיבולת, מחזקת את הרגליים ומלמדת את הגוף לרוץ על שומן. שומרים על רוגע, המרחק כבר עושה את העבודה.',
  'A hill workout. It builds strength and power without the pounding of fast running on the flat. Drive up the hill and come down slowly.':
    'אימון עליות. הוא בונה כוח ועוצמה בלי החבטות של ריצה מהירה במישור. בעלייה דוחפים חזק, ובירידה חוזרים לאט.',
  'Strides: short, relaxed accelerations, close to a sprint but never all-out. They improve form and wake up the legs.':
    'Strides: האצות קצרות ומשוחררות, קרוב לספרינט אבל אף פעם לא במאמץ מלא. הן משפרות את הטכניקה ומעירות את הרגליים.',
  'A test run. Give it your best to get a fresh picture of your fitness, so your training paces stay accurate.':
    'ריצת מבחן. נותנים את המיטב כדי לקבל תמונה עדכנית של הכושר, כך שקצבי האימון יישארו מדויקים.',
  'Race day. The work is already done, now run your plan and enjoy it.':
    'יום תחרות. העבודה כבר נעשתה, עכשיו נשאר לרוץ לפי התוכנית וליהנות.',
  'A threshold run at a comfortably hard pace. It teaches the body to clear lactate and hold a strong pace for longer.':
    'ריצת סף בקצב "קשה אבל נוח". היא מלמדת את הגוף לפנות חומצה לקטית ולהחזיק קצב חזק לאורך זמן.',
  'A run at marathon pace. It rehearses race-day pace and builds the confidence that you can hold it.':
    'ריצה בקצב מרתון. מתרגלים את הקצב של יום התחרות ובונים את הביטחון שאפשר להחזיק אותו.',
  'A run at half-marathon pace. It rehearses race pace and builds the endurance to hold it to the finish.':
    'ריצה בקצב חצי מרתון. מתרגלים את קצב התחרות ובונים את הסיבולת להחזיק אותו עד הסוף.',

  // Paces in words
  'at easy pace (E)': 'בקצב קל (E)',
  'at marathon pace (M)': 'בקצב מרתון (M)',
  'at half-marathon pace (HM)': 'בקצב חצי מרתון (HM)',
  'at threshold pace (T)': 'בקצב סף (T)',
  'at interval pace (I)': 'בקצב אינטרוולים (I)',
  'at repetition pace (R)': 'בקצב חזרות (R)',
  '({percent}% of its speed)': '({percent}% מהמהירות שלו)',
  '{count} seconds per km faster': { one: 'מהיר ממנו בשנייה לק"מ', two: 'מהיר ממנו ב-2 שניות לק"מ', other: 'מהיר ממנו ב-{count} שניות לק"מ' },
  '{count} seconds per km slower': { one: 'איטי ממנו בשנייה לק"מ', two: 'איטי ממנו ב-2 שניות לק"מ', other: 'איטי ממנו ב-{count} שניות לק"מ' },
  'by feel': 'לפי תחושה',
  'at heart rate {value}': 'בדופק {value}',
  'at an easy heart rate': 'בדופק קל',
  'at an easy effort': 'במאמץ קל',
  'at a medium effort': 'במאמץ בינוני',
  fast: 'מהר',
  'at a walk': 'בהליכה',
  'at {pace} per km': 'בקצב {pace} לק"מ',

  // Lengths in words
  '{count} minutes': { one: 'דקה', two: 'שתי דקות', other: '{count} דקות' },
  'a minute and a half': 'דקה וחצי',
  '{count} and a half minutes': '{count} דקות וחצי',
  '{value} minutes': '{value} דקות',
  'one kilometer': 'קילומטר',
  'an open stretch you end with the lap button': 'קטע פתוח שמסיימים בלחיצה על כפתור ההקפה',
  '{length} of jogging': "{length} ג'וג",
  '{length} of walking': '{length} הליכה',
  '{length} standing': '{length} עמידה',
  'jogging until the lap button is pressed': "ג'וג עד לחיצה על כפתור ההקפה",
  'walking until the lap button is pressed': 'הליכה עד לחיצה על כפתור ההקפה',
  'standing until the lap button is pressed': 'עמידה עד לחיצה על כפתור ההקפה',

  // The main part
  '{count} repeats of {length}': { one: 'חזרה אחת של {length}', two: '2 חזרות של {length}', other: '{count} חזרות של {length}' },
  'with {rest} between repeats': 'עם {rest} בין החזרות',
  'with no rest between repeats': 'בלי מנוחה בין החזרות',
  '{count} sets of {set}': '{count} סטים של {set}',
  'with {rest} between sets': 'ועם {rest} בין הסטים',
  '{items} and {last}': '{items} ו-{last}',
  // The builder calls this block "רצף": the description uses the same word.
  'a ladder of {list}': 'רצף של {list}',
  'with {rest} between steps': 'עם {rest} בין השלבים',
  'then {rest} to recover': 'אחריהן {rest} להתאוששות',
  'and then {part}': 'ואז {part}',
  'The main part: {text}': 'בחלק המרכזי: {text}',

  // Warm-up and cool-down
  'Start with {length} of easy warm-up that ends with Strides {count}×100 m': "מתחילים עם {length} חימום קל שמסתיים ב-Strides {count}×100 מ'",
  'Start with {length} of easy warm-up': 'מתחילים עם {length} חימום קל',
  'and finish with {length} of cool-down': 'ומסיימים עם {length} שחרור',
  'Finish with {length} of cool-down': 'מסיימים עם {length} שחרור',
  'Start with an easy warm-up until the lap button is pressed, then Strides {count}×100 m': "מתחילים עם חימום קל עד לחיצה על כפתור ההקפה, ואחריו Strides {count}×100 מ'",
  'Start with an easy warm-up until the lap button is pressed': 'מתחילים עם חימום קל עד לחיצה על כפתור ההקפה',
  'and finish with a cool-down until the lap button is pressed': 'ומסיימים עם שחרור עד לחיצה על כפתור ההקפה',
  'Finish with a cool-down until the lap button is pressed': 'מסיימים עם שחרור עד לחיצה על כפתור ההקפה',
};
