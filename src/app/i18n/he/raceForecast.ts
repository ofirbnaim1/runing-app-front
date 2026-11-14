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
  'Other time': 'זמן אחר',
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
  'Dots: key sessions': 'נקודות: אימוני מפתח',
  'rings: records and race efforts': 'עיגולים: שיאים ומאמצי תחרות',
  'dashed line: the blended VDOT': 'קו מקווקו: ה-VDOT המשוקלל',
  'Records older than 12 weeks count in the forecast but are not in the chart.': 'שיאים ישנים מ-12 שבועות נספרים בחיזוי ולא מופיעים בגרף.',
  'vdot axis 12 weeks': 'לפני 12 שבועות',
  'vdot axis 6 weeks': 'לפני 6 שבועות',
  'vdot axis today': 'היום',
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
  '{count} missed weeks': { one: 'שבוע חסר אחד', other: '{count} שבועות חסרים' },
  'No missed weeks': 'בלי שבועות חסרים',
  '{count} records and race efforts': { one: 'שיא או מאמץ תחרות אחד', other: '{count} שיאים ומאמצי תחרות' },
  '{count} fast blocks of 8m and more': { one: 'קטע מהיר אחד של 8m ומעלה', other: '{count} קטעים מהירים של 8m ומעלה' },
  '{count} steady runs with heart rate': { one: 'ריצה יציבה אחת עם דופק', other: '{count} ריצות יציבות עם דופק' },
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
  "Each race result of the last 12 months calibrates the athlete's next forecasts: the gap counts up to 4%, a newer race weighs more, and the share grows from half (one race) to three quarters (three races and more).":
    'כל תוצאת מירוץ מ-12 החודשים האחרונים מכיילת את החיזויים הבאים של הספורטאי: הפער נספר עד 4%, מירוץ חדש שוקל יותר, והחלק שנלקח עולה מחצי (מירוץ אחד) לשלושה רבעים (שלושה מירוצים ומעלה).',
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
  '{pace}/km': '{pace} לק"מ',
  'Calibration': 'כיול אישי',
  '{count} past races · {percent}': { one: 'מירוץ קודם אחד · {percent}', other: '{count} מירוצים קודמים · {percent}' },
  'No past race results yet': 'אין עדיין תוצאת מירוץ',
  'Not calibrated yet: no race result for this athlete.': 'טרם כויל: אין עדיין תוצאת מירוץ לספורטאי.',
  'Calibrated by {race} ({date}): forecast {forecast}, result {actual} · {words}': 'מכויל לפי {race} ({date}): חיזוי {forecast}, תוצאה {actual} · {words}',
  'no change': 'ללא שינוי',
  'now slower by {amount}': 'החיזוי כעת איטי ב-{amount}',
  'now faster by {amount}': 'החיזוי כעת מהיר ב-{amount}',
  'Set {time} as the goal for {race}': 'עדכון היעד ל-{time} · {race}',
  'Approved goal today {time} · the athlete sees the new goal and the race pace table': 'היעד המאושר היום {time} · הספורטאי יראה את היעד החדש ואת טבלת הקצבים',
  'The athlete sees the new goal and the race pace table': 'הספורטאי יראה את היעד החדש ואת טבלת הקצבים',
  "{name}'s next forecasts were calibrated by this race: {direction} by {percent} ({amount} at {distance})": 'החיזויים הבאים של {name} כוילו לפי המירוץ הזה: {direction} ב-{percent} ({amount} ל-{distance})',
  'Calibrated by {count} races of the last 12 months (latest {race}, {date}) · {words}': 'מכויל לפי {count} מירוצים מ-12 החודשים האחרונים (האחרון: {race}, {date}) · {words}',
  'Do not calibrate by this race': 'לא לכייל לפי המירוץ הזה',
  'Calibrate by this race': 'לכייל לפי המירוץ הזה',
  'This race does not calibrate the next forecasts.': 'המירוץ הזה לא משמש לכיול החיזויים הבאים.',
  'forecasts slower': 'איטיים',
  'forecasts faster': 'מהירים',
  'Main parts': 'חלקים מרכזיים',
  '{count} sessions · 6 weeks': { one: 'אימון אחד · 6 שבועות', other: '{count} אימונים · 6 שבועות' },
  'Earlier races': 'מירוצים קודמים',
  'Pace table': 'טבלת קצבים',
  'Dots: main parts of key sessions': 'נקודות: חלקים מרכזיים באימוני מפתח',
  'Based on 12 weeks · {runs} steady runs · {sessions} sessions with main parts · readiness {percent}%': 'מבוסס על 12 שבועות · {runs} ריצות יציבות · {sessions} אימונים עם חלקים מרכזיים · מוכנות {percent}%',
  'Reference result': 'תוצאת ייחוס',
  'Free race calculator: a goal time and a split plan in blocks of 5 km, for anyone.': 'מחשבון חופשי לכל אחד/ת: זמן מטרה ותכנון ספליטים לפי בחירה.',
  // Breakdown ladder: from the sources to the forecast (2026-11-08)
  'Weighted average': 'ממוצע משוקלל',
  'Sources disagree': 'פער בין המקורות',
  'Recent race effort': 'מאמץ תחרות אחרון',
  'VDOT {vdot}': 'VDOT {vdot}',
  'The forecast leans to the careful side': 'החיזוי נוטה לצד הזהיר',
  'Not slower than a recent race effort': 'לא איטי ממאמץ תחרות אחרון',
  'Race effort': 'מאמץ תחרות',
  'Weight {percent}': 'משקל {percent}',
  'Personal records and efforts at race intensity (heart rate 92% and up) of the last 6 months. A newer effort, closer to the distance, weighs more.':
    'שיאים אישיים ומאמצים בעצימות תחרות (דופק 92% ומעלה) מ-6 החודשים האחרונים. מאמץ חדש יותר וקרוב יותר למרחק שוקל יותר.',
  'actual {actual} / planned {planned}': 'בפועל {actual} / מתוכנן {planned}',
  'The main parts of the key sessions of the last 6 weeks: the actual pace against the planned pace.':
    'החלקים המרכזיים באימוני המפתח מ-6 השבועות האחרונים: הקצב בפועל מול הקצב המתוכנן.',
  '{count} of 3 sessions · {level}': '{count} מתוך 3 אימונים · {level}',
  'Heart rate {hr}': 'דופק {hr}',
  'Fast blocks of 8 minutes and more from the last 6 weeks, by pace and heart rate.':
    'קטעים מהירים של 8 דקות ומעלה מ-6 השבועות האחרונים, לפי קצב ודופק.',
  'Runs of 20 minutes and more at 72–90% of the max heart rate, turned into fitness by the heart rate. The middle value counts.':
    'ריצות של 20 דקות ומעלה ב-72–90% מהדופק המרבי, שמתורגמות לכושר לפי הדופק. הערך האמצעי הוא שנספר.',
  'VDOT {vdot} · weight {percent}': 'VDOT {vdot} · משקל {percent}',
  'The weighted average of the fitness (VDOT) of the sources. A source with little data weighs less.':
    'הממוצע המשוקלל של הכושר (VDOT) מכל המקורות. מקור עם מעט נתונים שוקל פחות.',
  'The sources disagree (VDOT spread {spread}), so the forecast leans to the careful side: VDOT −{shift}.':
    'המקורות לא מסכימים (פער VDOT של {spread}), ולכן החיזוי נוטה לצד הזהיר: VDOT −{shift}.',
  'A race effort of the last 6 weeks (VDOT {vdot}): the forecast is not slower than it.':
    'מאמץ תחרות מ-6 השבועות האחרונים (VDOT {vdot}): החיזוי לא איטי ממנו.',
  'The average km of 8 weeks and the longest run of 10 weeks, against what the distance needs. Partial readiness adds up to 8% to the time.':
    'ממוצע הק"מ ב-8 שבועות והריצה הארוכה ביותר ב-10 שבועות, מול מה שהמרחק דורש. מוכנות חלקית מוסיפה עד 8% לזמן.',
  'Average km a week · 8 weeks': 'ממוצע ק"מ בשבוע · 8 שבועות',
  'Needs {km}': 'נדרש {km}',
  'Longest run · 10 weeks': 'הריצה הארוכה ביותר · 10 שבועות',
  'A week under 40% of the 8-week average counts as missed (the 5 weeks before the last one). Each missed week adds 0.5%.':
    'שבוע מתחת ל-40% מממוצע 8 השבועות נחשב שבוע חסר (5 השבועות שלפני האחרון). כל שבוע חסר מוסיף 0.5%.',
  "The athlete's race results of the last 12 months: the gap counts up to 4%, a newer race weighs more.":
    'תוצאות המירוצים של הספורטאי/ת מ-12 החודשים האחרונים: הפער נספר עד 4%, ומירוץ חדש יותר שוקל יותר.',
  'The model time plus the personal calibration. The range follows the gap between the sources and the amount of data.':
    'זמן המודל ועוד הכיול האישי. הטווח נקבע לפי הפער בין המקורות וכמות הנתונים.',
  'Model time': 'זמן המודל',
  Equivalent: 'שווה ערך',
  Full: 'מלא',
  'No effect': 'ללא השפעה',
  // Model 4 (2026-11-14): race results as evidence, heart rate per athlete, flat-course equivalent, honest range
  'Races and records': 'מירוצים ושיאים',
  'Steady runs': 'ריצות רגילות',
  '{count} races and records': { one: 'מירוץ או שיא אחד', other: '{count} מירוצים ושיאים' },
  '{count} key sessions counted': { one: 'אימון מפתח אחד', other: '{count} אימוני מפתח' },
  '{count} fast blocks': { one: 'קטע מהיר אחד', other: '{count} קטעים מהירים' },
  '{count} steady runs': { one: 'ריצה רגילה אחת', other: '{count} ריצות רגילות' },
  '{count} fast blocks of 8 minutes and more': { one: 'קטע מהיר אחד של 8 דקות ומעלה', other: '{count} קטעים מהירים של 8 דקות ומעלה' },
  'Recent race': 'מירוץ אחרון',
  'Not slower than a recent race': 'לא איטי ממירוץ אחרון',
  'The race course': 'מסלול המירוץ',
  '{meters} m of climb': "{meters} מ' עלייה",
  'on the flat': 'במישור',
  'On a flat course': 'במסלול מישורי',
  'By the weight of each source': 'לפי המשקל של כל מקור',
  'By this source alone': 'לפי המקור הזה לבד',
  'Worth at {distance}': 'שווה ל{distance}',
  'Personal record': 'שיא אישי',
  'Race result': 'מירוץ',
  'All-out run': 'ריצה במאמץ מלא',
  'Race results of the last 12 months, personal records, and all-out runs (heart rate 92% and up) of the last 6 months. A newer effort, closer to the distance, weighs more.':
    'תוצאות מירוצים מ-12 החודשים האחרונים, שיאים אישיים, וריצות במאמץ מלא (דופק 92% ומעלה) מ-6 החודשים האחרונים. ראיה חדשה יותר וקרובה יותר למרחק שוקלת יותר.',
  'The main parts of the key sessions of the last 6 weeks: the pace run against the pace planned. Every session weighs the same.':
    'החלקים המרכזיים באימוני המפתח מ-6 השבועות האחרונים: הקצב בפועל מול הקצב המתוכנן. כל אימון שוקל אותו דבר.',
  'No planned key session could be read, so fast blocks of 8 minutes and more from the last 6 weeks stand in, by pace and heart rate.':
    'לא נמצא אימון מפתח מתוכנן שאפשר לקרוא, ולכן במקומו נספרים קטעים מהירים של 8 דקות ומעלה מ-6 השבועות האחרונים, לפי קצב ודופק.',
  'Runs of 20 minutes and more at 72–90% of the max heart rate, from the last 6 weeks. Pace and heart rate are turned into fitness, and the middle value counts.':
    'ריצות של 20 דקות ומעלה ב-72–90% מהדופק המרבי, מ-6 השבועות האחרונים. הקצב והדופק מתורגמים לכושר, והערך האמצעי הוא שנספר.',
  'The weighted average of the three sources. A source with little data weighs less, and the steady runs weigh less the more races and key sessions there are.':
    'הממוצע המשוקלל של שלושת המקורות. מקור עם מעט נתונים שוקל פחות, והריצות הרגילות שוקלות פחות ככל שיש יותר מירוצים ואימוני מפתח.',
  'The sources are far from each other, so the forecast leans to the careful side: {amount} added.':
    'המקורות רחוקים זה מזה, ולכן החיזוי נוטה לצד הזהיר: נוספו {amount}.',
  'A race or an all-out run of the last 6 weeks: the forecast is not slower than what it shows.':
    'מירוץ או ריצה במאמץ מלא מ-6 השבועות האחרונים: החיזוי לא איטי ממה שהם מראים.',
  'The average km of 8 weeks and the longest run of 10 weeks, against what the distance needs. A shortfall adds up to 8% to the time, and less when the evidence is from the same distance or a longer one.':
    'ממוצע הק"מ ב-8 שבועות והריצה הארוכה ביותר ב-10 שבועות, מול מה שהמרחק דורש. חוסר מוסיף עד 8% לזמן, ופחות כשהראיות הן מאותו מרחק או ממרחק ארוך יותר.',
  'A week under 40% of the 8-week average counts as missed (the 5 weeks before the last one). A missed week adds up to 0.8%: more when it is near the race and when it is emptier.':
    'שבוע מתחת ל-40% מממוצע 8 השבועות נחשב שבוע חסר (5 השבועות שלפני האחרון). שבוע חסר מוסיף עד 0.8%: יותר כשהוא קרוב למירוץ וכשהוא ריק יותר.',
  'The total climb of the race course. A metre climbed counts as 4 metres of flat running and a metre descended returns 2; the first 5 metres per km do not count.':
    'העלייה המצטברת של מסלול המירוץ. כל מטר עלייה נספר כ-4 מטרים של ריצה במישור, וכל מטר ירידה מחזיר 2. 5 המטרים הראשונים לכל ק"מ לא נספרים.',
  "The athlete's race results of the last 12 months against their forecasts, both on a flat course: the gap counts up to 4%, a newer race weighs more.":
    'תוצאות המירוצים של הספורטאי/ת מ-12 החודשים האחרונים מול החיזוי שלהן, שתיהן במסלול מישורי: הפער נספר עד 4%, ומירוץ חדש יותר שוקל יותר.',
  'The model time plus the personal calibration. The range follows the gaps of the {count} earlier races this model forecast in the club, and is never under 2.5%.':
    'זמן המודל ועוד הכיול האישי. הטווח נקבע לפי הפערים ב-{count} המירוצים הקודמים שהמודל הזה חזה במועדון, ולא פחות מ-2.5%.',
  'The model time plus the personal calibration. The range is at least 2.5% each way, and widens when the sources disagree or data is thin.':
    'זמן המודל ועוד הכיול האישי. הטווח הוא 2.5% לפחות לכל כיוון, ומתרחב כשהמקורות רחוקים זה מזה או כשיש מעט נתונים.',
  'the watch ran a different number of steps than the plan': 'מספר הצעדים בשעון שונה מהתכנית',
  'run more than 10% slower than planned': 'בוצע ביותר מ-10% לאט מהמתוכנן',
  'no heart rate': 'בלי דופק',
  'heart rate above 90% of max': 'דופק מעל 90% מהמרבי',
  'heart rate under 72% of max': 'דופק מתחת ל-72% מהמרבי',
  'Not counted: {date} · {name} · {reason}': 'לא נספר: {date} · {name} · {reason}',
  'Not counted: {list}': 'לא נספרו: {list}',
  higher: 'גבוה',
  lower: 'נמוך',
  'Heart rate is read by {count} races of the athlete: the real effort is {percent} {words} than the heart rate shows.': {
    one: 'הדופק נקרא לפי מירוץ אחד של הספורטאי/ת: המאמץ בפועל {words} ב-{percent} ממה שהדופק מראה.',
    other: 'הדופק נקרא לפי {count} מירוצים של הספורטאי/ת: המאמץ בפועל {words} ב-{percent} ממה שהדופק מראה.',
  },
  "Heart rate is read by the club's races: the real effort is {percent} {words} than the heart rate shows.":
    'הדופק נקרא לפי מירוצי המועדון: המאמץ בפועל {words} ב-{percent} ממה שהדופק מראה.',
  'A max heart rate of {observed} was measured in the runs, above the profile ({profile}); the forecast uses {observed}.':
    'בריצות נמדד דופק מרבי {observed}, גבוה מהפרופיל ({profile}); החיזוי מחושב לפי {observed}.',
  'No resting heart rate in the profile, so the heart rate is read less exactly.':
    'אין דופק מנוחה בפרופיל, ולכן קריאת הדופק פחות מדויקת.',
  // The i button
  'Runs from Garmin with laps, heart rate and climb, the planned sessions, the race results from the calendar, and the heart rates and personal records in the profile.':
    'הריצות מ-Garmin עם הקפות, דופק ועלייה, האימונים המתוכננים, תוצאות המירוצים מהיומן, והדפקים והשיאים האישיים שבפרופיל.',
  'Races and records: race results of the last 12 months, personal records, and all-out runs (35%). Key sessions: the main parts of the planned sessions of the last 6 weeks, the pace run against the pace planned (50%). Steady runs: runs of 20 minutes and more of the last 6 weeks, by pace and heart rate (15%, and less when the other two are full). A source with little data weighs less.':
    'מירוצים ושיאים: תוצאות מירוצים מ-12 החודשים האחרונים, שיאים אישיים וריצות במאמץ מלא (35%). אימוני מפתח: החלקים המרכזיים של האימונים המתוכננים מ-6 השבועות האחרונים, הקצב בפועל מול המתוכנן (50%). ריצות רגילות: ריצות של 20 דקות ומעלה מ-6 השבועות האחרונים, לפי קצב ודופק (15%, ופחות כששני המקורות האחרים מלאים). מקור עם מעט נתונים שוקל פחות.',
  'Hills.': 'עליות.',
  'Every run is first put on a flat course: a metre climbed counts as 4 metres of running, a metre descended returns 2. A race course with a climb slows the forecast the same way.':
    'כל ריצה מתורגמת קודם למסלול מישורי: כל מטר עלייה נספר כ-4 מטרים של ריצה, וכל מטר ירידה מחזיר 2. מסלול מירוץ עם עלייה מאט את החיזוי באותה דרך.',
  'Heart rate.': 'דופק.',
  "Heart rate is read per athlete. In a race the true effort is known, so each race result corrects how the athlete's heart rate is read. Without a race of their own, the club's races are used.":
    'הדופק נקרא לכל ספורטאי/ת בנפרד. במירוץ המאמץ האמיתי ידוע, ולכן כל תוצאת מירוץ מתקנת את קריאת הדופק של הספורטאי/ת. בלי מירוץ משלהם, הקריאה נשענת על מירוצי המועדון.',
  'The average km of 8 weeks and the longest run of 10 weeks, against what the distance needs. A shortfall adds up to 8% to the time, less when the evidence is from the same distance. A missed week adds up to 0.8%, more when it is near the race.':
    'ממוצע הק"מ ב-8 שבועות והריצה הארוכה ביותר ב-10 שבועות, מול מה שהמרחק דורש. חוסר מוסיף עד 8% לזמן, ופחות כשהראיות הן מאותו מרחק. שבוע חסר מוסיף עד 0.8%, ויותר כשהוא קרוב למירוץ.',
  "The range is at least 2.5% each way. It widens when the sources disagree, when data is thin, and to the size of the gaps in the club's earlier races.":
    'הטווח הוא 2.5% לפחות לכל כיוון. הוא מתרחב כשהמקורות רחוקים זה מזה, כשיש מעט נתונים, ועד גודל הפערים במירוצים הקודמים במועדון.',
  'The forecast is locked on the race day and does not change after it.': 'החיזוי ננעל ביום המירוץ, ולא משתנה אחריו.',
  'Not taken into account: weather and tapering before the race.': 'לא נלקחים בחשבון: מזג אוויר והורדת עומס לפני המירוץ.',
  // The race form: course climb
  'Course climb': 'עלייה במסלול',
  '{meters} m': "{meters} מ'",
  'Total climb of the course (m)': 'עלייה מצטברת במסלול (מטרים)',
  'The time forecast is slowed by the climb. Leave empty for a flat course.': 'חיזוי הזמן מואט לפי העלייה. במסלול מישורי משאירים ריק.',
  'Enter the course climb in metres, for example 180.': 'מזינים את העלייה במסלול במטרים, לדוגמה 180.',
};
