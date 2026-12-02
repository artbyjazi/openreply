"use client";

/**
 * Desktop sidebar. On phones navigation lives in the bottom tab bar
 * (MobileNav) instead, so this only renders from the lg breakpoint up.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isActivePath } from "@/components/nav-items";
import { LogoMark, PlusIcon } from "@/components/ui/icons";

interface SidebarProps {
  workspaceName: string;
  instagramUsername: string | null;
  instagramAccountCount: number;
}

export default function Sidebar({
  workspaceName,
  instagramUsername,
  instagramAccountCount,
}: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
      <Link href="/dashboard" className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        <LogoMark className="h-8 w-8" />
        <span className="text-[15px] font-bold tracking-tight">OpenReply</span>
      </Link>

      <div className="px-3 pb-3">
        <Link href="/campaigns/new" className="btn btn-primary w-full">
          <PlusIcon className="h-4 w-4" strokeWidth={2.4} />
          New campaign
        </Link>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const active = isActivePath(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                active
                  ? "bg-accent-soft font-semibold text-accent"
                  : "text-muted hover:bg-surface-hover hover:text-foreground"
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="m-3 rounded-2xl bg-surface-sunken p-3">
        <p className="truncate text-sm font-semibold">{workspaceName}</p>
        {instagramAccountCount > 0 ? (
          <p className="truncate text-xs text-muted">
            {instagramAccountCount > 1
              ? `${instagramAccountCount} Instagram accounts`
              : `@${instagramUsername}`}
          </p>
        ) : (
          <a href="/api/instagram/connect" className="text-xs font-semibold text-accent">
            Connect Instagram →
          </a>
        )}
      </div>
    </aside>
  );
}
