type CalendarMetricRowProps = {
  distance: string;
  time: string;
  pace: string | null;
  hr: string | null;
};

export function CalendarMetricRow({ distance, time, pace, hr }: CalendarMetricRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
      <span className="whitespace-nowrap">{distance}</span>
      <span className="whitespace-nowrap">{time}</span>
      {pace ? <span className="whitespace-nowrap">{pace}</span> : null}
      {hr ? <span className="whitespace-nowrap">{hr}</span> : null}
    </div>
  );
}
