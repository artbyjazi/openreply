"use client";

/**
 * Phone navigation: a bottom tab bar within thumb reach, with a raised
 * "new campaign" button in the middle and everything else under More.
 */

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  MOBILE_PRIMARY,
  NAV_ITEMS,
  isActivePath,
  type NavItem,
} from "@/components/nav-items";
import Sheet from "@/components/ui/sheet";
import { ChevronRightIcon, MoreIcon, PlusIcon } from "@/components/ui/icons";

interface MobileNavProps {
  workspaceName: string;
  instagramUsername: string | null;
  instagramAccountCount: number;
}

function Tab({
  href,
  label,
  Icon,
  pathname,
}: {
  href: string;
  label: string;
  Icon: NavItem["icon"];
  pathname: string;
}) {
  const active = isActivePath(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium ${
        active ? "text-accent" : "text-muted"
      }`}
    >
      <Icon className="h-6 w-6" strokeWidth={active ? 2.2 : 1.8} />
      {label}
    </Link>
  );
}

export default function MobileNav({
  workspaceName,
  instagramUsername,
  instagramAccountCount,
}: MobileNavProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  // The campaign builder is a focused flow with its own bottom action bar.
  const inBuilder =
    pathname === "/campaigns/new" ||
    pathname === "/automations/new" ||
    /^\/campaigns\/[^/]+\/edit$/.test(pathname);

  const primary = NAV_ITEMS.filter((i) => MOBILE_PRIMARY.includes(i.href));
  const secondary = NAV_ITEMS.filter((i) => !MOBILE_PRIMARY.includes(i.href));
  const moreActive = secondary.some((i) => isActivePath(pathname, i.href));

  // Two tabs either side of the centre button.
  const left = primary.slice(0, 2);
  const right = primary.slice(2);

  if (inBuilder) return null;

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/90 backdrop-blur-xl pb-safe lg:hidden">
        <div className="mx-auto flex max-w-md items-stretch px-2 pt-1.5">
          {left.map((i) => (
            <Tab key={i.href} href={i.href} label={i.label} Icon={i.icon} pathname={pathname} />
          ))}
          <div className="flex flex-1 items-start justify-center">
            <Link
              href="/campaigns/new"
              aria-label="New campaign"
              className="-mt-5 grid h-14 w-14 place-items-center rounded-2xl bg-accent text-accent-fg shadow-pop ring-4 ring-background active:scale-95 transition-transform"
            >
              <PlusIcon className="h-7 w-7" strokeWidth={2.4} />
            </Link>
          </div>
          {right.map((i) => (
            <Tab key={i.href} href={i.href} label={i.label} Icon={i.icon} pathname={pathname} />
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-1 flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium ${
              moreActive ? "text-accent" : "text-muted"
            }`}
          >
            <MoreIcon className="h-6 w-6" strokeWidth={moreActive ? 2.4 : 2} />
            More
          </button>
        </div>
      </nav>

      <Sheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={workspaceName}
        description={
          instagramAccountCount > 1
            ? `${instagramAccountCount} Instagram accounts`
            : instagramUsername
              ? `@${instagramUsername}`
              : "No Instagram account connected"
        }
      >
        <div className="card divide-y divide-border overflow-hidden p-0">
          {secondary.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-14 items-center gap-3 px-4 ${
                  active ? "text-accent" : "text-foreground"
                }`}
              >
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-hover">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="flex-1 text-[15px] font-medium">{item.label}</span>
                <ChevronRightIcon className="h-4 w-4 text-muted" />
              </Link>
            );
          })}
        </div>
        {instagramAccountCount === 0 && (
          <a href="/api/instagram/connect" className="btn btn-primary btn-lg mt-4 w-full">
            Connect Instagram
          </a>
        )}
      </Sheet>
    </>
  );
}
