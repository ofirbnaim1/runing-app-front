import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { t } from '../../i18n/i18n.ts';
import { ClubMembersPanel, useClubMembers } from '../../screens/ClubMembers';
import { SectionHead } from './MeSections';

/**
 * "You" > club section (coach, admin and owner workspaces): the club's coaches and members, adding a coach
 * (owner / admin only) and password resets. It replaces the old /planning/members screen; that URL redirects to
 * /me?section=club, which scrolls here.
 */
export function MeClubSection() {
  const state = useClubMembers();
  const [searchParams] = useSearchParams();
  const ref = useRef<HTMLElement | null>(null);
  const wanted = searchParams.get('section') === 'club';

  useEffect(() => {
    if (wanted) ref.current?.scrollIntoView({ block: 'start' });
  }, [wanted]);

  return (
    <section ref={ref} id="me-club" aria-labelledby="me-club-title" className="flex min-w-0 scroll-mt-24 flex-col gap-3" data-testid="me-club">
      <SectionHead id="me-club-title" title={t('Club coaches and members')} />
      <ClubMembersPanel state={state} />
    </section>
  );
}
