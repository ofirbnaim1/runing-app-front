import { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';

type SampleLap = {
  lap: number;
  type: string;
  duration: string;
  distance: string;
  pace: string;
  hr: string;
};

type SampleRow = {
  id: string;
  step: string;
  kind: 'warmup' | 'run' | 'recovery' | 'cooldown' | 'extra';
  repeat?: number;
  repeatCount?: number;
  target: string;
  plannedPace: string;
  actual: string;
  actualPace: string;
  delta: string;
  hr: string;
  details: string;
  laps?: SampleLap[];
};

type SampleWorkout = {
  id: string;
  name: string;
  summary: string;
  rows: SampleRow[];
};

type OptionBSummary = {
  duration: string;
  distance: string;
  pace: string;
  hr: string;
};

const intervalRows: SampleRow[] = [
  { id: 'warmup', step: 'Warmup', kind: 'warmup', target: '25:00', plannedPace: 'Easy', actual: '3.89 km · 25:00', actualPace: '6:26/km', delta: 'On plan', hr: '142', details: 'Easy opening segment', laps: [
    { lap: 1, type: 'Warmup', duration: '12:42', distance: '2.00 km', pace: '6:21/km', hr: '138' },
    { lap: 2, type: 'Warmup', duration: '12:18', distance: '1.89 km', pace: '6:30/km', hr: '146' },
  ] },
  ...Array.from({ length: 5 }, (_, index) => {
    const rep = index + 1;
    return [
      { id: `run-${rep}`, step: `Rep ${rep} · Run`, kind: 'run' as const, repeat: rep, repeatCount: 5, target: '1.50 km', plannedPace: '5:30/km', actual: `1.50 km · 8:${String(10 + index).padStart(2, '0')}`, actualPace: `${index % 2 ? '5:29' : '5:27'}/km`, delta: index % 2 ? '-0:01/km' : '-0:03/km', hr: String(152 + index), details: 'Run interval', laps: [
        { lap: 3 + index * 2, type: 'Run', duration: `8:${String(10 + index).padStart(2, '0')}`, distance: '1.50 km', pace: `${index % 2 ? '5:29' : '5:27'}/km`, hr: String(152 + index) },
      ] },
      { id: `recovery-${rep}`, step: `Rep ${rep} · Recovery`, kind: 'recovery' as const, repeat: rep, repeatCount: 5, target: '1:30', plannedPace: 'Easy', actual: `0.${13 + index} km · 1:30`, actualPace: `${6 + index}:5${index}/km`, delta: 'On plan', hr: String(139 + index), details: 'Recovery interval', laps: [
        { lap: 4 + index * 2, type: 'Recovery', duration: '1:30', distance: `0.${13 + index} km`, pace: `${6 + index}:5${index}/km`, hr: String(139 + index) },
      ] },
    ];
  }).flat(),
  { id: 'cooldown', step: 'Cooldown', kind: 'cooldown', target: '15:00', plannedPace: 'Easy', actual: '2.21 km · 15:00', actualPace: '6:47/km', delta: 'On plan', hr: '145', details: 'Easy closing segment', laps: [{ lap: 13, type: 'Cooldown', duration: '15:00', distance: '2.21 km', pace: '6:47/km', hr: '145' }] },
  { id: 'extra', step: 'Extra KM', kind: 'extra', target: 'Not planned', plannedPace: '—', actual: '0.42 km · 2:51', actualPace: '6:47/km', delta: '+0.42 km', hr: '149', details: 'Recorded after cooldown', laps: [{ lap: 14, type: 'Extra', duration: '2:51', distance: '0.42 km', pace: '6:47/km', hr: '149' }] },
];

const fartlekRows: SampleRow[] = Array.from({ length: 6 }, (_, index) => {
  const rep = index + 1;
  return [
    { id: `f-fast-a-${rep}`, step: `Rep ${rep} · Fast`, kind: 'run' as const, repeat: rep, repeatCount: 6, target: '2:00', plannedPace: 'Fast', actual: `0.${48 + index} km · 2:00`, actualPace: `4:${8 + index}/km`, delta: 'On target', hr: String(158 + index), details: 'Fast interval', laps: [{ lap: index * 4 + 1, type: 'Fast', duration: '2:00', distance: `0.${48 + index} km`, pace: `4:${8 + index}/km`, hr: String(158 + index) }] },
    { id: `f-easy-a-${rep}`, step: `Rep ${rep} · Easy`, kind: 'recovery' as const, repeat: rep, repeatCount: 6, target: '1:00', plannedPace: 'Easy', actual: '0.15 km · 1:00', actualPace: '6:40/km', delta: 'On target', hr: String(148 + index), details: 'Easy interval' },
    { id: `f-fast-b-${rep}`, step: `Rep ${rep} · Fast`, kind: 'run' as const, repeat: rep, repeatCount: 6, target: '1:00', plannedPace: 'Fast', actual: '0.24 km · 1:00', actualPace: '4:10/km', delta: 'On target', hr: String(160 + index), details: 'Fast interval' },
    { id: `f-easy-b-${rep}`, step: `Rep ${rep} · Easy`, kind: 'recovery' as const, repeat: rep, repeatCount: 6, target: '1:00', plannedPace: 'Easy', actual: '0.14 km · 1:00', actualPace: '7:09/km', delta: '+0:29/km', hr: String(146 + index), details: 'Easy interval' },
  ];
}).flat();

const samples: SampleWorkout[] = [
  { id: 'intervals', name: 'Intervals 1500 × 5', summary: '25:00 warmup · 5 × (1.50 km run + 1:30 recovery) · 15:00 cooldown', rows: intervalRows },
  { id: 'fartlek', name: 'Fartlek Repeat 6', summary: '6 × (2:00 fast · 1:00 easy · 1:00 fast · 1:00 easy)', rows: fartlekRows },
  { id: 'steady', name: 'Progressive steady run', summary: '15:00 warmup · 35:00 steady · 10:00 cooldown', rows: [
    { id: 's-warmup', step: 'Warmup', kind: 'warmup', target: '15:00', plannedPace: 'Easy', actual: '2.34 km · 15:00', actualPace: '6:25/km', delta: 'On plan', hr: '138', details: 'Comfortable start' },
    { id: 's-steady', step: 'Steady run', kind: 'run', target: '35:00', plannedPace: '5:45/km', actual: '6.12 km · 35:00', actualPace: '5:43/km', delta: '-0:02/km', hr: '153', details: 'Continuous effort' },
    { id: 's-cooldown', step: 'Cooldown', kind: 'cooldown', target: '10:00', plannedPace: 'Easy', actual: '1.48 km · 10:00', actualPace: '6:45/km', delta: 'On plan', hr: '141', details: 'Easy finish' },
  ] },
];

const optionBSummaries: Record<string, OptionBSummary> = {
  intervals: { duration: '1:31:21', distance: '14.77 km', pace: '6:11/km', hr: '148' },
  fartlek: { duration: '30:00', distance: '6.06 km', pace: '4:57/km', hr: '154' },
  steady: { duration: '1:00:00', distance: '9.94 km', pace: '6:02/km', hr: '148' },
};

const rowTone: Record<SampleRow['kind'], string> = {
  warmup: 'border-l-2 border-l-amber-400',
  run: 'border-l-2 border-l-[var(--g-accent)]',
  recovery: 'border-l-2 border-l-violet-400',
  cooldown: 'border-l-2 border-l-[var(--g-good)]',
  extra: 'border-l-2 border-l-orange-400 bg-orange-500/[0.04]',
};

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-g-muted';
const td = 'px-4 py-3.5 align-top text-sm text-g-text';

function OptionFrame({ title, description, pros, cons, useCase, children }: { title: string; description: string; pros: string; cons: string; useCase: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-g-hair pt-10" data-poc-option={title.slice(0, 8)}>
      <div className="mb-5 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-g-accent">{title}</p>
          <h2 className="mt-1 text-2xl font-semibold text-g-text">{description}</h2>
        </div>
        <p className="max-w-xl text-sm leading-6 text-g-muted"><span className="font-semibold text-g-text">Best use:</span> {useCase}</p>
      </div>
      {children}
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <p className="border-l-2 border-[var(--g-good)] pl-3 text-g-text-2"><span className="font-semibold text-actual">Pro:</span> {pros}</p>
        <p className="border-l-2 border-amber-500 pl-3 text-g-text-2"><span className="font-semibold text-amber-400">Con:</span> {cons}</p>
      </div>
    </section>
  );
}

function GroupedTable({ rows }: { rows: SampleRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-g-hair">
      <table className="w-full min-w-[760px] border-collapse bg-[var(--g-well)]" data-testid="poc-option-a-table">
        <thead className="bg-[var(--g-well)]"><tr><th className={th}>Step</th><th className={th}>Target</th><th className={th}>Actual</th><th className={th}>Difference</th><th className={th}>HR / Notes</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className={`border-t border-g-hair ${rowTone[row.kind]}`}>
          <td className={`${td} font-semibold text-g-text`}>{row.step}</td>
          <td className={td}><strong className="block text-g-text">{row.target}</strong><span className="mt-1 block text-g-muted">{row.plannedPace}</span></td>
          <td className={td}><strong className="block text-g-text">{row.actual}</strong><span className="mt-1 block text-actual">{row.actualPace}</span></td>
          <td className={`${td} font-semibold tabular-nums text-g-accent`}>{row.delta}</td>
          <td className={td}><span className="block">HR {row.hr}</span><span className="mt-1 block text-g-muted">{row.details}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

const optionBStepLabel = (row: SampleRow) => ({
  warmup: 'Warmup',
  run: 'Run',
  recovery: 'Recovery',
  cooldown: 'Cooldown',
  extra: 'Extra KM',
})[row.kind];

const optionBFilterOptions = ['All', 'Warmup', 'Run', 'Recovery', 'Cooldown', 'Extra KM', 'Not planned'] as const;
type OptionBFilter = typeof optionBFilterOptions[number];

const optionBMatchesFilter = (row: SampleRow, filter: OptionBFilter) => filter === 'All'
  || optionBStepLabel(row) === filter
  || (filter === 'Not planned' && row.target === 'Not planned');

function TwoLineTable({ rows, summary }: { rows: SampleRow[]; summary: OptionBSummary }) {
  const [expandedRowId, setExpandedRowId] = useState<string | null>(rows.find((row) => row.kind === 'run')?.id ?? null);
  const [typeFilter, setTypeFilter] = useState<OptionBFilter>('All');
  const visibleRows = rows.filter((row) => optionBMatchesFilter(row, typeFilter));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5" aria-label="Filter Option B by type" data-testid="option-b-type-filter">
        <span className="mr-1 text-xs font-semibold uppercase tracking-[0.12em] text-g-muted">Type</span>
        {optionBFilterOptions.map((filter) => <button key={filter} type="button" onClick={() => setTypeFilter(filter)} aria-pressed={typeFilter === filter} className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${typeFilter === filter ? 'bg-[var(--g-accent)] text-g-on-accent' : 'bg-[var(--g-well)] text-g-muted hover:text-g-text'}`}>{filter}</button>)}
      </div>
      <div className="overflow-hidden rounded-lg border border-g-hair">
      <table className="w-full table-fixed border-collapse bg-[var(--g-well)]" data-testid="poc-option-b-table">
        <thead className="bg-[var(--g-well)]"><tr><th className={th}>Step</th><th className={th}>Target</th><th className={th}>Actual</th><th className={th}>Δ</th></tr></thead>
        <tbody>{visibleRows.map((row) => {
          const hasLaps = Boolean(row.laps?.length);
          const isExpanded = expandedRowId === row.id;
          const visibleStep = optionBStepLabel(row);
          const lapReference = row.laps?.[0]?.lap;
          return <Fragment key={row.id}>
            <tr className={`border-t border-g-hair ${rowTone[row.kind]}`}>
              <td className="w-[30%] px-2 py-3 align-top text-sm font-semibold text-g-text sm:w-[25%] sm:px-4 sm:py-3.5">
                <div className="flex items-center gap-1">
                  {hasLaps ? <button type="button" onClick={() => setExpandedRowId(isExpanded ? null : row.id)} className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-g-muted transition-colors hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--g-bg)]" aria-expanded={isExpanded} aria-controls={`option-b-laps-${row.id}`} aria-label={`${isExpanded ? 'Collapse' : 'Expand'} lap details for ${visibleStep}${lapReference ? `, lap ${lapReference}` : ''}`} data-testid={`option-b-expand-${row.id}`}><ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} /></button> : <span className="h-9 w-9 shrink-0" />}
                  <span data-testid={`option-b-step-${row.id}`}>{visibleStep}</span>
                </div>
              </td>
              <td className="w-[23%] px-2 py-3 align-top text-sm text-g-text sm:w-[25%] sm:px-4 sm:py-3.5"><span className="font-semibold text-g-text">{row.target}</span><span className="mt-1 block text-xs text-g-muted">Planned pace · {row.plannedPace}</span></td>
              <td className="w-[31%] px-2 py-3 align-top text-sm text-g-text sm:w-[34%] sm:px-4 sm:py-3.5"><span className="font-semibold text-g-text">{row.actual}</span><span className="mt-1 block text-xs text-actual">Actual pace · {row.actualPace} · HR {row.hr}</span></td>
              <td className="w-[16%] px-2 py-3 text-right align-top text-xs font-semibold tabular-nums text-g-accent sm:px-4 sm:py-3.5 sm:text-left sm:text-sm">{row.delta}</td>
            </tr>
            {isExpanded && row.laps ? <tr className="border-t border-g-hair bg-white/[0.03]" id={`option-b-laps-${row.id}`} data-testid={`option-b-laps-${row.id}`}><td colSpan={4} className="px-3 py-3 sm:px-5">
              <table className="w-full table-fixed border-collapse text-xs sm:text-sm" aria-label={`Laps for ${visibleStep}${lapReference ? `, starting at lap ${lapReference}` : ''}`}>
                <thead><tr className="text-g-muted"><th className="w-[14%] px-1 py-2 text-left font-medium sm:w-auto sm:px-2">Lap</th><th className="w-[22%] px-1 py-2 text-left font-medium sm:w-auto sm:px-2">Duration</th><th className="w-[24%] px-1 py-2 text-left font-medium sm:w-auto sm:px-2">Distance</th><th className="w-[26%] px-1 py-2 text-left font-medium sm:w-auto sm:px-2">Pace</th><th className="w-[14%] px-1 py-2 text-right font-medium sm:w-auto sm:px-2">HR</th></tr></thead>
                <tbody>{row.laps.map((lap) => <tr key={`${row.id}-lap-${lap.lap}`} className="border-t border-g-hair-soft text-g-text"><td className="px-1 py-2.5 tabular-nums sm:px-2">{lap.lap}</td><td className="px-1 py-2.5 tabular-nums sm:px-2">{lap.duration}</td><td className="px-1 py-2.5 tabular-nums sm:px-2">{lap.distance}</td><td className="px-1 py-2.5 tabular-nums text-actual sm:px-2">{lap.pace}</td><td className="px-1 py-2.5 text-right tabular-nums sm:px-2">{lap.hr}</td></tr>)}</tbody>
              </table>
            </td></tr> : null}
          </Fragment>;
        })}</tbody>
        <tfoot data-testid="option-b-summary"><tr className="border-t-2 border-white/[0.16] bg-white/[0.03]"><th scope="row" className="px-2 py-4 text-left text-sm font-semibold text-g-text sm:px-4">Summary</th><td className="px-2 py-4 text-xs text-g-muted sm:px-4">Sample workout totals</td><td className="px-2 py-4 text-sm font-semibold text-g-text sm:px-4"><span className="block">{summary.distance} · {summary.duration}</span><span className="mt-1 block text-xs font-normal text-actual">Avg pace · {summary.pace} · Avg HR {summary.hr}</span></td><td className="px-2 py-4 text-right text-xs font-medium text-g-muted sm:px-4 sm:text-left">Actual</td></tr></tfoot>
      </table>
      </div>
    </div>
  );
}

function RepeatBlockTable({ rows }: { rows: SampleRow[] }) {
  let lastRepeat: number | undefined;
  return (
    <div className="max-h-[560px] overflow-auto rounded-lg border border-g-hair">
      <table className="w-full min-w-[720px] border-collapse bg-[var(--g-well)]" data-testid="poc-option-c-table">
        <thead className="sticky top-0 z-10 bg-[var(--g-well)] shadow-[0_1px_0_#27272a]"><tr><th className={th}>#</th><th className={th}>Segment</th><th className={th}>Target</th><th className={th}>Actual</th><th className={th}>Pace</th><th className={th}>Δ</th><th className={th}>More</th></tr></thead>
        <tbody>{rows.map((row, index) => {
          const showRepeatHeader = Boolean(row.repeat && row.repeat !== lastRepeat);
          lastRepeat = row.repeat;
          return <Fragment key={row.id}>
            {showRepeatHeader && row.repeat === 1 ? <tr className="sticky top-[41px] z-[5] border-y border-g-hair bg-[var(--g-surface-popover)]"><td colSpan={7} className="px-4 py-2.5 text-sm font-semibold text-g-accent">Repeat {row.repeatCount} times <span className="ml-2 font-normal text-g-accent">Run + recovery</span></td></tr> : null}
            <tr className={`border-t border-g-hair ${rowTone[row.kind]}`}><td className={`${td} text-g-muted`}>{index + 1}</td><td className={`${td} font-semibold text-g-text`}>{row.step}</td><td className={td}>{row.target}</td><td className={td}>{row.actual}</td><td className={`${td} text-actual`}>{row.actualPace}</td><td className={`${td} font-semibold text-g-accent`}>{row.delta}</td><td className={`${td} text-g-muted`}>HR {row.hr}</td></tr>
          </Fragment>;
        })}</tbody>
      </table>
    </div>
  );
}

function ResponsiveTable({ rows, compact = false }: { rows: SampleRow[]; compact?: boolean }) {
  if (compact) return (
    <div className="overflow-hidden rounded-lg border border-g-hair bg-[var(--g-well)]">
      <table className="w-full table-fixed border-collapse" data-testid="poc-option-d-mobile-table">
        <thead className="bg-[var(--g-well)]"><tr><th className="w-[32%] px-3 py-3 text-left text-xs font-semibold text-g-muted">Segment</th><th className="w-[21%] px-2 py-3 text-left text-xs font-semibold text-g-muted">Target</th><th className="w-[28%] px-2 py-3 text-left text-xs font-semibold text-g-muted">Actual</th><th className="w-[19%] px-2 py-3 text-right text-xs font-semibold text-g-muted">Δ</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className={`border-t border-g-hair ${rowTone[row.kind]}`}>
          <td className="px-3 py-3 align-top text-sm font-semibold leading-5 text-g-text">{row.step}<span className="block text-xs font-normal text-g-muted">HR {row.hr}</span></td>
          <td className="px-2 py-3 align-top text-sm leading-5 text-g-text">{row.target}<span className="block text-xs text-g-muted">{row.plannedPace}</span></td>
          <td className="px-2 py-3 align-top text-sm leading-5 text-g-text">{row.actual.split(' · ')[0]}<span className="block text-xs text-actual">{row.actualPace}</span><span className="block text-xs text-g-muted">{row.actual.split(' · ')[1]}</span></td>
          <td className="px-2 py-3 text-right align-top text-xs font-semibold text-g-accent">{row.delta}</td>
        </tr>)}</tbody>
      </table>
    </div>
  );
  return <GroupedTable rows={rows} />;
}

export function WorkoutComparisonTablePoc() {
  const [sampleId, setSampleId] = useState(samples[0].id);
  const sample = samples.find((item) => item.id === sampleId) ?? samples[0];

  return (
    <main className="min-h-screen bg-[var(--g-well)] px-4 py-10 text-g-text sm:px-8 lg:px-12" data-testid="workout-comparison-table-poc">
      <div className="mx-auto max-w-[1440px]">
        <header className="border-b border-g-hair pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-g-accent">Local visual POC · table only</p>
          <h1 className="mt-3 max-w-4xl text-3xl font-semibold tracking-tight sm:text-5xl">A comparison table you can read at a glance.</h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-g-muted sm:text-lg">Four alternatives preserve row alignment while making planned versus actual results, repeat structure, and unplanned distance easier to scan.</p>
          <div className="mt-7 flex flex-wrap gap-2" aria-label="Sample workout">
            {samples.map((item) => <button key={item.id} type="button" onClick={() => setSampleId(item.id)} className={`rounded-full border px-4 py-2 text-sm font-medium transition ${item.id === sample.id ? 'border-[var(--g-accent)] bg-[var(--g-accent)] text-g-on-accent' : 'border-white/[0.16] bg-transparent text-g-text-2 hover:border-white/20'}`}>{item.name}</button>)}
          </div>
          <p className="mt-4 text-sm text-g-muted">Previewing: <span className="font-medium text-g-text-2">{sample.summary}</span></p>
        </header>

        <div className="space-y-14 pt-10">
          <OptionFrame title="Option A" description="Grouped planned / actual comparison" pros="Five generous columns create the fastest side-by-side scan and reduce horizontal travel." cons="Still needs horizontal scrolling at phone widths." useCase="Desktop-first analysis and coach review."><GroupedTable rows={sample.rows} /></OptionFrame>
          <OptionFrame title="Option B · User preferred direction" description="Two-line rows with expandable laps" pros="The chevron preserves detailed lap inspection without cluttering the Step column or shrinking the primary comparison." cons="Rows are taller, so long repeat workouts require more vertical scrolling." useCase="Preferred production direction across desktop and mobile."><TwoLineTable rows={sample.rows} summary={optionBSummaries[sample.id]} /></OptionFrame>
          <OptionFrame title="Option C" description="Repeat blocks with sticky headers" pros="Repeat structure remains visible while scrolling through long interval or fartlek sessions." cons="Seven columns still require a wider viewport and the grouping adds visual hierarchy." useCase="Long, repeat-heavy workouts on desktop."><RepeatBlockTable rows={sample.rows} /></OptionFrame>
          <OptionFrame title="Option D" description="Desktop full table + mobile condensed table" pros="Uses the available width on desktop and preserves readable 14px table rows at 390px without horizontal scrolling." cons="Secondary metrics move to a second line on mobile, so the desktop and mobile scans differ slightly." useCase="Production: one responsive table pattern across athlete and coach devices.">
            <div className="space-y-6">
              <div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-g-muted">Desktop preview</p><ResponsiveTable rows={sample.rows} /></div>
              <div className="mx-auto max-w-[390px]"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-g-muted">390px mobile preview</p><ResponsiveTable rows={sample.rows} compact /></div>
            </div>
          </OptionFrame>
        </div>

        <section className="mt-16 border-y border-g-hair bg-white/[0.03] py-10">
          <div className="px-4 sm:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-g-accent">Recommendation</p>
            <h2 className="mt-2 text-2xl font-semibold">Develop Option B as the production direction.</h2>
            <p className="mt-3 max-w-4xl text-base leading-7 text-g-text-2">The two-line rows keep planned versus actual values easy to compare, while a subtle chevron reveals the exact laps for one step directly beneath it. Repeated steps stay in chronological order without adding cards or extra labels to the Step column.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
