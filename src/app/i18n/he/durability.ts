import type { Dictionary } from '../i18n.ts';

// Hebrew strings of the coach-only durability cards (DurabilityRunCard, DurabilityTrendCard, utils/durability.ts; 2026-12-16).
// Every element has a plain explanation with an example from the run itself (owner 2026-12-16).
export const durabilityHe: Dictionary = {
  Durability: 'עמידות',
  'Coach only · runs of 90 minutes and more': 'צד מאמן בלבד · ריצות של 90 דקות ומעלה',
  'Coach only · runs of 90 minutes and more in the last {count} days': 'צד מאמן בלבד · ריצות של 90 דקות ומעלה ב-{count} הימים האחרונים',
  'Held to the end': 'יציב עד הסוף',
  'Steady until {time} · km {km}': 'יציב עד {time} · ק"מ {km}',
  'Steady until {time}': 'יציב עד {time}',
  'Break after {time}': 'שבירה אחרי {time}',
  'decoupling {pct}': 'היפרדות {pct}',
  '{clock} hours': '{clock} שעות',
  'Heart efficiency over the run': 'יעילות הלב לאורך הריצה',
  'Heart efficiency': 'יעילות הלב',
  'Break line {pct}': 'קו השבירה {pct}',
  'Not measured': 'לא נמדד',
  'Decoupling · good': 'היפרדות · טוב',
  'Decoupling · fair': 'היפרדות · בינוני',
  'Decoupling · high': 'היפרדות · גבוה',
  'Beats above normal at the end': 'פעימות מעבר לרגיל בסוף',
  'Lowest efficiency': 'יעילות בסוף',
  'What each number says': 'מה כל מספר אומר',
  'What durability is, in plain words': 'מה זה עמידות, במילים פשוטות',
  'At the start of a long run every pace costs the heart a fixed number of beats. As the body tires, the same pace starts to cost more beats. Durability is how long the athlete runs before that happens. Like fuel use in a car: at the same speed a sound car uses the same fuel all the way; here the fuel is the heart rate.':
    'בתחילת ריצה ארוכה, כל קצב "עולה" ללב מספר קבוע של פעימות. כשהגוף מתעייף, אותו קצב מתחיל לעלות יותר פעימות. עמידות היא כמה זמן רצים לפני שזה קורה. כמו צריכת דלק ברכב: באותה מהירות רכב תקין צורך אותה כמות דלק כל הדרך. כאן הדלק הוא הדופק.',
  'The personal table, from minutes 10 to 30 of the runs of the last half year, while still fresh:':
    'הטבלה האישית, מהדקות 10 עד 30 בריצות של חצי השנה האחרונה, כשהגוף עוד רענן:',
  'pace {pace} ≈ {hr} beats': 'קצב {pace} ≈ {hr} פעימות',
  'Not measured: the first 10 minutes (the heart rate is still rising), the cool-down at the end (the heart rate is still high from the fast part) and stops. On climbs and descents the pace is corrected for the grade. Heat is not measured: on a hot day the heart rate rises without fatigue.':
    'מה לא נמדד: 10 הדקות הראשונות (הדופק עוד עולה), השחרור בסוף (הדופק עוד גבוה מהקטע המהיר) ועצירות. בעליות ובירידות הקצב מתוקן לפי השיפוע. חום לא נמדד: ביום חם הדופק עולה גם בלי עייפות.',
  'How long the heart held the pace': 'עד מתי הלב החזיק את הקצב',
  'The moment the heart started to work harder for the same pace and did not come back to normal. If it never happened the chip says "Held to the end" in green.':
    'הרגע שבו הלב התחיל לעבוד קשה יותר על אותו קצב, ומשם לא חזר לרגיל. אם זה לא קרה, כתוב "יציב עד הסוף" בירוק.',
  'In this run: after {time}{km}. Until then the heart paid for every pace exactly as at the start of the run.':
    'בריצה הזו: אחרי {time}{km}. עד שם הלב "שילם" על כל קצב בדיוק כמו בתחילת הריצה.',
  ', at km {km}': ', בק"מ {km}',
  'In this run the heart held the pace for the whole measured part, {time} of running.':
    'בריצה הזו הלב החזיק את הקצב לאורך כל החלק שנמדד, {time} של ריצה.',
  'The lilac line answers one question: does the heart pay for the pace as it did when fresh? 100% = exactly as fresh. {threshold}% (the dashed amber line) = the heart works {gap}% harder for the same pace. The grey parts at the start and the end are the first 10 minutes and the cool-down, which are not measured.':
    'הקו הסגול עונה על שאלה אחת: האם הלב עובד על הקצב כמו ברגע שהגוף רענן? 100% = בדיוק כמו רענן. {threshold}% (הקו הצהוב המקווקו) = הלב עובד {gap}% יותר קשה על אותו קצב. האזורים האפורים בהתחלה ובסוף הם 10 הדקות הראשונות והשחרור, ושם לא מודדים.',
  'In this run the line stayed around {pct} and crossed the dashed line at {time}.':
    'בריצה הזו הקו נשאר סביב {pct} וחצה את הקו המקווקו ב-{time}.',
  'In this run the line never went below {pct}.': 'בריצה הזו הקו לא ירד מתחת ל-{pct}.',
  Decoupling: 'היפרדות',
  'Compares the first half of the run with the second. A faster second half is expected to raise the heart rate, and that is fine. Decoupling counts only what rose beyond what the pace explains. Under 5% good, 5% to 10% fair, above 10% high.':
    'משווים את החצי הראשון של הריצה לחצי השני. אם החצי השני מהיר יותר, מצופה שהדופק יעלה, וזה בסדר. ההיפרדות סופרת רק את מה שעלה מעבר למה שהקצב מסביר. מתחת ל-5% טוב, 5% עד 10% בינוני, מעל 10% גבוה.',
  'pace {pace}, heart rate {hr}': 'קצב {pace}, דופק {hr}',
  'First half: {h1}. Second half: {h2}. At {pace} the normal heart rate for this athlete is about {expected}, against {hr} in practice. That comes to {pct}, {verdict}.':
    'בחצי הראשון: {h1}. בחצי השני: {h2}. בקצב {pace} הדופק "הרגיל" הוא בערך {expected}, ובפועל היה {hr}. זה יוצא {pct}, {verdict}.',
  good: 'טוב',
  fair: 'בינוני',
  high: 'גבוה',
  'In the last 10 minutes before the cool-down: how many beats more than the personal table, for the same pace.':
    'ב-10 הדקות האחרונות לפני השחרור: כמה פעימות יותר מהטבלה האישית, לאותו קצב.',
  'Ran at {pace} with heart rate {hr}. When fresh this pace costs about {expected} beats, so {excess} beats.':
    'הקצב היה {pace} עם דופק {hr}. במצב רענן הקצב הזה עולה בערך {expected} פעימות, כלומר {excess} פעימות.',
  'The lowest point of the lilac line before the cool-down.': 'הנקודה הכי נמוכה של הקו הסגול לפני השחרור.',
  '{pct} = at that point the heart worked about {gap}% harder for the same pace than at the start.':
    '{pct} = באותו רגע הלב עבד בערך {gap}% יותר קשה על אותו קצב מאשר בהתחלה.',
  '{pct} = the heart never worked harder for the pace than at the start.': '{pct} = הלב לא עבד על הקצב קשה יותר מאשר בהתחלה.',
  'No detailed data from the watch for this run': 'אין לריצה הזו נתונים מפורטים מהשעון',
  'No heart rate in this run': 'אין דופק בריצה הזו',
  'Slower than 6:00 per km with walking: the heart-rate table does not hold there': 'איטית מ-6:00 לק"מ, עם הליכה: הטבלה האישית לא תקפה שם',
  'Not enough recent runs yet to know what each pace costs this athlete': 'עוד אין מספיק ריצות אחרונות כדי לדעת כמה כל קצב עולה לספורטאי',
  'Under 90 minutes of moving time': 'פחות מ-90 דקות בתנועה',
  'Durability in long runs': 'עמידות בארוכות',
  '{count} runs': { one: 'ריצה אחת', two: 'שתי ריצות', other: '{count} ריצות' },
  'The heart held': 'הלב החזיק',
  'After the break': 'אחרי השבירה',
  'Cool-down': 'שחרור',
  'Under 5%': 'מתחת ל-5%',
  '5% and more': '5% ומעלה',
  'A row for each long run': 'שורה לכל ריצה ארוכה',
  'Each row is one run. The length of the bar is the length of the run in time (the scale below, in hours, left to right). Lilac: the time the heart held the pace as when fresh. Amber: the time after the break point. Striped: the cool-down, which is not measured. The longer the lilac, the better the durability.':
    'כל שורה היא ריצה אחת. אורך הפס הוא אורך הריצה בזמן (הסרגל למטה בשעות, משמאל לימין). סגול: הזמן שבו הלב החזיק את הקצב כמו רענן. ענבר: הזמן שאחרי נקודת השבירה. מפוספס: השחרור, שלא נמדד. ככל שהסגול ארוך יותר, העמידות טובה יותר.',
  'On {d1} the lilac lasted {t1}. On {d2} it lasted {t2}.': 'ב-{d1} הסגול נמשך {t1}. ב-{d2} הוא נמשך {t2}.',
  'On {d1} the lilac lasted {t1}.': 'ב-{d1} הסגול נמשך {t1}.',
  'Decoupling in each long run': 'היפרדות בכל ארוכה',
  'A column for each run, in the same order. The column shows by how many percent the heart worked harder in the second half than in the first, after taking out what the pace explains. The dashed line is 5%: under it is good.':
    'עמודה לכל ריצה, באותו סדר. העמודה מראה בכמה אחוזים הלב עבד קשה יותר בחצי השני מאשר בראשון, אחרי שמורידים את מה שהקצב מסביר. הקו המקווקו הוא 5%: מתחת לו טוב.',
  'All the runs here stayed under 5%.': 'כל הריצות כאן נשארו מתחת ל-5%.',
  'Above 5%: {dates}.': 'מעל 5%: {dates}.',
};
