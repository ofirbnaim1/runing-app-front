import type { Dictionary } from '../i18n.ts';

// Hebrew strings for the training metrics synced from Garmin: their sources, the updates that wait
// for the coach's approval, and the athlete's profile edits that become proposals.
export const metricsHe: Dictionary = {
  // Coach: proposals to approve
  "Metric updates to approve": "עדכוני מדדים לאישור",
  "{count} waiting": "{count} ממתינים",
  "Nothing changes in the profile or in workouts until you approve.": "שום דבר לא משתנה בפרופיל או באימונים עד שתאשר/י.",
  "Approve": "אישור",
  "Approve {metric} {value}": "אישור {metric} {value}",
  "Another value": "ערך אחר",
  "Reject": "דחייה",
  "Reject {metric} {value}": "דחיית {metric} {value}",
  "to": "אל",
  "Couldn't approve. {message}": "האישור לא נשמר. {message}",
  "Couldn't reject. {message}": "הדחייה לא נשמרה. {message}",
  "Approve with another value": "אישור עם ערך אחר",
  "{metric}: proposed {value}. The value you approve goes to the profile and to future workouts.": "{metric}: הוצע {value}. הערך שתאשר/י ייכנס לפרופיל ולאימונים העתידיים.",
  "{metric} (mm:ss per km)": "{metric} (דק':שנ' לק\"מ)",
  "{metric} (bpm)": "{metric} (פעימות לדקה)",
  "Reject the update?": "לדחות את העדכון?",
  // A race that beats the record: two separate decisions, the result and the paces (2026-12-04)
  "The race result": "תוצאת המרוץ",
  "Result correct": "נכונה",
  "Result wrong": "לא נכונה",
  "Update the paces": "עדכון",
  "Keep the paces": "השארה",
  "The paces stay": "הקצבים נשארים",
  "Save the decision": "שמירה",
  // A record the athlete typed, and a race record already saved (2026-12-05 sketch)
  "The entered record": "שיא שהוזן",
  "Entered in the profile on {date}": "הוזן בפרופיל ב-{date}",
  "Same day: {race}": "באותו יום: {race}",
  "Set by {result}": "נקבע לפי {result}",
  "Saved in the profile": "נכנס לפרופיל",
  "To the race": "למירוץ",
  "Record saved. {name}: {metric} stays {value}.": "השיא נשמר. {name}: {metric} נשאר {value}.",
  "Record saved. {metric} stays {value}.": "השיא נשמר. {metric} נשאר {value}.",
  "{metric} stays {value}. Nothing changes in the profile or in workouts.": "{metric} נשאר {value}. שום דבר לא משתנה בפרופיל או באימונים.",
  "Approved. {name}: {metric} is now {value}.": "אושר. {name}: {metric} עכשיו {value}.",
  "Approved. {metric} is now {value}.": "אושר. {metric} עכשיו {value}.",
  "Rejected. {name}: {metric} stays {value}.": "נדחה. {name}: {metric} נשאר {value}.",
  "Rejected. {metric} stays {value}.": "נדחה. {metric} נשאר {value}.",
  "Future workouts will be updated to match.": "האימונים העתידיים יעודכנו בהתאם.",

  // Change and reason lines
  "No change": "ללא שינוי",
  "{amount} faster per km": "מהיר ב-{amount} לק\"מ",
  "{amount} slower per km": "איטי ב-{amount} לק\"מ",
  "Garmin {days}-day resting HR average": "ממוצע דופק מנוחה ל-{days} ימים מ-Garmin",
  "Garmin resting HR average": "ממוצע דופק מנוחה מ-Garmin",
  "Garmin VO2max changed": "ה-VO2max ב-Garmin השתנה",
  "Garmin VO2max {from} → {to}, about VDOT {vdot}": "ה-VO2max ב-Garmin השתנה מ-{from} ל-{to}, בערך VDOT {vdot}",
  "Garmin VO2max {from} → {to}": "ה-VO2max ב-Garmin השתנה מ-{from} ל-{to}",
  "Garmin VO2max {to}, about VDOT {vdot}": "VO2max ב-Garmin: {to}, בערך VDOT {vdot}",
  "Garmin VO2max {to}": "VO2max ב-Garmin: {to}",
  "Measured in a run on {date}": "נמדד בריצה ב-{date}",
  "Measured in a run": "נמדד בריצה",
  "From a race": "מתחרות",
  "Personal record": "שיא אישי",
  "Half marathon": "חצי מרתון",
  "To the run": "לריצה",
  "Open the race of {name}": "פתיחת המרוץ של {name}",
  "New personal record!": "שיא אישי חדש!",
  "Your personal record was updated in your profile": "השיא עודכן בפרופיל שלך",
  "Nice!": "יופי!",
  "{who} updated the profile on {entered}": "{who} עדכן/ה את הפרופיל ב-{entered}",
  "{who} updated the profile": "{who} עדכן/ה את הפרופיל",
  "Heart-rate band 70%": "טווח דופק 70%",

  // Validation
  "Pace must be between {min} and {max} per km.": "הקצב צריך להיות בין {min} ל-{max} לק\"מ.",
  "{label} must be between {min} and {max} bpm.": "{label} צריך להיות בין {min} ל-{max} פעימות לדקה.",
  "Enter a whole number.": "יש להזין מספר שלם.",

  // Coach athlete view: metrics card
  "Update waiting for approval": "עדכון ממתין לאישור",
  "Latest from Garmin": "נתונים אחרונים מ-Garmin",
  "Fitness age": "גיל כושר",
  "Resting HR, 7-day average": "דופק מנוחה, ממוצע 7 ימים",
  "Highest HR in a run": "הדופק הגבוה ביותר בריצה",
  "Change history ({count})": "היסטוריית שינויים ({count})",
  "Rejected": "נדחה",
  "{source}, approved by the coach": "{source}, באישור המאמן/ת",

  // Athlete profile
  "{who} entered a personal record in the profile on {entered}": "{who} הזין/ה שיא אישי בפרופיל ב-{entered}",
  "{who} entered a personal record in the profile": "{who} הזין/ה שיא אישי בפרופיל",
  "{distance} in {time}": "{distance} ב-{time}",
  "{result}, run on {date}": "{result}, בתאריך {date}",
  "The athlete": "הספורטאי/ת",
  "Waiting for coach approval": "ממתין לאישור המאמן",
  "Not approved by the coach": "לא אושר על ידי המאמן",
  "Your personal record was sent to your coach for approval. Your training paces will update once it is approved.": "השיא האישי נשלח לאישור המאמן. קצבי האימון יתעדכנו לאחר האישור.",
  "Changes to the threshold pace and heart rate go to your coach for approval.": "שינויים בקצב הסף ובדופק נשלחים לאישור המאמן/ת.",
  "Waiting for your coach: {value}": "ממתין לאישור המאמן/ת: {value}",
  "Only your coach can clear this value.": "רק המאמן/ת יכול/ה למחוק את הערך הזה.",
  "Your changes to the training values went to your coach for approval.": "השינויים בערכי האימון נשלחו לאישור המאמן/ת.",
  "Couldn't send {fields} to your coach. {message}": "לא הצלחנו לשלוח את {fields} למאמן/ת. {message}",

  // Workouts recalculated after an approval
  "Updated from the profile": "עודכן לפי הפרופיל",
  "Paces and heart rate were recalculated from the profile on {date}": "הקצבים והדופק חושבו מחדש לפי הפרופיל ב-{date}",

  // Garmin health permission
  "Garmin doesn't share your health data, so your resting HR and VO2max can't update your training values. Reconnect Garmin and keep 'Daily health stats' turned on.": "Garmin לא משתף את נתוני הבריאות שלך, ולכן דופק המנוחה וה-VO2max לא יכולים לעדכן את ערכי האימון. יש לחבר מחדש את Garmin ולהשאיר את 'Daily health stats' מופעל.",
};
