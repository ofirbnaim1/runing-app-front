import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

/**
 * The one place secondary links live on the signed-out and Garmin screens: a centred row at the bottom of the page,
 * items separated by a middle dot, terms and privacy always last. `lead` is a sentence before the links (the consent
 * line on the Garmin connect screen); `extra` items come first (e.g. the coach-join link).
 */
export function AuthFooterLinks({ lead, extra = [], className }: { lead?: ReactNode; extra?: ReactNode[]; className?: string }) {
  const items = [
    ...extra,
    <Link key="terms" to="/terms" className="g-link inline-flex min-h-11 items-center">{t('Terms of Service')}</Link>,
    <Link key="privacy" to="/privacy" className="g-link inline-flex min-h-11 items-center">{t('Privacy Policy')}</Link>,
  ];
  return (
    <footer className={cn('g-small g-muted m-0 flex flex-wrap items-center justify-center gap-x-2 text-center', className)} data-testid="auth-footer-links">
      {lead ? <span>{lead}</span> : null}
      {items.map((item, index) => (
        <Fragment key={index}>
          {/* After a lead sentence the two legal links read as one phrase ("the terms and the privacy policy"). */}
          {index > 0 ? (lead && index === items.length - 1 ? <span>{t('and')}</span> : <span aria-hidden="true">·</span>) : null}
          {item}
        </Fragment>
      ))}
    </footer>
  );
}
