interface ChartPaginationControlsProps {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  label?: string;
}

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;

export function ChartPaginationControls({
  page,
  pageSize,
  totalCount,
  onPageChange,
  onPageSizeChange,
  label = 'items',
}: ChartPaginationControlsProps) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const start = totalCount === 0 ? 0 : (safePage * pageSize) + 1;
  const end = Math.min(totalCount, (safePage + 1) * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div className="text-xs text-zinc-500">
        Showing {start}-{end} of {totalCount} {label}
      </div>
      <div className="flex items-center gap-2">
        <label className="text-xs text-zinc-400">
          Page size
        </label>
        <select
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number.parseInt(event.target.value, 10))}
          className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-white"
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <button
          onClick={() => onPageChange(Math.max(0, safePage - 1))}
          disabled={safePage === 0}
          className="rounded-md border border-zinc-800 px-3 py-1 text-xs text-zinc-300 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Previous
        </button>
        <span className="min-w-12 text-center text-xs text-zinc-400">
          {safePage + 1}/{totalPages}
        </span>
        <button
          onClick={() => onPageChange(Math.min(totalPages - 1, safePage + 1))}
          disabled={safePage >= totalPages - 1}
          className="rounded-md border border-zinc-800 px-3 py-1 text-xs text-zinc-300 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}
