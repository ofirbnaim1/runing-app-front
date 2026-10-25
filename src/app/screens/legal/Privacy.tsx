import { t, tk } from '../../i18n/i18n.ts';
import { LegalContactEmail, LegalPage, type LegalSection } from './LegalPage';

// DRAFT privacy policy in plain English. It has not had a legal review yet.

const SECTIONS: LegalSection[] = [
  {
    title: tk('Who we are'),
    paragraphs: [
      tk("Ofir\'s Running Club is a small coaching app. Coaches plan running workouts, the workouts go to the athlete's Garmin watch, and the runs come back so athlete and coach can compare the plan with what happened."),
    ],
  },
  {
    title: tk('What we collect'),
    bullets: [
      tk('Account details: your name, email address, role (athlete, coach or club owner), club and group, and an optional photo, phone number, address and workplace.'),
      tk('Your running profile: date of birth, max HR, resting HR, threshold HR, a reference pace, personal bests and your goal race.'),
      tk('Garmin activities, once you connect Garmin: your runs with time, distance, pace, laps, splits, GPS route and the activity file Garmin sends.'),
      tk('Heart rate data that comes with your Garmin activities, and the training zones we work out from it.'),
      tk('Garmin health data, once you connect Garmin: daily summaries with heart rate and resting heart rate, and VO2max. We use them to suggest updates to your running profile, which your coach approves.'),
      tk('Workouts: the plans your coach builds for you, when they are scheduled, and whether they reached your watch.'),
      tk('Feedback: how a run felt, and the notes and comments you and your coach leave on workouts.'),
      tk('Technical data needed to keep you signed in and the service secure, such as sign-in times and error logs.'),
    ],
  },
  {
    title: tk('Why we use it'),
    bullets: [
      tk("To run the service: sign you in, show your workouts and runs, and send your coach's workouts to your watch."),
      tk('To compare each run with its plan and show progress, zones and weekly totals.'),
      tk('To let your coach and club see your training so they can coach you. Only people in your club with a coaching role can see it.'),
      tk('To keep the service working and secure, and to fix problems.'),
    ],
    paragraphs: [
      tk('We do not sell your data, we do not use it for advertising, and we do not share it with anyone outside your club except the service providers that host the app.'),
      tk('The service providers are Amazon Web Services, which stores the data and runs the app, Cloudflare, which serves the website, and OpenFreeMap, which serves the map tiles. When a map is shown, OpenFreeMap sees your IP address and the map area that is loaded.'),
    ],
  },
  {
    title: tk('Your Garmin data'),
    paragraphs: [
      tk("When you connect Garmin, you choose which permissions to give on Garmin's own screen. We use activity data to bring your runs in, and Workout import to send your coach's workouts to your watch. Keep Workout import turned on if you want the workouts on your watch."),
      tk('Garmin data is used only to show your training to you and your coach and to compare it with the plan. It is not sold and not used for anything else.'),
      tk('Garmin data is never passed to a third party, and it is not used to train AI models or to build any data set or knowledge base.'),
      tk('You can disconnect at any time yourself: remove Ofir\'s Running Club from the connected apps in your Garmin account. You can also ask your coach to disconnect Garmin, or email us. We then stop receiving data and delete our access keys. Runs that already synced stay in your account until you ask us to delete them.'),
    ],
  },
  {
    title: tk('Where it is stored'),
    paragraphs: [
      tk('Your data is stored on Amazon Web Services (AWS) in the EU, in the Frankfurt region (eu-central-1). It travels over encrypted connections and is stored encrypted. Passwords are stored as one-way hashes, never as plain text.'),
    ],
  },
  {
    title: tk('How long we keep it'),
    paragraphs: [
      tk('We keep your data for as long as your account is active, so your training history stays complete. When an account is closed or you ask us to delete your data, we delete it within 30 days, unless the law requires us to keep something for longer.'),
    ],
  },
  {
    title: tk('Your choices and rights'),
    bullets: [
      tk('See and correct your details in Profile at any time.'),
      tk('Ask for a copy of your data.'),
      tk('Ask us to delete your account and all your data. Email us and we will confirm once it is done.'),
      tk('Stop new data coming in: remove Ofir\'s Running Club from the connected apps in your Garmin account, or ask your coach or us to disconnect Garmin.'),
    ],
    paragraphs: [
      tk('If you are in the EU or UK you also have rights under the GDPR, including the right to complain to your local data protection authority.'),
    ],
  },
  {
    title: tk('Changes'),
    paragraphs: [
      tk('If we change this policy we will update the date at the top and tell you in the app when the change matters.'),
    ],
  },
];

export function Privacy() {
  return (
    <LegalPage
      title={t('Privacy Policy')}
      intro={t('What we collect, why, where it is kept and how to have it deleted.')}
      sections={SECTIONS}
      footer={(
        <section className="flex min-w-0 flex-col gap-2" aria-labelledby="privacy-contact-title">
          <h2 id="privacy-contact-title" className="g-h3 m-0">{t('Contact')}</h2>
          <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
            {t('Questions, a copy of your data, or a deletion request:')} <LegalContactEmail />
          </p>
        </section>
      )}
    />
  );
}
