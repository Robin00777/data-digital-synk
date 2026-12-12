"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { StatCards } from "./StatCards";
import { Insights } from "./Insights";
import { LeadsTable, type SortKey } from "./LeadsTable";
import { LeadDrawer } from "./LeadDrawer";
import { fmtNum } from "@/lib/format";
import { LEAD_STATUSES, MAIL_STATUSES, type Lead, type MailStatus, type Stats } from "@/lib/types";

type Filters = {
  q: string;
  type: string;
  state: string;
  district: string;
  mail: string;
  status: string;
  hasPhone: boolean;
  hasEmail: boolean;
  sort: SortKey;
  dir: 1 | -1;
  page: number;
};

const DEFAULTS: Filters = {
  q: "",
  type: "all",
  state: "",
  district: "",
  mail: "",
  status: "",
  hasPhone: false,
  hasEmail: false,
  sort: "sentAt",
  dir: -1,
  page: 1,
};
const PAGE_SIZE = 50;

function toParams(f: Filters) {
  const p = new URLSearchParams();
  (Object.keys(f) as (keyof Filters)[]).forEach((k) => {
    const v = f[k];
    if (v === DEFAULTS[k]) return;
    p.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  });
  return p;
}

function fromParams(sp: URLSearchParams): Filters {
  return {
    q: sp.get("q") ?? "",
    type: sp.get("type") ?? DEFAULTS.type,
    state: sp.get("state") ?? "",
    district: sp.get("district") ?? "",
    mail: sp.get("mail") ?? "",
    status: sp.get("status") ?? "",
    hasPhone: sp.get("hasPhone") === "1",
    hasEmail: sp.get("hasEmail") === "1",
    sort: (sp.get("sort") as SortKey) ?? DEFAULTS.sort,
    dir: sp.get("dir") === "1" ? 1 : -1,
    page: Math.max(1, Number(sp.get("page")) || 1),
  };
}

type LoadResult = {
  key: string;
  rows: Lead[];
  total: number;
  stats: (Stats & { states: string[]; districts: string[] }) | null;
  error: string;
};

function statParams(f: Filters) {
  const p = new URLSearchParams();
  if (f.type !== DEFAULTS.type) p.set("type", f.type);
  if (f.state) p.set("state", f.state);
  if (f.district) p.set("district", f.district);
  return p;
}

async function fetchAll(f: Filters, key: string): Promise<LoadResult | "unauthorized"> {
  const p = new URLSearchParams(key);
  p.set("pageSize", String(PAGE_SIZE));
  try {
    const [lr, sr] = await Promise.all([fetch(`/api/leads?${p}`), fetch(`/api/stats?${statParams(f)}`)]);
    if (lr.status === 401 || sr.status === 401) return "unauthorized";
    const [ld, sd] = await Promise.all([lr.json(), sr.json()]);
    if (ld.error || sd.error) throw new Error(ld.error || sd.error);
    return { key, rows: ld.rows, total: ld.total, stats: sd, error: "" };
  } catch (e) {
    return { key, rows: [], total: 0, stats: null, error: (e as Error).message };
  }
}

export function Dashboard({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [f, setF] = useState<Filters>(() => fromParams(new URLSearchParams(initialQuery)));
  const [qInput, setQInput] = useState(f.q);
  const [data, setData] = useState<LoadResult | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const params = useMemo(() => toParams(f), [f]);
  const key = params.toString();
  const latestKey = useRef(key);
  const fRef = useRef(f);
  useEffect(() => {
    latestKey.current = key;
    fRef.current = f;
  });

  const apply = useCallback(
    (r: LoadResult | "unauthorized") => {
      if (r === "unauthorized") return router.push("/login");
      if (r.key !== latestKey.current) return; // a newer request superseded this one
      setData((prev) => (r.error && prev ? { ...prev, key: r.key, error: r.error } : r));
    },
    [router],
  );

  // Load whenever filters change; keep the URL in sync so views can be bookmarked.
  useEffect(() => {
    window.history.replaceState(null, "", key ? `/?${key}` : "/");
    let alive = true;
    fetchAll(f, key).then((r) => alive && apply(r));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures every filter in `f`
  }, [key, apply]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    apply(await fetchAll(fRef.current, latestKey.current));
    setRefreshing(false);
  }, [apply]);

  // Auto-refresh every 60s while nobody is typing.
  useEffect(() => {
    const t = setInterval(() => {
      const el = document.activeElement;
      if (!el || !["TEXTAREA", "INPUT", "SELECT"].includes(el.tagName)) refresh();
    }, 60000);
    return () => clearInterval(t);
  }, [refresh]);

  const loading = refreshing || data?.key !== key;
  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const stats = data?.stats ?? null;
  const error = data?.error ?? "";

  // Debounced search box.
  useEffect(() => {
    const t = setTimeout(() => setF((p) => (p.q === qInput ? p : { ...p, q: qInput, page: 1 })), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const set = (patch: Partial<Filters>) => setF((p) => ({ ...p, page: 1, ...patch }));

  async function updateLead(id: string, patch: { leadStatus?: string; remark?: string }) {
    const res = await fetch(`/api/leads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error("save failed");
    const updated: Lead = await res.json();
    let stats: LoadResult["stats"] | undefined;
    if (patch.leadStatus !== undefined) {
      const s = await (await fetch(`/api/stats?${statParams(f)}`)).json();
      if (!s.error) stats = s;
    }
    setData((d) =>
      d && {
        ...d,
        stats: stats ?? d.stats,
        rows: d.rows.map((r) => (r.id === id ? { ...r, leadStatus: updated.leadStatus, remark: updated.remark } : r)),
      },
    );
  }

  const closeDrawer = useCallback(() => setOpenId(null), []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const sel = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-6 py-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 font-bold text-white">D</div>
          <div>
            <h1 className="text-base font-semibold leading-tight">DigitalSynk · Leads</h1>
            <p className="text-xs text-slate-500">Schools & business outreach</p>
          </div>
          <div className="flex-1" />
          <a href={`/api/export?${params}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:border-brand-500 hover:text-brand-600">
            Export CSV
          </a>
          <button onClick={refresh} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700">
            Refresh
          </button>
          <button onClick={logout} className="text-sm text-slate-500 hover:text-slate-800">
            Logout
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-4 px-6 py-5">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            Data load nahi hua: {error}
          </div>
        )}

        <StatCards stats={stats} activeMail={f.mail} onPick={(mail: MailStatus | "") => set({ mail })} />
        <Insights
          stats={stats}
          state={f.state}
          district={f.district}
          onPick={(level, name) => set(level === "state" ? { state: name, district: "" } : { district: name })}
          onBack={() => set(f.district ? { district: "" } : { state: "", district: "" })}
        />

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Search naam, email, mobile, remark…"
            className={`${sel} min-w-[260px] flex-1`}
          />
          <select value={f.type} onChange={(e) => set({ type: e.target.value })} className={sel}>
            <option value="edu">Schools + Coaching</option>
            <option value="School">Schools only</option>
            <option value="Coaching/College">Coaching / College</option>
            <option value="Other">Other businesses</option>
            <option value="all">All (schools + businesses)</option>
          </select>
          <select value={f.state} onChange={(e) => set({ state: e.target.value, district: "" })} className={sel}>
            <option value="">All states</option>
            {stats?.states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            value={f.district}
            onChange={(e) => set({ district: e.target.value })}
            disabled={!f.state}
            className={`${sel} disabled:opacity-50`}
          >
            <option value="">{f.state ? "All districts" : "District (pick state)"}</option>
            {stats?.districts.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
          <select value={f.mail} onChange={(e) => set({ mail: e.target.value })} className={sel}>
            <option value="">Any mail status</option>
            {MAIL_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select value={f.status} onChange={(e) => set({ status: e.target.value })} className={sel}>
            <option value="">Any lead status</option>
            <option value="none">No status yet</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={f.hasPhone} onChange={(e) => set({ hasPhone: e.target.checked })} />
            has mobile
          </label>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={f.hasEmail} onChange={(e) => set({ hasEmail: e.target.checked })} />
            has email
          </label>
          <span className="tabular ml-auto text-sm text-slate-500">{fmtNum(total)} leads</span>
        </div>

        <LeadsTable
          rows={rows}
          loading={loading}
          sort={f.sort}
          dir={f.dir}
          onSort={(k) => setF((p) => ({ ...p, sort: k, dir: p.sort === k ? ((-p.dir) as 1 | -1) : k === "name" || k === "city" ? 1 : -1, page: 1 }))}
          onOpen={(l) => setOpenId(l.id)}
          onUpdate={updateLead}
        />

        <div className="flex items-center justify-end gap-3 text-sm">
          <button
            disabled={f.page <= 1}
            onClick={() => setF((p) => ({ ...p, page: p.page - 1 }))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40"
          >
            ‹ Prev
          </button>
          <span className="tabular text-slate-500">
            Page {f.page} / {pages}
          </span>
          <button
            disabled={f.page >= pages}
            onClick={() => setF((p) => ({ ...p, page: p.page + 1 }))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:opacity-40"
          >
            Next ›
          </button>
        </div>
      </main>

      <LeadDrawer id={openId} onClose={closeDrawer} onChanged={refresh} />
    </div>
  );
}
