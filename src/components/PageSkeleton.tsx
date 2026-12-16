import { Header } from "@/components/Header";

/** A grey block standing in for content that is still loading. */
function Bar({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200 ${className}`} />;
}

function CardOutline({ lines = 2 }: { lines?: number }) {
  return (
    <div className="card space-y-3">
      <Bar className="h-5 w-2/5" />
      {Array.from({ length: lines }, (_, i) => (
        <Bar key={i} className={`h-4 ${i % 2 ? "w-3/5" : "w-4/5"}`} />
      ))}
    </div>
  );
}

/**
 * An outline of the page that shows the moment a link is tapped, with the real header, so moving
 * around the app feels instant while the server gets the data.
 */
export function PageSkeleton({ title, back, kind = "cards" }: { title: string; back?: string; kind?: "cards" | "trip" | "chat" | "form" }) {
  return (
    <>
      <Header title={title} back={back} />
      <div role="status" aria-label="Loading" className="flex flex-1 flex-col">
        {kind === "chat" ? (
          <div className="flex-1 space-y-3 px-4 py-4">
            <Bar className="h-9 w-3/5" />
            <Bar className="ml-auto h-9 w-1/2 bg-sky-100" />
            <Bar className="h-9 w-2/5" />
            <Bar className="ml-auto h-9 w-3/5 bg-sky-100" />
          </div>
        ) : (
          <main className="flex-1 space-y-4 px-4 py-6">
            {kind === "trip" && (
              <div className="card space-y-3">
                <Bar className="h-10 w-1/3" />
                <Bar className="h-4 w-4/5" />
                <Bar className="h-4 w-3/5" />
              </div>
            )}
            {kind === "form" ? (
              <div className="space-y-5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2">
                    <Bar className="h-4 w-1/3" />
                    <Bar className="h-12 w-full" />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <CardOutline lines={kind === "trip" ? 3 : 2} />
                <CardOutline />
              </>
            )}
          </main>
        )}
      </div>
    </>
  );
}
