import { Suspense } from "react";
import { Dashboard } from "@/components/Dashboard";

async function DashboardFromUrl({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
  return <Dashboard initialQuery={q.toString()} />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<div className="p-10 text-sm text-slate-400">Loading dashboard…</div>}>
      <DashboardFromUrl searchParams={searchParams} />
    </Suspense>
  );
}
