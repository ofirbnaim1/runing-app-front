# כללי UI ועיצוב (ui-conventions)

מסמך מחייב לכל מי שנוגע בממשק (בני אדם וסוכנים). הוא משלים את `CLAUDE.md` ואת `docs/glass-design-system.md`.
מקור המחקר והנימוקים: דוח S4 (`s4-design-research.html`, הועבר ל-Ofir). נכון ל-2026-10-17.

> סימון: **[קיים]** = מה שהקוד עושה היום. **[יעד]** = ההמלצה של S4-01 שטרם יושמה בקוד; עד שתיושם, אל תמציאו חלופה, השתמשו ברכיב הקיים הקרוב ביותר.

## 1. כללי ניסוח (Wording)

| כלל | פירוט |
| --- | --- |
| ריצה שלא תוזמנה | התגית היחידה היא **"לא מתוכנן"**. לא "ריצה חופשית", לא "ריצה", לא "ריצת Garmin". ריצה שיש לה שם מציגה את השם. אין תגית כפולה. |
| כפתור פתיחת אימון | תמיד **"פרטי האימון"**. כפתור קטן (`g-btn g-btn-sm`), בלי דגל. דגל מירוץ רק על אימון שהוא באמת מירוץ. |
| שם המוצר | אין טקסט "RunCompare" בממשק. משתמשים בשם המועדון ובלוגו שלו. (שמות פנימיים בקוד ובמסמכים נשארים.) |
| קצב בסיס | "קצב סף" (לא "קצב בסיס"). Easy=E, Medium=M, Fast=T לפי טבלת Daniels. |
| אנגלית | אין אנגלית גלויה בממשק (כולל aria-label, placeholder, title, הודעות שגיאה, "workouts", "Your average..."). קיצורים מקובלים (km, bpm, VDOT) ושם המותג Garmin רק דרך המילון. |
| מחרוזות | כל טקסט גלוי עובר דרך i18n (`src/app/i18n`). אין מחרוזת קשיחה בתוך רכיב. מילון חדש מכוסה ב-`dictionary-coverage.test.ts`. |
| החלטות ניסוח | החלטה על ניסוח או עיצוב חלה על כל האפליקציה. לפני שמשנים מונח מחפשים את כל המופעים שלו (grep) ומעדכנים הכול באותו PR. |
| סטטוס אימון | **בוצע / חלקי / לא בוצע / מתוכנן / לא מתוכנן**. לא "הושלם", לא "הוחמץ". |
| ספירת אימונים | בעברית עם כללי הרבים: "אימון אחד", "שני אימונים", "3 אימונים". לא "3 workouts". |
| כותרת בלוק הפעילות | "פרטי הפעילות" (לא "הקפות מוקלטות"). |
| הלוח | "לוח" אצל המתאמן והמאמן. לא "לוח שנה", "לוח אימונים", "השבוע שלי", "תזמון". |
| פרופיל והגדרות | "אני". |
| שם פריט בתפריט | זהה לכותרת המסך שהוא פותח. |
| תוויות פעולה | שמות פעולה, לא פקודה: "סימון כשולם", "הוספת תשלום", "מחיקה", "שמירה". |
| יצירת מאמן | "הוספת מאמן/ת". |

הרשימה נאכפת ב-`src/app/i18n/wording-guard.test.ts`: ניסוח ישן שחוזר מכשיל את `npm test`. שימוש לגיטימי ולא-UI במילה ישנה נרשם שם ברשימת ההיתרים, עם נימוק.

## 2. כללי עיצוב (Design)

1. **כרטיס אחד.** כל משטח "חלבי/זכוכית" הוא `GlassCard` (שכבת `g-glass g-card`) עם הטוקנים בסעיף 5.1. אסור להמציא כרטיס מקומי (`rounded-xl border bg-white/5` וכד'). משטח פנימי בתוך כרטיס = `variant="tile"` (בלי blur). Solid רק למקרי חפיפה או ביצועים.
2. **Dropdown סטנדרט אחד.** כל בחירה מרשימה משתמשת ברכיב `AppSelect` (סעיף 5.2). אסור `<select>` נייטיבי חדש ואסור dropdown מקומי. תפריט פעולות (שלוש נקודות) נשאר `DropdownMenu` של Radix, בעיצוב זהה.
3. **הכול RTL.** `dir="rtl"` מהשורש. מאפיינים לוגיים (`ms-`, `me-`, `ps-`, `pe-`, `text-start`, `inset-inline-*`) ולא `left/right`. מספרים בטבלאות מיושרים כמו שאר הטבלה (`text-align: start` + `font-variant-numeric: tabular-nums`); ערך עם תווים לטיניים או נקודתיים (קצב `5:30`, טווח `4:50-5:10`) עטוף ב-`unicode-bidi: isolate` כדי שלא יתהפך.
4. **שום דבר לא נחתך** ברוחבים 360, 390, 430 (מובייל), 1366 ו-1920 (דסקטופ). בדיקה חיה חובה לכל שינוי UI: אין גלילה אופקית בעמוד, כותרות לא נבלעות בקצה, טקסט לא נחתך (`min-width: 0`, `overflow-wrap: anywhere` במקום `truncate` על טקסט חשוב).
5. **`dvh` ולא `vh`.** גובה מסך מלא = `min-height: 100dvh` (גיבוי `100vh` לפניו). גם בגיליונות תחתונים: `max-height: 85dvh`.
6. **Safe-area.** כל אלמנט שמודבק לקצה (כותרת עליונה, דוק ניווט, גיליון תחתון, כפתור צף) מוסיף `env(safe-area-inset-*)`. כותרת עמוד במובייל משתמשת ב-`pt-safe`.
7. **גודל טקסט בדסקטופ.** גוף טקסט לפחות 16px ב-1366 וב-1920 (סעיף 5.3). אסור `text-[Npx]` מתחת ל-12px, ואסור טקסט משני מתחת ל-13px בדסקטופ.
8. **מגע.** יעדי לחיצה לפחות 44px במכשיר מגע; שדות קלט 16px (מניעת זום ב-iOS).
9. **צבע = משמעות.** צבעי סטטוס רק מ-`statusTone.ts`; סגול הוא מותג בלבד. גרפים: הבדל גוון ברור בין סדרות סמוכות, גוונים חלביים/שקופים.

## 3. כללי תהליך (Process)

- **PR נפרד לפרונט ולבקאנד.** שינוי חוזה API = שני PR, ומציינים איזה צד לא אומת.
- **לכל משימה קריטריון קבלה** כתוב מראש (מה רואים, באיזה מסך, באיזה רוחב) ומאומת בסוף.
- **פיצ'ר גדול = אפיון קודם** (spec קצר שאושר) ורק אז קוד.
- commit מקומי לכל שינוי לוגי אחרי `npm test` ו-`npm run build`; בלי push/deploy בלי אישור (push ל-`main` = ייצור).
- אין תלות חדשה בלי אישור. (הרכיבים בסעיף 5 בנויים על תלויות שכבר קיימות.)
- דוחות בעברית: RTL מלא, HTML עם `dir="rtl"`.

## 4. בדיקת "סיום" לשינוי UI

360 / 390 / 430 / 1366 / 1920; מקלדת בלבד; אין גלילה אופקית; אין אנגלית גלויה; אין "RunCompare" גלוי; אין `<select>` חדש; אין כרטיס מקומי חדש.

## 5. טוקנים ורכיבים מומלצים [יעד]

### 5.1 כרטיס חלבי - "Milky Orchid" (מומלץ)

מחליף את `--g-surface` / `g-glass` (היום: גרדיאנט `rgba(40,37,50,.66)`, blur 24px, רדיוס 22px). האפליקציה כרגע dark-only; ערכי ה-light מוגדרים לעתיד.

```css
:root, :root[data-theme='dark'] {
  --g-card-bg: linear-gradient(180deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.045) 100%);
  --g-card-blur: blur(20px) saturate(150%);
  --g-card-border: 1px solid rgba(255,255,255,0.12);
  --g-card-shadow: inset 0 1px 0 rgba(255,255,255,0.10), 0 1px 2px rgba(0,0,0,0.35), 0 18px 44px -20px rgba(0,0,0,0.60);
  --g-card-radius: 20px;
  --g-tile-bg: rgba(255,255,255,0.04);      /* בלי blur */
  --g-tile-border: 1px solid rgba(255,255,255,0.07);
  --g-tile-radius: 14px;
  --g-card-fallback: rgba(34,32,44,0.92);   /* כשאין backdrop-filter */
}
:root[data-theme='light'] {
  --g-card-bg: linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.58) 100%);
  --g-card-blur: blur(20px) saturate(160%);
  --g-card-border: 1px solid rgba(40,30,70,0.10);
  --g-card-shadow: inset 0 1px 0 rgba(255,255,255,0.90), 0 1px 2px rgba(40,30,70,0.08), 0 18px 40px -22px rgba(40,30,70,0.25);
  --g-tile-bg: rgba(40,30,70,0.04);
  --g-tile-border: 1px solid rgba(40,30,70,0.08);
  --g-card-fallback: rgba(250,248,255,0.94);
}
.g-card {
  background: var(--g-card-bg); border: var(--g-card-border); box-shadow: var(--g-card-shadow);
  border-radius: var(--g-card-radius);
  -webkit-backdrop-filter: var(--g-card-blur); backdrop-filter: var(--g-card-blur);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .g-card { background: var(--g-card-fallback); }
}
```

ריפוד: 18px מובייל, 22px דסקטופ (md), 28px (lg) - כמו היום. בלי כרטיס עם blur בתוך כרטיס עם blur (רק `tile`). חלופות שנבחנו: Frost Veil (עבה, רדיוס 16px) ו-Clear Glass (שקוף מאוד, רדיוס 26px) - ראו הדוח.

### 5.2 AppSelect (dropdown סטנדרט)

מיקום מוצע: `src/app/components/ui/app-select.tsx`. נבנה על תלויות שכבר ב-`package.json`: `@radix-ui/react-popover` + `cmdk` (דסקטופ), `vaul` (גיליון תחתון במובייל), `lucide-react`. אין תלות חדשה.

- API: `value`, `onValueChange`, `options: {value,label,hint?,group?,disabled?}[]`, `placeholder`, `label`, `searchable?` (ברירת מחדל: `options.length > 8`), `disabled`, `invalid`, `clearable`.
- RTL: `dir="rtl"` מפורש על ה-popover/sheet; chevron וסימון V בקצה הסיום (שמאל), טקסט `text-start`.
- חיפוש: שדה מעל הרשימה כשיש יותר מ-8 אפשרויות; נרמול עברית (הסרת ניקוד, lowercase, trim); מצב ריק "לא נמצאו תוצאות".
- דסקטופ (`min-width: 768px` וגם `pointer: fine`): Popover צמוד ל-trigger, רוחב = רוחב ה-trigger (`--radix-popover-trigger-width`, מינימום 220px), גובה מרבי `min(320px, available-height)`, פריט 40px, פונט 15-16px, משטח solid בעיצוב הכרטיס.
- מובייל: גיליון תחתון (vaul): ידית, כותרת, חיפוש (16px), פריט 48px, `max-height: 85dvh`, ריפוד `env(safe-area-inset-bottom)`, סגירה בגרירה / לחיצה בחוץ / Esc.
- מקלדת: Enter/Space/ArrowDown פותחים; ArrowUp/Down, Home/End, הקלדה (type-ahead), Enter בוחר, Esc סוגר ומחזיר פוקוס ל-trigger. ARIA: `role="combobox"`, `aria-expanded`, `aria-controls`, אפשרויות `role="option"` + `aria-selected`. במגע לא עושים auto-focus לחיפוש (המקלדת תכסה את הרשימה).
- Trigger: גובה 44px (מגע) / 40px (עכבר), סגנון `g-input`, טבעת פוקוס אורכידאה.

### 5.3 סולם טיפוגרפיה [יעד]

| טוקן | מובייל 360-430 | דסקטופ 1024-1599 (כולל 1366) | דסקטופ 1600+ (כולל 1920) | שימוש |
| --- | --- | --- | --- | --- |
| `--t-caption` | 12px | 13px | 14px | ציר גרף, מטא (מינימום מוחלט) |
| `--t-small` | 13px | 14px | 15px | טקסט משני, תאי טבלה צפופים |
| `--t-body` | 15px | **16px** | **17px** | גוף טקסט, תאי טבלה, שדות |
| `--t-lead` | 16px | 17px | 18px | פסקת פתיחה, כפתורים |
| `--t-h3` | 17px | 18px | 20px | כותרת כרטיס |
| `--t-h2` | 21px | 24px | 26px | כותרת קטע |
| `--t-h1` | 28px | 32px | 36px | כותרת עמוד |
| `--t-stat` | 36px | 44px | 52px | מספרים גדולים (StatTile) |

מימוש מומלץ: לעקוף ב-`@theme` של Tailwind v4 את `--text-xs/sm/base` בדסקטופ, כך ש-197 המופעים של `text-sm` ו-92 של `text-xs` גדלים בלי לגעת בכל רכיב, ואז להמיר את `text-[13.5px]` וחבריו (כ-135 מופעים) לטוקנים.

### 5.4 רכיבי יסוד משותפים [קיים]

`PageHeader` (כותרת גדולה שמתכווצת לסרגל דביק; השם = שם הפריט בתפריט), `CoachTopBar`, `StatusChip`, `WorkoutRow`, `DateNavigator`, `BottomSheet` (חלון קופץ אחד: גיליון תחתון במובייל, דיאלוג במרכז בדסקטופ; גם `DialogContent` לובש את אותו עור), טוקני טקסט `--t-*` ומחלקות `t-caption/t-small/t-cell/t-body/t-lead` במקום `text-[11.5px]`..`text-[13.5px]`, וכלל מרווחים (`.g-page-stack`, `--g-space-*`). תיעוד מלא: `docs/redesign-components.md`.
