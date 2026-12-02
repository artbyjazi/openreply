"use client";

/**
 * Top bar: page title (with a back button on nested pages) and the connected
 * account. Sticky and translucent so content scrolls under it.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { backHref, pageTitle } from "@/components/nav-items";
import { ChevronLeftIcon, LogoMark } from "@/components/ui/icons";

interface TopBarProps {
  instagramUsername: string | null;
  instagramAccountCount: number;
}

export default function TopBar({
  instagramUsername,
  instagramAccountCount,
}: TopBarProps) {
  const pathname = usePathname();
  const title = pageTitle(pathname);
  const back = backHref(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          {back ? (
            <Link
              href={back}
              aria-label="Back"
              className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-hover hover:text-foreground"
            >
              <ChevronLeftIcon className="h-6 w-6" />
            </Link>
          ) : (
            <Link href="/dashboard" className="lg:hidden" aria-label="Home">
              <LogoMark className="h-8 w-8" />
            </Link>
          )}
          <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">{title}</h1>
        </div>

        {instagramAccountCount > 0 ? (
          <span className="chip max-w-[45%] truncate">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
            <span className="truncate">
              {instagramAccountCount > 1
                ? `${instagramAccountCount} accounts`
                : `@${instagramUsername}`}
            </span>
          </span>
        ) : (
          <a href="/api/instagram/connect" className="btn btn-primary btn-sm">
            Connect Instagram
          </a>
        )}
      </div>
    </header>
  );
}
