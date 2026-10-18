import { useSearchParams } from 'react-router';
import { PageHeader } from '../components/glass';
import { ProgressTabs } from '../navigation/ProgressTabs';
import { WeeklyTab } from '../components/progress/WeeklyTab';
import { FitnessTab } from '../components/progress/FitnessTab';
import { t } from '../i18n/i18n.ts';

/** Progress (/progress): is the plan being done, and is it improving week to week. Tabs: Weekly, Compare runs (own screen), Fitness. */
export function Progress() {
  const [params] = useSearchParams();
  const tab = params.get('tab') === 'fitness' ? 'fitness' : 'weekly';
  return (
    <div className="g-page-stack flex min-w-0 flex-col px-4 pt-safe pt-6 pb-8 lg:p-0" data-screen="progress">
      <PageHeader title={t('Progress')} />
      <ProgressTabs active={tab} />
      {tab === 'fitness' ? <FitnessTab /> : <WeeklyTab />}
    </div>
  );
}
