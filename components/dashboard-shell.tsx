"use client";

import Sidebar from "@/components/sidebar";
import TopBar from "@/components/top-bar";
import MobileNav from "@/components/mobile-nav";

interface DashboardShellProps {
  children: React.ReactNode;
  workspaceName: string;
  instagramUsername: string | null;
  instagramAccountCount: number;
}

export default function DashboardShell({
  children,
  workspaceName,
  instagramUsername,
  instagramAccountCount,
}: DashboardShellProps) {
  const account = { workspaceName, instagramUsername, instagramAccountCount };

  return (
    // h-dvh, not h-screen: on mobile browsers the URL bar eats into 100vh.
    <div className="flex h-dvh overflow-hidden bg-background">
      <Sidebar {...account} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <main id="main" className="relative flex-1 overflow-y-auto">
          <TopBar
            instagramUsername={instagramUsername}
            instagramAccountCount={instagramAccountCount}
          />
          {/* Bottom padding clears the phone tab bar. */}
          <div className="mx-auto min-w-0 max-w-6xl px-4 pt-5 pb-28 sm:pt-6 lg:px-8 lg:pb-10">
            {children}
          </div>
        </main>
      </div>

      <MobileNav {...account} />
    </div>
  );
}
