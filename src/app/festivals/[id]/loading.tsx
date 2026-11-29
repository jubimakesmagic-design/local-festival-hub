export default function FestivalDetailLoading() {
  return (
    <div className="min-h-screen bg-background pb-16">
      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-10 md:px-8">
          <div className="h-10 w-28 animate-pulse rounded-lg bg-secondary" />
          <div className="flex gap-2">
            <div className="h-6 w-20 animate-pulse rounded bg-secondary" />
            <div className="h-6 w-16 animate-pulse rounded bg-secondary" />
          </div>
          <div className="h-10 w-3/4 max-w-2xl animate-pulse rounded bg-secondary" />
          <div className="h-5 w-full max-w-xl animate-pulse rounded bg-secondary" />
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-8 md:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            <div className="h-56 animate-pulse rounded-lg border border-border bg-card" />
            <div className="h-48 animate-pulse rounded-lg border border-border bg-card" />
            <div className="h-72 animate-pulse rounded-lg border border-border bg-card" />
          </div>
          <div className="h-80 animate-pulse rounded-lg border border-border bg-card" />
        </div>
      </section>
    </div>
  );
}
