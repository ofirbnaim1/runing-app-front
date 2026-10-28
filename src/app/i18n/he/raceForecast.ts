import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the coach race-time forecast: Today suggestions, the detail sheet, the
// "דיוק החיזוי" sub-screen and the result card on the run page. Keys are the English source strings.
export const raceForecastHe: Dictionary = {
  // Today suggestions
  'Goal time suggestions': 'הצעות זמן יעד',
  'Readiness {percent}%': 'מוכנות למרחק {percent}%',
  "Athlete's goal": 'יעד הספורטאי',
  'Approve suggestion': 'אישור ההצעה',
  "Approve athlete's goal": 'אישור יעד הספורטאי',
  Change: 'שינוי',
  'Full details': 'פירוט',
  'Approve as goal': 'אישור כיעד',
  'Could not approve the goal.': 'לא הצלחנו לאשר את היעד.',
  'The goal of {name} was approved: {time}': 'היעד של {name} אושר: {time}',
  'Not enough runs from the last 12 weeks for a forecast.': 'אין מספיק ריצות מ-12 השבועות האחרונים לחיזוי.',
  'What the confidence is based on': 'על מה מבוסס הביטחון',
  'Forecast accuracy ›': 'דיוק החיזוי ›',
  'Same as the suggestion': 'זהה להצעה',
  'The suggestion is slower by {amount}': 'ההצעה איטית ב-{amount}',
  'The suggestion is faster by {amount}': 'ההצעה מהירה ב-{amount}',

  // Confidence
  'High confidence': 'ביטחון גבוה',
  'Medium confidence': 'ביטחון בינוני',
  'Low confidence': 'ביטחון נמוך',
  High: 'גבוה',
  Low: 'נמוך',
  Confidence: 'ביטחון',
  'Confidence {level}: no earlier races of {name} to check yet.': 'ביטחון {level}: עדיין אין מירוצים קודמים של {name} לבדיקה.',
  'Confidence {level}: in the {count} earlier races of {name} the forecast was off by {amount} on average ({percent}).':
    'ביטחון {level}: ב-{count} המירוצים הקודמים של {name} החיזוי סטה בממוצע ב-{amount} ({percent}).',

  // Detail sheet
  'Suggested goal time': 'הצעת זמן יעד',
  'Pace {pace} per km': 'קצב {pace} לק"מ',
  'Based on 12 weeks · {runs} steady runs · {blocks} key blocks · readiness {percent}%': 'מבוסס על 12 שבועות · {runs} ריצות יציבות · {blocks} קטעי מפתח · מוכנות {percent}%',
  Conservative: 'שמרני',
  Ambitious: 'שאפתני',
  'VDOT over 12 weeks': 'VDOT לאורך 12 שבועות',
  'VDOT over 12 weeks: {count} key sessions, blend {vdot}': 'VDOT לאורך 12 שבועות: {count} אימוני מפתח, משוקלל {vdot}',
  'Dots: key sessions · rings: records and race efforts · dashed line: the blended VDOT. Today on the left.':
    'נקודות: אימוני מפתח · עיגולים: שיאים ומאמצי תחרות · קו מקווקו: ה-VDOT המשוקלל. היום בצד שמאל.',
  'No key sessions or races in the last 12 weeks.': 'אין אימוני מפתח או מירוצים ב-12 השבועות האחרונים.',
  Breakdown: 'פירוק החישוב',
  Signal: 'אות',
  Weight: 'משקל',
  'Time alone': 'זמן לבד',
  'Records and races': 'שיאים ומירוצים',
  'All runs': 'כל הריצות',
  Readiness: 'מוכנות',
  '{percent}% of what the distance needs': '{percent}% מהנדרש למרחק',
  Continuity: 'רציפות',
  '{count} missed weeks': '{count} שבועות חסרים',
  'No missed weeks': 'בלי שבועות חסרים',
  '{count} records and race efforts': '{count} שיאים ומאמצי תחרות',
  '{count} fast blocks of 8m and more': '{count} קטעים מהירים של 8m ומעלה',
  '{count} steady runs with heart rate': '{count} ריצות יציבות עם דופק',
  'Readiness for {distance}': 'מוכנות ל{distance}',
  'Average {weekly} km a week (needs {needWeekly}) · longest run {longest} km (needs {needLong}).':
    'ממוצע {weekly} ק"מ בשבוע (נדרש {needWeekly}) · הריצה הארוכה {longest} ק"מ (נדרש {needLong}).',
  'Loading earlier races...': 'טוען מירוצים קודמים...',
  'The forecast in earlier races': 'החיזוי במירוצים הקודמים',
  'For the whole club ›': 'לכל המועדון ›',
  'No earlier races to check. The confidence is lower.': 'אין מירוצי עבר לבדיקה. הביטחון נמוך יותר.',
  Forecast: 'חיזוי',
  Gap: 'פער',
  'Optimistic by {amount}': 'אופטימי ב-{amount}',
  'Conservative by {amount}': 'שמרני ב-{amount}',
  'The pace table appears only after the coach approves a goal.': 'טבלת הקצבים מופיעה רק אחרי שהמאמן אישר יעד.',
  'Pace for {time}': 'קצב ל-{time}',
  'Cumulative time': 'זמן מצטבר',
  'Change the approved goal': 'שינוי היעד המאושר',
  'Approve a goal': 'אישור יעד',
  'In {count} days': 'עוד {count} ימים',

  // How it is computed (the i button)
  'How the forecast is computed': 'איך מחושב החיזוי',
  'How the accuracy is measured': 'איך נמדד הדיוק',
  'The data.': 'הנתונים.',
  'Runs of the last 12 weeks from Garmin, with laps and heart rate, the max heart rate from the profile and the personal records.':
    'ריצות 12 השבועות האחרונים מ-Garmin, עם הקפות ודופק, הדופק המקסימלי מהפרופיל והשיאים האישיים.',
  'One fitness measure (VDOT).': 'מדד כושר אחד (VDOT).',
  "Jack Daniels' measure. A VDOT is computed from each run, and the race time comes from the blended VDOT.":
    'מדד של ג׳ק דניאלס. מכל ריצה מחושב VDOT, ומה-VDOT המשוקלל מחושב הזמן למרחק התחרות.',
  'Three sources.': 'שלושה מקורות.',
  'Records and efforts at race intensity (30%), key sessions: fast blocks of 8m and more, by pace and heart rate (50%), and all steady runs at moderate heart rate (20%). A source with little data gets less weight. When the sources disagree, the forecast leans to the careful side.':
    'שיאים ומאמצים בעצימות תחרות (30%), אימוני מפתח: קטעים מהירים של 8m ומעלה, לפי קצב ודופק (50%), וכל הריצות היציבות בדופק בינוני (20%). מקור עם מעט נתונים מקבל פחות משקל. כשהמקורות חלוקים, החיזוי נוטה לצד הזהיר.',
  'Readiness for the distance.': 'מוכנות למרחק.',
  'The average km of 8 weeks and the longest run of 10 weeks, against what the distance needs. Partial readiness adds up to 8% to the time, and each missed week adds 0.5%.':
    'ממוצע הק"מ ב-8 שבועות והריצה הארוכה ב-10 שבועות, מול מה שהמרחק דורש. מוכנות חלקית מוסיפה עד 8% לזמן, וכל שבוע חסר מוסיף 0.5%.',
  'Range and confidence.': 'טווח וביטחון.',
  'The range follows the gap between the sources and the amount of data. Confidence grows as races where the forecast hit add up.':
    'הטווח נקבע לפי הפער בין המקורות וכמות הנתונים. הביטחון עולה ככל שמצטברים מירוצים שבהם החיזוי פגע.',
  'The forecast is locked the day before the race and does not change after it.': 'החיזוי ננעל יום לפני התחרות, ולא משתנה אחריה.',
  'Gap is the difference between the forecast and the result, in percent of the result.': 'פער הוא ההפרש בין החיזוי לתוצאה, באחוזים מהתוצאה.',
  'Within the range: the result landed between the conservative and the ambitious time.': 'בתוך הטווח: התוצאה יצאה בין הזמן השמרני לשאפתני.',
  'As races add up, the weights are calibrated by the gaps.': 'ככל שמצטברים מירוצים, המשקלים מתכיילים לפי הפערים.',
  'Not taken into account: weather, course and tapering before the race.': 'לא נלקחים בחשבון: מזג אוויר, מסלול והורדת עומס לפני התחרות.',

  // Accuracy sub-screen
  'Forecast accuracy': 'דיוק החיזוי',
  'Loading the forecast accuracy...': 'טוען את דיוק החיזוי...',
  'Could not load the forecast accuracy.': 'לא הצלחנו לטעון את דיוק החיזוי.',
  'Races checked': 'מירוצים שנבדקו',
  'Waiting for a result': 'ממתינים לתוצאה',
  'Average gap': 'פער ממוצע',
  'Within the range': 'בתוך הטווח',
  'within the range': 'בתוך הטווח',
  'outside the range': 'מחוץ לטווח',
  'Approved goal': 'יעד מאושר',
  'After the race': 'אחרי המירוץ',
  'No result found': 'לא נמצאה תוצאה',
  'No races yet': 'עדיין אין מירוצים',
  'Every athlete race gets a forecast up to 14 days before it. The result is added after the race.':
    'כל מירוץ של ספורטאי מקבל חיזוי עד 14 יום לפניו. התוצאה נוספת אחרי המירוץ.',
  'Who is more accurate, the system or the coach? Fills in after the first race that also has an approved goal.':
    'מי מדייק יותר, המערכת או המאמן? יתמלא אחרי המירוץ הראשון שיש לו גם יעד מאושר.',
  'In {count} races the system and the approved goal were equally close ({system}).': 'ב-{count} מירוצים המערכת והיעד המאושר דייקו באותה מידה ({system}).',
  'In {count} races the system was closer: {system} against {coach} for the approved goal.': 'ב-{count} מירוצים המערכת דייקה יותר: {system} מול {coach} ליעד המאושר.',
  'In {count} races the approved goal was closer: {coach} against {system} for the system.': 'ב-{count} מירוצים היעד המאושר דייק יותר: {coach} מול {system} למערכת.',

  // Result card on the coach run page
  'Forecast vs result': 'חיזוי מול תוצאה',
  'System suggestion': 'הצעת המערכת',
  'Exactly the suggestion': 'בדיוק ההצעה',
  'Exactly the goal': 'בדיוק היעד',
  'Faster than the suggestion by {amount}': 'מהירה ב-{amount} מההצעה',
  'Slower than the suggestion by {amount}': 'איטית ב-{amount} מההצעה',
  'Faster than your goal by {amount}': 'מהירה ב-{amount} מהיעד',
  'Slower than your goal by {amount}': 'איטית ב-{amount} מהיעד',
  'Gap of {percent}': 'פער של {percent}',
  'The result was added to the accuracy check. {name}: {count} races, average gap {athlete}. Club: {clubCount} races, {club}.':
    'התוצאה נוספה לבדיקת הדיוק. {name}: {count} מירוצים, פער ממוצע {athlete}. במועדון: {clubCount} מירוצים, {club}.',

  // What-if forecast from the athlete card (no race)
  'Forecast · {name}': 'חיזוי · {name}',
  'Nothing is saved and the athlete does not see it.': 'לא נשמר דבר והספורטאי לא רואה את החיזוי.',
  'Distance in km': 'מרחק בק"מ',
  'Between 1 and 100 km': 'בין 1 ל-100 ק"מ',
  'Calculating the forecast...': 'מחשבים חיזוי...',
  'Could not load the forecast.': 'לא הצלחנו לטעון את החיזוי.',
  'The athlete is not connected to Garmin, so there are no runs to forecast from.': 'הספורטאי לא מחובר ל-Garmin, ולכן אין ריצות לחזות מהן.',
  'Forecast for {distance}': 'חיזוי ל-{distance}',
  'Set a race': 'קביעת תחרות',
  'Short course · {km} km in {time}': 'מסלול קצר · {km} ק"מ ב-{time}',
  'Actual at {distance}': 'בפועל ל-{distance}',
  'Short course: the watch measured {km} km in {time}, so the result is compared as its {distance} time at the same VDOT.':
    'מסלול קצר: השעון מדד {km} ק"מ ב-{time}, ולכן התוצאה מושווית לפי הזמן המקביל ל-{distance} באותו VDOT.',
};
