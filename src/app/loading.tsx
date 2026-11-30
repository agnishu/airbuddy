// Shown straight away while a page loads, so taps feel instant.
export default function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center py-20" role="status" aria-label="Loading">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-sky-700" />
    </div>
  );
}
