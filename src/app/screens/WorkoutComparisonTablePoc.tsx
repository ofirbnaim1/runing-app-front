import { Fragment, useState } from 'react';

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
};

type SampleWorkout = {
  id: string;
  name: string;
  summary: string;
  rows: SampleRow[];
};

const intervalRows: SampleRow[] = [
  { id: 'warmup', step: 'Warmup', kind: 'warmup', target: '25:00', plannedPace: 'Easy', actual: '3.89 km · 25:00', actualPace: '6:26/km', delta: 'On plan', hr: '142', details: '4 recorded laps' },
  ...Array.from({ length: 5 }, (_, index) => {
    const rep = index + 1;
    return [
      { id: `run-${rep}`, step: `Rep ${rep} · Run`, kind: 'run' as const, repeat: rep, repeatCount: 5, target: '1.50 km', plannedPace: '5:30/km', actual: `1.50 km · 8:${String(10 + index).padStart(2, '0')}`, actualPace: `${index % 2 ? '5:29' : '5:27'}/km`, delta: index % 2 ? '-0:01/km' : '-0:03/km', hr: String(152 + index), details: '2 recorded laps' },
      { id: `recovery-${rep}`, step: `Rep ${rep} · Recovery`, kind: 'recovery' as const, repeat: rep, repeatCount: 5, target: '1:30', plannedPace: 'Easy', actual: `0.${13 + index} km · 1:30`, actualPace: `${6 + index}:5${index}/km`, delta: 'On plan', hr: String(139 + index), details: 'Recovery interval' },
    ];
  }).flat(),
  { id: 'cooldown', step: 'Cooldown', kind: 'cooldown', target: '15:00', plannedPace: 'Easy', actual: '2.21 km · 15:00', actualPace: '6:47/km', delta: 'On plan', hr: '145', details: '3 recorded laps' },
  { id: 'extra', step: 'Extra KM', kind: 'extra', target: 'Not planned', plannedPace: '—', actual: '0.42 km · 2:51', actualPace: '6:47/km', delta: '+0.42 km', hr: '149', details: 'Recorded after cooldown' },
];

const fartlekRows: SampleRow[] = Array.from({ length: 6 }, (_, index) => {
  const rep = index + 1;
  return [
    { id: `f-fast-a-${rep}`, step: `Rep ${rep} · Fast`, kind: 'run' as const, repeat: rep, repeatCount: 6, target: '2:00', plannedPace: 'Fast', actual: `0.${48 + index} km · 2:00`, actualPace: `4:${8 + index}/km`, delta: 'On target', hr: String(158 + index), details: 'Fast interval' },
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

const rowTone: Record<SampleRow['kind'], string> = {
  warmup: 'border-l-2 border-l-amber-400',
  run: 'border-l-2 border-l-cyan-400',
  recovery: 'border-l-2 border-l-violet-400',
  cooldown: 'border-l-2 border-l-emerald-400',
  extra: 'border-l-2 border-l-orange-400 bg-orange-500/[0.04]',
};

const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.12em] text-zinc-400';
const td = 'px-4 py-3.5 align-top text-sm text-zinc-200';

function OptionFrame({ title, description, pros, cons, useCase, children }: { title: string; description: string; pros: string; cons: string; useCase: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-zinc-800 pt-10" data-poc-option={title.slice(0, 8)}>
      <div className="mb-5 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-400">{title}</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">{description}</h2>
        </div>
        <p className="max-w-xl text-sm leading-6 text-zinc-400"><span className="font-semibold text-zinc-200">Best use:</span> {useCase}</p>
      </div>
      {children}
      <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <p className="border-l-2 border-emerald-500 pl-3 text-zinc-300"><span className="font-semibold text-emerald-400">Pro:</span> {pros}</p>
        <p className="border-l-2 border-amber-500 pl-3 text-zinc-300"><span className="font-semibold text-amber-400">Con:</span> {cons}</p>
      </div>
    </section>
  );
}

function GroupedTable({ rows }: { rows: SampleRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-800">
      <table className="w-full min-w-[760px] border-collapse bg-zinc-950" data-testid="poc-option-a-table">
        <thead className="bg-zinc-900"><tr><th className={th}>Step</th><th className={th}>Target</th><th className={th}>Actual</th><th className={th}>Difference</th><th className={th}>HR / Notes</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className={`border-t border-zinc-800 ${rowTone[row.kind]}`}>
          <td className={`${td} font-semibold text-white`}>{row.step}</td>
          <td className={td}><strong className="block text-white">{row.target}</strong><span className="mt-1 block text-zinc-400">{row.plannedPace}</span></td>
          <td className={td}><strong className="block text-white">{row.actual}</strong><span className="mt-1 block text-emerald-400">{row.actualPace}</span></td>
          <td className={`${td} font-semibold tabular-nums text-cyan-300`}>{row.delta}</td>
          <td className={td}><span className="block">HR {row.hr}</span><span className="mt-1 block text-zinc-500">{row.details}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

function TwoLineTable({ rows }: { rows: SampleRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-800">
      <table className="w-full min-w-[680px] border-collapse bg-zinc-950" data-testid="poc-option-b-table">
        <thead className="bg-zinc-900"><tr><th className={th}>Step</th><th className={th}>Target</th><th className={th}>Actual</th><th className={th}>Δ</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className={`border-t border-zinc-800 ${rowTone[row.kind]}`}>
          <td className={`${td} w-[25%] font-semibold text-white`}>{row.step}<span className="mt-1 block text-xs font-normal text-zinc-500">{row.details}</span></td>
          <td className={`${td} w-[25%]`}><span className="font-semibold text-white">{row.target}</span><span className="mt-1 block text-xs text-zinc-400">Planned pace · {row.plannedPace}</span></td>
          <td className={`${td} w-[34%]`}><span className="font-semibold text-white">{row.actual}</span><span className="mt-1 block text-xs text-emerald-400">Actual pace · {row.actualPace} · HR {row.hr}</span></td>
          <td className={`${td} w-[16%] font-semibold tabular-nums text-cyan-300`}>{row.delta}</td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

function RepeatBlockTable({ rows }: { rows: SampleRow[] }) {
  let lastRepeat: number | undefined;
  return (
    <div className="max-h-[560px] overflow-auto rounded-lg border border-zinc-800">
      <table className="w-full min-w-[720px] border-collapse bg-zinc-950" data-testid="poc-option-c-table">
        <thead className="sticky top-0 z-10 bg-zinc-900 shadow-[0_1px_0_#27272a]"><tr><th className={th}>#</th><th className={th}>Segment</th><th className={th}>Target</th><th className={th}>Actual</th><th className={th}>Pace</th><th className={th}>Δ</th><th className={th}>More</th></tr></thead>
        <tbody>{rows.map((row, index) => {
          const showRepeatHeader = Boolean(row.repeat && row.repeat !== lastRepeat);
          lastRepeat = row.repeat;
          return <Fragment key={row.id}>
            {showRepeatHeader && row.repeat === 1 ? <tr className="sticky top-[41px] z-[5] border-y border-cyan-900/70 bg-cyan-950/95"><td colSpan={7} className="px-4 py-2.5 text-sm font-semibold text-cyan-200">Repeat {row.repeatCount} times <span className="ml-2 font-normal text-cyan-400">Run + recovery</span></td></tr> : null}
            <tr className={`border-t border-zinc-800 ${rowTone[row.kind]}`}><td className={`${td} text-zinc-500`}>{index + 1}</td><td className={`${td} font-semibold text-white`}>{row.step}</td><td className={td}>{row.target}</td><td className={td}>{row.actual}</td><td className={`${td} text-emerald-400`}>{row.actualPace}</td><td className={`${td} font-semibold text-cyan-300`}>{row.delta}</td><td className={`${td} text-zinc-400`}>HR {row.hr}</td></tr>
          </Fragment>;
        })}</tbody>
      </table>
    </div>
  );
}

function ResponsiveTable({ rows, compact = false }: { rows: SampleRow[]; compact?: boolean }) {
  if (compact) return (
    <div className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
      <table className="w-full table-fixed border-collapse" data-testid="poc-option-d-mobile-table">
        <thead className="bg-zinc-900"><tr><th className="w-[32%] px-3 py-3 text-left text-xs font-semibold text-zinc-400">Segment</th><th className="w-[21%] px-2 py-3 text-left text-xs font-semibold text-zinc-400">Target</th><th className="w-[28%] px-2 py-3 text-left text-xs font-semibold text-zinc-400">Actual</th><th className="w-[19%] px-2 py-3 text-right text-xs font-semibold text-zinc-400">Δ</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className={`border-t border-zinc-800 ${rowTone[row.kind]}`}>
          <td className="px-3 py-3 align-top text-sm font-semibold leading-5 text-white">{row.step}<span className="block text-xs font-normal text-zinc-500">HR {row.hr}</span></td>
          <td className="px-2 py-3 align-top text-sm leading-5 text-zinc-200">{row.target}<span className="block text-xs text-zinc-500">{row.plannedPace}</span></td>
          <td className="px-2 py-3 align-top text-sm leading-5 text-zinc-200">{row.actual.split(' · ')[0]}<span className="block text-xs text-emerald-400">{row.actualPace}</span><span className="block text-xs text-zinc-500">{row.actual.split(' · ')[1]}</span></td>
          <td className="px-2 py-3 text-right align-top text-xs font-semibold text-cyan-300">{row.delta}</td>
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
    <main className="min-h-screen bg-zinc-950 px-4 py-10 text-white sm:px-8 lg:px-12" data-testid="workout-comparison-table-poc">
      <div className="mx-auto max-w-[1440px]">
        <header className="border-b border-zinc-800 pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">Local visual POC · table only</p>
          <h1 className="mt-3 max-w-4xl text-3xl font-semibold tracking-tight sm:text-5xl">A comparison table you can read at a glance.</h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-zinc-400 sm:text-lg">Four alternatives preserve row alignment while making planned versus actual results, repeat structure, and unplanned distance easier to scan.</p>
          <div className="mt-7 flex flex-wrap gap-2" aria-label="Sample workout">
            {samples.map((item) => <button key={item.id} type="button" onClick={() => setSampleId(item.id)} className={`rounded-full border px-4 py-2 text-sm font-medium transition ${item.id === sample.id ? 'border-cyan-400 bg-cyan-400 text-zinc-950' : 'border-zinc-700 bg-transparent text-zinc-300 hover:border-zinc-500'}`}>{item.name}</button>)}
          </div>
          <p className="mt-4 text-sm text-zinc-500">Previewing: <span className="font-medium text-zinc-300">{sample.summary}</span></p>
        </header>

        <div className="space-y-14 pt-10">
          <OptionFrame title="Option A" description="Grouped planned / actual comparison" pros="Five generous columns create the fastest side-by-side scan and reduce horizontal travel." cons="Still needs horizontal scrolling at phone widths." useCase="Desktop-first analysis and coach review."><GroupedTable rows={sample.rows} /></OptionFrame>
          <OptionFrame title="Option B" description="Two-line rows" pros="Keeps four stable columns while exposing pace, duration, distance, and HR without tiny type." cons="Rows are taller, so long repeat workouts require more vertical scrolling." useCase="Mixed desktop and tablet use where every metric should remain visible."><TwoLineTable rows={sample.rows} /></OptionFrame>
          <OptionFrame title="Option C" description="Repeat blocks with sticky headers" pros="Repeat structure remains visible while scrolling through long interval or fartlek sessions." cons="Seven columns still require a wider viewport and the grouping adds visual hierarchy." useCase="Long, repeat-heavy workouts on desktop."><RepeatBlockTable rows={sample.rows} /></OptionFrame>
          <OptionFrame title="Option D" description="Desktop full table + mobile condensed table" pros="Uses the available width on desktop and preserves readable 14px table rows at 390px without horizontal scrolling." cons="Secondary metrics move to a second line on mobile, so the desktop and mobile scans differ slightly." useCase="Production: one responsive table pattern across athlete and coach devices.">
            <div className="space-y-6">
              <div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-zinc-500">Desktop preview</p><ResponsiveTable rows={sample.rows} /></div>
              <div className="mx-auto max-w-[390px]"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-zinc-500">390px mobile preview</p><ResponsiveTable rows={sample.rows} compact /></div>
            </div>
          </OptionFrame>
        </div>

        <section className="mt-16 border-y border-cyan-900/60 bg-cyan-950/20 py-10">
          <div className="px-4 sm:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-400">Recommendation</p>
            <h2 className="mt-2 text-2xl font-semibold">Adopt Option D, using Option C’s repeat header.</h2>
            <p className="mt-3 max-w-4xl text-base leading-7 text-zinc-300">The responsive column strategy solves the mobile-width problem without hiding the planned-versus-actual comparison. A spanning “Repeat N times” row adds the strongest part of Option C for interval workouts, while non-repeat and Extra KM rows remain in the same table grammar.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
