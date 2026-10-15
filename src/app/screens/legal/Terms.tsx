import { Link } from 'react-router';
import { LegalContactEmail, LegalPage, type LegalSection } from './LegalPage';

// DRAFT terms of service in plain English. They have not had a legal review yet.

const SECTIONS: LegalSection[] = [
  {
    title: 'The service',
    paragraphs: [
      "RunningApp helps running coaches plan workouts for their athletes, send them to the athlete's Garmin watch, and compare each run with its plan. These terms apply to everyone who uses it: athletes, coaches and club owners.",
    ],
  },
  {
    title: 'Your account',
    bullets: [
      "Accounts are invite-only. Your club's coach or owner creates yours.",
      'Keep your password to yourself. You are responsible for what happens in your account.',
      'Tell us straight away if you think someone else has used your account.',
      'Coaches and club owners may only invite people who agreed to be coached in the app.',
    ],
  },
  {
    title: 'Training and health',
    paragraphs: [
      'RunningApp is a training tool, not medical advice. Workouts, paces, zones and comparisons are guidance only. Listen to your body, stop if something feels wrong, and check with a doctor before you start or change a training plan, especially if you have a health condition.',
      'Your coach, not RunningApp, decides what goes into your plan.',
    ],
  },
  {
    title: 'Garmin',
    paragraphs: [
      'Sending workouts to your watch and bringing runs back needs a connected Garmin account. Garmin is a separate company with its own terms. If Garmin changes or stops its service, parts of RunningApp may not work. You can disconnect Garmin at any time in Settings.',
    ],
  },
  {
    title: 'Fair use',
    bullets: [
      'Use the app only for coaching and training.',
      'Do not try to reach data you are not allowed to see, break the service, or overload it.',
      'Do not upload content that is unlawful or that you have no right to share.',
    ],
  },
  {
    title: 'Your content and data',
    paragraphs: [
      'Your runs, workouts and notes stay yours. You let us store them and show them to you and the coaches in your club so the service can work. How we handle personal data is set out in the Privacy Policy.',
    ],
  },
  {
    title: 'Availability',
    paragraphs: [
      'We work to keep RunningApp running and your data safe, but the service is provided as it is, and we cannot promise it will always be available or free of errors. As far as the law allows, we are not liable for indirect losses or for training decisions made from what the app shows.',
    ],
  },
  {
    title: 'Ending your account',
    paragraphs: [
      'You can stop using RunningApp at any time and ask us to delete your account. We may suspend an account that breaks these terms. Your club owner can also remove you from the club.',
    ],
  },
  {
    title: 'Changes to these terms',
    paragraphs: [
      'We may update these terms. We will change the date at the top and tell you in the app about changes that matter. If you keep using the app after a change, the new terms apply.',
    ],
  },
];

export function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="The rules for using RunningApp, in plain English."
      sections={SECTIONS}
      footer={(
        <section className="flex min-w-0 flex-col gap-2" aria-labelledby="terms-contact-title">
          <h2 id="terms-contact-title" className="g-h3 m-0">Contact</h2>
          <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
            Questions about these terms: email <LegalContactEmail />
          </p>
          <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
            See also the <Link to="/privacy" className="g-link">Privacy Policy</Link>.
          </p>
        </section>
      )}
    />
  );
}
