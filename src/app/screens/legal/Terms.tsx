import { Link } from 'react-router';
import { t, tk } from '../../i18n/i18n.ts';
import { LegalContactEmail, LegalPage, type LegalSection } from './LegalPage';

// DRAFT terms of service in plain English. They have not had a legal review yet.

const SECTIONS: LegalSection[] = [
  {
    title: tk('The service'),
    paragraphs: [
      tk("Ofir\'s Running Club helps running coaches plan workouts for their athletes, send them to the athlete's Garmin watch, and compare each run with its plan. These terms apply to everyone who uses it: athletes, coaches and club owners."),
    ],
  },
  {
    title: tk('Your account'),
    bullets: [
      tk("Accounts are invite-only. Your club's coach or owner creates yours."),
      tk('Keep your password to yourself. You are responsible for what happens in your account.'),
      tk('Tell us straight away if you think someone else has used your account.'),
      tk('Coaches and club owners may only invite people who agreed to be coached in the app.'),
    ],
  },
  {
    title: tk('Training and health'),
    paragraphs: [
      tk('Ofir\'s Running Club is a training tool, not medical advice. Workouts, paces, zones and comparisons are guidance only. Listen to your body, stop if something feels wrong, and check with a doctor before you start or change a training plan, especially if you have a health condition.'),
      tk('Your coach, not Ofir\'s Running Club, decides what goes into your plan.'),
    ],
  },
  {
    title: tk('Garmin'),
    paragraphs: [
      tk('Sending workouts to your watch and bringing runs back needs a connected Garmin account. Garmin is a separate company with its own terms. If Garmin changes or stops its service, parts of Ofir\'s Running Club may not work. You can ask your coach to disconnect Garmin at any time, or remove Ofir\'s Running Club from the connected apps in your Garmin account.'),
    ],
  },
  {
    title: tk('Fair use'),
    bullets: [
      tk('Use the app only for coaching and training.'),
      tk('Do not try to reach data you are not allowed to see, break the service, or overload it.'),
      tk('Do not upload content that is unlawful or that you have no right to share.'),
    ],
  },
  {
    title: tk('Your content and data'),
    paragraphs: [
      tk('Your runs, workouts and notes stay yours. You let us store them and show them to you and the coaches in your club so the service can work. How we handle personal data is set out in the Privacy Policy.'),
    ],
  },
  {
    title: tk('Availability'),
    paragraphs: [
      tk('We work to keep Ofir\'s Running Club running and your data safe, but the service is provided as it is, and we cannot promise it will always be available or free of errors. As far as the law allows, we are not liable for indirect losses or for training decisions made from what the app shows.'),
    ],
  },
  {
    title: tk('Ending your account'),
    paragraphs: [
      tk('You can stop using Ofir\'s Running Club at any time and ask us to delete your account. We may suspend an account that breaks these terms. Your club owner can also remove you from the club.'),
    ],
  },
  {
    title: tk('Changes to these terms'),
    paragraphs: [
      tk('We may update these terms. We will change the date at the top and tell you in the app about changes that matter. If you keep using the app after a change, the new terms apply.'),
    ],
  },
];

export function Terms() {
  return (
    <LegalPage
      title={t('Terms of Service')}
      intro={t('The rules for using Ofir\'s Running Club, in plain English.')}
      sections={SECTIONS}
      footer={(
        <section className="flex min-w-0 flex-col gap-2" aria-labelledby="terms-contact-title">
          <h2 id="terms-contact-title" className="g-h3 m-0">{t('Contact')}</h2>
          <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
            {t('Questions about these terms:')} <LegalContactEmail />
          </p>
          <p className="m-0 text-[15px] leading-relaxed text-g-text-2">
            {t('See also the')} <Link to="/privacy" className="g-link">{t('Privacy Policy')}</Link>.
          </p>
        </section>
      )}
    />
  );
}
