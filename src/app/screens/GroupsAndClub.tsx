import { t } from '../i18n/i18n.ts';
import { useLocation, useNavigate } from 'react-router';
import { PageHeader, SegmentedControl } from '../components/glass';
import { useSession } from '../session-provider';
import { groupsMembersTabPath, pluralize, resolveGroupsMembersTab, type GroupsMembersTab } from '../utils/groupsMembers';
import { ClubMembersPanel, ClubMembersSummaryCard, countClubMembers, useClubMembers } from './ClubMembers';
import { PlanningGroupsPanel } from './PlanningGroups';
import { GLOSSARY } from '../copy/glossary';

const tabOptions = () => [
  { value: 'groups' as const, label: t(GLOSSARY.groups) },
  { value: 'members' as const, label: t('Club members') },
];

/**
 * Glass "Groups & Club" screen. Serves both /planning/groups (Planning groups tab) and
 * /planning/members (Club members tab); switching tabs navigates, so each tab keeps its URL.
 */
export function GroupsAndClub() {
  const location = useLocation();
  const navigate = useNavigate();
  const { authContext } = useSession();
  const tab = resolveGroupsMembersTab(location.pathname);
  const clubMembers = useClubMembers();

  const selectTab = (next: GroupsMembersTab) => {
    if (next !== tab) {
      navigate(groupsMembersTabPath(next));
    }
  };

  const clubName = clubMembers.data?.clubName || authContext?.club?.clubName || '';
  const subtitle = [
    clubName || null,
    clubMembers.data ? pluralize(countClubMembers(clubMembers.data), 'member') : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-24 pt-6 pt-safe lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        title={<><span className="lg:hidden">{tab === 'members' ? t('Club') : t('Groups')}</span><span className="hidden lg:inline">{t('Groups & Club')}</span></>}
        subtitle={subtitle || undefined}
        actions={<SegmentedControl ariaLabel={t('Groups and club sections')} options={tabOptions()} value={tab} onChange={selectTab} />}
      />

      {tab === 'groups' ? (
        <PlanningGroupsPanel
          aside={<ClubMembersSummaryCard state={clubMembers} onManage={() => selectTab('members')} />}
        />
      ) : (
        <ClubMembersPanel state={clubMembers} />
      )}
    </div>
  );
}
