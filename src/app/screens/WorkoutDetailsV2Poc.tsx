import { ChevronDown } from 'lucide-react';

type MainSetSplit = {
  actualPace: string;
  delta: string;
};

const mainSetSplits: MainSetSplit[] = [
  { actualPace: '03:21/km', delta: '+0:01' },
  { actualPace: '03:19/km', delta: '-0:01' },
  { actualPace: '03:18/km', delta: '-0:02' },
  { actualPace: '03:20/km', delta: '0:00' },
  { actualPace: '03:17/km', delta: '-0:03' },
  { actualPace: '03:19/km', delta: '-0:01' },
  { actualPace: '03:18/km', delta: '-0:02' },
  { actualPace: '03:21/km', delta: '+0:01' },
  { actualPace: '03:18/km', delta: '-0:02' },
  { actualPace: '03:17/km', delta: '-0:03' },
];

const supportingParts = [
  { name: 'Warmup', planned: '20:00 easy', actual: '3.12 km · 20:18', pace: '06:30/km' },
  { name: 'Cooldown', planned: '15:00 easy', actual: '2.21 km · 15:07', pace: '06:50/km' },
  { name: 'Extra running', planned: 'Not planned', actual: '0.46 km · 3:02', pace: '06:36/km' },
];

const summaryMetrics = [
  { label: 'Distance', value: '12.78 km' },
  { label: 'Duration', value: '1:05:12' },
  { label: 'Run Avg Pace', value: '03:29/km' },
  { label: 'Completed', value: '10 / 10' },
];

export function WorkoutDetailsV2Poc() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-[#080a0d] text-zinc-100" data-testid="workout-details-v2-poc">
      <div className="mx-auto w-full max-w-[1520px] px-4 pb-20 pt-8 sm:px-7 sm:pt-10 lg:px-12 xl:px-16">
        <header className="border-b border-white/10 pb-8 sm:pb-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300">Coach analysis · Design POC</p>
          <div className="mt-4 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div>
              <h1 className="text-3xl font-semibold tracking-[-0.035em] text-white sm:text-5xl">Intervals 800 × 10</h1>
              <p className="mt-3 text-sm text-zinc-500 sm:text-base">Noa Levi · Tuesday, 8 October 2026</p>
            </div>
            <p className="max-w-md text-sm leading-6 text-zinc-500 lg:text-right">Planned workout compared with the athlete’s recorded run.</p>
          </div>

          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-white/10 pt-6 sm:grid-cols-4 lg:gap-x-12">
            {summaryMetrics.map((metric) => (
              <div key={metric.label}>
                <dt className="text-xs font-medium text-zinc-500">{metric.label}</dt>
                <dd className="mt-1.5 text-lg font-semibold tabular-nums text-zinc-100 sm:text-xl">{metric.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        <section className="pb-14 pt-10 sm:pb-20 sm:pt-14" aria-labelledby="main-set-heading">
          <div className="flex flex-col justify-between gap-7 border-b border-white/15 pb-7 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Main set</p>
              <h2 id="main-set-heading" className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">
                800 m × 10 <span className="font-normal text-zinc-600">·</span> Interval
              </h2>
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <span className="font-medium text-cyan-300">VDOT pace</span>
                <span className="text-zinc-500">Recovery <strong className="ml-1 font-semibold tabular-nums text-zinc-200">1:00</strong></span>
              </div>
            </div>

            <dl className="grid grid-cols-3 gap-x-7 sm:gap-x-12">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-600">Planned</dt>
                <dd className="mt-2 text-base font-semibold tabular-nums text-zinc-200 sm:text-lg">03:20/km</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-600">Actual</dt>
                <dd className="mt-2 text-base font-semibold tabular-nums text-white sm:text-lg">03:19/km</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-600">Δ</dt>
                <dd className="mt-2 text-base font-semibold tabular-nums text-cyan-300 sm:text-lg">-0:01</dd>
              </div>
            </dl>
          </div>

          <div className="w-full overflow-x-auto" data-testid="main-set-table-scroll">
            <table className="w-full min-w-[680px] border-collapse" data-testid="main-set-table">
              <thead>
                <tr className="border-b border-white/10 text-left text-[11px] font-semibold uppercase tracking-[0.13em] text-zinc-600">
                  <th className="w-[25%] px-1 py-4">Split</th>
                  <th className="w-[21%] px-4 py-4">Planned pace</th>
                  <th className="w-[17%] px-4 py-4">Rest</th>
                  <th className="w-[22%] px-4 py-4">Actual pace</th>
                  <th className="w-[15%] px-1 py-4 text-right">Δ</th>
                </tr>
              </thead>
              <tbody>
                {mainSetSplits.map((split, index) => (
                  <tr key={`${split.actualPace}-${index}`} className="border-b border-white/[0.07] transition-colors hover:bg-white/[0.025]">
                    <td className="px-1 py-4 text-base font-semibold tabular-nums text-zinc-100 sm:py-[18px]">800 m</td>
                    <td className="px-4 py-4 text-sm tabular-nums text-zinc-400 sm:py-[18px] sm:text-base">03:20/km</td>
                    <td className="px-4 py-4 text-sm tabular-nums text-zinc-500 sm:py-[18px] sm:text-base">1:00</td>
                    <td className="px-4 py-4 text-base font-semibold tabular-nums text-white sm:py-[18px]">{split.actualPace}</td>
                    <td className="px-1 py-4 text-right text-sm font-semibold tabular-nums text-cyan-300 sm:py-[18px] sm:text-base">{split.delta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="border-t border-white/10 pt-7" aria-labelledby="supporting-parts-heading">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-3 text-left marker:hidden">
              <div>
                <h2 id="supporting-parts-heading" className="text-base font-semibold text-zinc-300">Other workout parts</h2>
                <p className="mt-1 text-sm text-zinc-600">Warmup · Cooldown · Extra running</p>
              </div>
              <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-zinc-600 transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <div className="mt-4 border-t border-white/[0.07]">
              {supportingParts.map((part) => (
                <div key={part.name} className="grid grid-cols-2 gap-x-5 gap-y-2 border-b border-white/[0.07] py-5 sm:grid-cols-[1.2fr_1fr_1.3fr_1fr] sm:items-center">
                  <p className="font-medium text-zinc-300">{part.name}</p>
                  <p className="text-sm text-zinc-600">{part.planned}</p>
                  <p className="text-right text-sm tabular-nums text-zinc-400 sm:text-left">{part.actual}</p>
                  <p className="text-right text-sm tabular-nums text-zinc-500">{part.pace}</p>
                </div>
              ))}
            </div>
          </details>
        </section>
      </div>
    </main>
  );
}
