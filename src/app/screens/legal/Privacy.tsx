import { LegalContactEmail, LegalPage, type LegalSection } from './LegalPage';

// DRAFT privacy policy in plain English. It has not had a legal review yet.

const SECTIONS: LegalSection[] = [
  {
    title: 'Who we are',
    paragraphs: [
      "RunningApp is a small coaching app. Coaches plan running workouts, the workouts go to the athlete's Garmin watch, and the runs come back so athlete and coach can compare the plan with what happened.",
    ],
  },
  {
    title: 'What we collect',
    bullets: [
      'Account details: your name, email address, role (athlete, coach or club owner), club and group, and an optional photo, phone number, address and workplace.',
      'Your running profile: date of birth, max HR, resting HR, threshold HR, a reference pace, personal bests and your goal race.',
      'Garmin activities, once you connect Garmin: your runs with time, distance, pace, laps, splits, GPS route and the activity file Garmin sends.',
      'Heart rate data that comes with your Garmin activities, and the training zones we work out from it.',
      'Workouts: the plans your coach builds for you, when they are scheduled, and whether they reached your watch.',
      'Feedback: how a run felt, and the notes and comments you and your coach leave on workouts.',
      'Technical data needed to keep you signed in and the service secure, such as sign-in times and error logs.',
    ],
  },
  {
    title: 'Why we use it',
    bullets: [
      "To run the service: sign you in, show your workouts and runs, and send your coach's workouts to your watch.",
      'To compare each run with its plan and show progress, zones and weekly totals.',
      'To let your coach and club see your training so they can coach you. Only people in your club with a coaching role can see it.',
      'To keep the service working and secure, and to fix problems.',
    ],
    paragraphs: [
      'We do not sell your data, we do not use it for advertising, and we do not share it with anyone outside your club except the service providers that host the app.',
    ],
  },
  {
    title: 'Your Garmin data',
    paragraphs: [
      "When you connect Garmin, you choose which permissions to give on Garmin's own screen. We use activity data to bring your runs in, and Workout import to send your coach's workouts to your watch. Keep Workout import turned on if you want the workouts on your watch.",
      'Garmin data is used only to show your training to you and your coach and to compare it with the plan. It is not sold and not used for anything else.',
      'You can disconnect Garmin at any time in Settings. We then tell Garmin to stop sending data and delete our access keys. Runs that already synced stay in your account until you ask us to delete them. You can also remove RunningApp from the connected apps in your Garmin account.',
    ],
  },
  {
    title: 'Where it is stored',
    paragraphs: [
      'Your data is stored on Amazon Web Services (AWS) in the EU, in the Frankfurt region (eu-central-1). It travels over encrypted connections and is stored encrypted. Passwords are stored as one-way hashes, never as plain text.',
    ],
  },
  {
    title: 'How long we keep it',
    paragraphs: [
      'We keep your data for as long as your account is active, so your training history stays complete. When an account is closed or you ask us to delete your data, we delete it within 30 days, unless the law requires us to keep something for longer.',
    ],
  },
  {
    title: 'Your choices and rights',
    bullets: [
      'See and correct your details in Profile at any time.',
      'Ask for a copy of your data.',
      'Ask us to delete your account and all your data. Email us and we will confirm once it is done.',
      'Disconnect Garmin in Settings to stop new data coming in.',
    ],
    paragraphs: [
      'If you are in the EU or UK you also have rights under the GDPR, including the right to complain to your local data protection authority.',
    ],
  },
  {
    title: 'Changes',
    paragraphs: [
      'If we change this policy we will update the date at the top and tell you in the app when the change matters.',
    ],
  },
];

export function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="What we collect, why, where it is kept and how to have it deleted."
      sections={SECTIONS}
      footer={(
        <section className="flex min-w-0 flex-col gap-2" aria-labelledby="privacy-contact-title">
          <h2 id="privacy-contact-title" className="g-h3 m-0">Contact</h2>
          <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
            Questions, a copy of your data, or a deletion request: email <LegalContactEmail />
          </p>
        </section>
      )}
    />
  );
}
