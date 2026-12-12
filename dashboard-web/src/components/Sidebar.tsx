"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Email Outreach", hint: "Schools & businesses" },
  { href: "/meta", label: "Meta Leads", hint: "Facebook / Instagram ads" },
];

export function Sidebar() {
  const path = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <aside className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 md:sticky md:top-0 md:h-screen md:w-56 md:flex-col md:items-stretch md:border-b-0 md:border-r md:px-3 md:py-4">
      <div className="hidden items-center gap-2 px-2 pb-4 md:flex">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 font-bold text-white">D</div>
        <span className="font-semibold">DigitalSynk</span>
      </div>
      <nav className="flex flex-1 gap-1 md:flex-col">
        {ITEMS.map((i) => {
          const active = path === i.href;
          return (
            <Link
              key={i.href}
              href={i.href}
              aria-current={active ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm ${
                active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {i.label}
              <span className="hidden text-xs font-normal text-slate-400 md:block">{i.hint}</span>
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="rounded-lg px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50 hover:text-slate-800">
        Logout
      </button>
    </aside>
  );
}
