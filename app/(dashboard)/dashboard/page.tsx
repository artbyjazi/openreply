"use client";

/**
 * Dashboard Home Page
 *
 * A friendly landing: greeting, a "New campaign" call to action, quick links,
 * this month's numbers, recent activity, a 7-day DM chart and top keywords.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import AccountSelect, { type AccountOption } from "@/components/account-select";
import StatCard from "@/components/stat-card";
import StatusBadge from "@/components/status-badge";
import { EmptyState } from "@/components/ui/controls";
import {
  ChartIcon,
  ChevronRightIcon,
  InboxIcon,
  MailIcon,
  MessageIcon,
  PlusIcon,
  ZapIcon,
} from "@/components/ui/icons";

interface DashboardStats {
  userName: string | null;
  contactsCount: number;
  totalAutomations: number;
  activeAutomations: number;
  dmsSentToday: number;
  dmsSentWeek: number;
  dmsSentMonth: number;
  dmsSkippedMonth: number;
  dmsFailedMonth: number;
  totalDMs: number;
  clicksThisMonth: number;
  totalClicks: number;
  ctrThisMonth: number;
  instagramAccounts: AccountOption[];
  selectedInstagramAccountId: string | null;
  topKeywords: { keyword: string; count: number }[];
  dailyDMs: { date: string; count: number }[];
  recentLogs: Array<{
    id: string;
    commenterName: string | null;
    commentText: string;
    status: string;
    createdAt: string;
    automation: { name: string };
    instagramAccount?: { username: string };
  }>;
}

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.round((Date.now() - then) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function SectionHeader({
  title,
  href,
  linkLabel,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {href && (
        <Link
          href={href}
          className="-mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-accent hover:bg-accent-soft"
        >
          {linkLabel}
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="space-y-2">
        <div className="skeleton h-8 w-48" />
        <div className="skeleton h-4 w-64 max-w-full" />
      </div>
      <div className="skeleton h-12 w-full rounded-xl sm:w-44" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="skeleton h-[72px] rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="card p-4 sm:p-5">
            <div className="skeleton h-3.5 w-16" />
            <div className="skeleton mt-3 h-7 w-14" />
            <div className="skeleton mt-2 h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="skeleton h-72 rounded-2xl lg:col-span-2" />
        <div className="skeleton h-72 rounded-2xl" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAccountId, setSelectedAccountId] = useState("all");

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedAccountId !== "all") {
      params.set("instagramAccountId", selectedAccountId);
    }

    fetch(`/api/dashboard/stats${params.size ? `?${params}` : ""}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setStats(data.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedAccountId]);

  function handleAccountChange(accountId: string) {
    setLoading(true);
    setSelectedAccountId(accountId);
  }

  if (loading) return <LoadingSkeleton />;

  const dailyDMs = stats?.dailyDMs ?? [];
  const maxDM = Math.max(...dailyDMs.map((d) => d.count), 1);
  const weekTotal = dailyDMs.reduce((sum, d) => sum + d.count, 0);
  const topKeywords = stats?.topKeywords ?? [];
  const maxKeyword = Math.max(...topKeywords.map((k) => k.count), 1);
  const recentLogs = stats?.recentLogs ?? [];

  const connectedCount = stats?.instagramAccounts.length ?? 0;
  const contacts = stats?.contactsCount ?? 0;
  const active = stats?.activeAutomations ?? 0;
  const total = stats?.totalAutomations ?? 0;

  const quickLinks = [
    {
      href: "/campaigns",
      label: "Campaigns",
      detail: `${active} active`,
      Icon: ZapIcon,
    },
    {
      href: "/leads",
      label: "Emails",
      detail: "Collected leads",
      Icon: MailIcon,
    },
    {
      href: "/inbox",
      label: "Inbox",
      detail: "Reply to DMs",
      Icon: InboxIcon,
    },
    {
      href: "/overview",
      label: "Analytics",
      detail: "Post performance",
      Icon: ChartIcon,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Greeting + primary action */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="page-title text-foreground">
            Hi, {stats?.userName ?? "there"}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {connectedCount} connected {connectedCount === 1 ? "account" : "accounts"}
            {" · "}
            {contacts} {contacts === 1 ? "contact" : "contacts"}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {stats && stats.instagramAccounts.length > 1 && (
            <AccountSelect
              accounts={stats.instagramAccounts}
              value={selectedAccountId}
              onChange={handleAccountChange}
            />
          )}
          <Link href="/campaigns/new" className="btn btn-primary btn-lg w-full sm:w-auto">
            <PlusIcon className="h-5 w-5" strokeWidth={2.2} />
            New campaign
          </Link>
        </div>
      </section>

      {/* Quick links */}
      <nav aria-label="Quick links" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {quickLinks.map(({ href, label, detail, Icon }) => (
          <Link
            key={href}
            href={href}
            className="card group flex min-h-[72px] items-center gap-3 p-3 transition-colors hover:border-border-hover hover:bg-surface-hover sm:p-4"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-foreground">
                {label}
              </span>
              <span className="block truncate text-xs text-muted">{detail}</span>
            </span>
            <ChevronRightIcon className="hidden h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 sm:block" />
          </Link>
        ))}
      </nav>

      {/* This month */}
      <section>
        <SectionHeader title="This month" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <StatCard
            label="Active campaigns"
            value={active}
            hint={`${total} total`}
          />
          <StatCard
            label="DMs sent"
            value={(stats?.dmsSentMonth ?? 0).toLocaleString()}
            hint={`${(stats?.dmsSentToday ?? 0).toLocaleString()} today`}
          />
          <StatCard
            label="Link clicks"
            value={(stats?.clicksThisMonth ?? 0).toLocaleString()}
            hint={`${(stats?.totalClicks ?? 0).toLocaleString()} all time`}
          />
          <StatCard
            label="Click rate"
            value={`${stats?.ctrThisMonth ?? 0}%`}
            hint="Clicks per DM"
          />
          <StatCard
            label="Skipped"
            value={(stats?.dmsSkippedMonth ?? 0).toLocaleString()}
            hint="Not sent"
          />
          <StatCard
            label="Failed"
            value={(stats?.dmsFailedMonth ?? 0).toLocaleString()}
            hint={`${(stats?.totalDMs ?? 0).toLocaleString()} DMs all time`}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-6">
        {/* Recent activity */}
        <section className="min-w-0 lg:col-span-2">
          <SectionHeader title="Recent activity" href="/logs" linkLabel="All logs" />
          {recentLogs.length === 0 ? (
            <EmptyState
              icon={<MessageIcon className="h-6 w-6" />}
              title="No activity yet"
              description="When someone comments a keyword on your posts, their DM shows up here."
              action={
                total === 0 ? (
                  <Link href="/campaigns/new" className="btn btn-secondary">
                    <PlusIcon className="h-4 w-4" />
                    Create your first campaign
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <ul className="card divide-y divide-border overflow-hidden p-0">
              {recentLogs.map((log) => {
                const name = log.commenterName ?? "unknown";
                return (
                  <li key={log.id} className="flex items-start gap-3 px-4 py-3.5">
                    <span
                      aria-hidden
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-hover text-sm font-semibold uppercase text-muted"
                    >
                      {name.charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-foreground">
                          @{name}
                        </p>
                        <span className="shrink-0 text-xs text-muted tabular-nums">
                          {timeAgo(log.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted">
                        {log.commentText}
                      </p>
                      <div className="mt-1.5 flex min-w-0 items-center gap-2 text-xs">
                        <span className="chip min-w-0 max-w-[60%]">
                          <ZapIcon className="h-3 w-3" />
                          <span className="truncate">{log.automation.name}</span>
                        </span>
                        {log.instagramAccount && (
                          <span className="hidden truncate text-muted sm:inline">
                            @{log.instagramAccount.username}
                          </span>
                        )}
                        <span className="ml-auto text-xs">
                          <StatusBadge status={log.status} />
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="min-w-0 space-y-8 lg:space-y-6">
          {/* 7-day DMs */}
          <section className="card p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground">DMs, last 7 days</h2>
              <span className="text-sm font-semibold text-foreground tabular-nums">
                {weekTotal.toLocaleString()}
              </span>
            </div>
            <div
              className="mt-5 flex h-36 items-stretch gap-1.5 sm:gap-2"
              role="img"
              aria-label={`DMs per day: ${dailyDMs
                .map((d) => `${d.date} ${d.count}`)
                .join(", ")}`}
            >
              {dailyDMs.map((day) => (
                <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted tabular-nums">
                    {day.count}
                  </span>
                  <div className="relative w-full flex-1">
                    <div
                      className={`absolute inset-x-0 bottom-0 rounded-md ${
                        day.count > 0 ? "bg-accent" : "bg-border"
                      }`}
                      style={{ height: `${Math.max((day.count / maxDM) * 100, 3)}%` }}
                    />
                  </div>
                  {/* Seven labels share a phone's width, so they must not wrap. */}
                  <span className="w-full truncate text-center text-[11px] text-muted">
                    {day.date}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Top keywords */}
          <section className="card p-4 sm:p-5">
            <h2 className="text-base font-semibold text-foreground">Top keywords</h2>
            {topKeywords.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No keyword matches yet. They appear once comments trigger a campaign.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {topKeywords.map((keyword) => (
                  <li key={keyword.keyword}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-foreground">
                        {keyword.keyword}
                      </span>
                      <span className="shrink-0 text-muted tabular-nums">
                        {keyword.count.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.max((keyword.count / maxKeyword) * 100, 4)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
