"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Globe,
  CalendarDays,
  FileText,
  Settings,
  Sparkles,
} from "lucide-react";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/sites", label: "Sites & CMS", icon: Globe },
  { href: "/calendar", label: "Content Calendar", icon: CalendarDays },
  { href: "/articles", label: "Articles", icon: FileText },
  { href: "/settings", label: "Settings (BYOK)", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 shrink-0 border-r border-zinc-800/80 bg-[#0c0c0f] flex flex-col justify-between min-h-screen sticky top-0">
      <div>
        <div className="px-5 py-5 border-b border-zinc-800/80">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight text-zinc-100 flex items-center gap-2">
                OpenAutoSEO
              </div>
              <div className="text-[11px] text-emerald-400 font-medium">
                100% Free • Open Source
              </div>
            </div>
          </Link>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-emerald-500/12 text-emerald-300 border border-emerald-500/20"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60 border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-zinc-800/80">
        <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 p-3.5">
          <div className="text-xs font-semibold text-zinc-200 mb-1">
            Zero-Cost Stack
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            Self-hosted SQLite + Free Gemini / OpenRouter BYOK + Sanity Free
            Tier CMS.
          </p>
        </div>
      </div>
    </aside>
  );
}

