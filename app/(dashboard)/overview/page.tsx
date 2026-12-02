"use client";

/**
 * Instagram Overview Page (shown as "Analytics")
 *
 * Aggregate reach/engagement across your recent posts, plus a per-post list.
 * Views / reach / saved / shares come from Instagram media insights (requires
 * the insights permission); likes and comments are always available.
 */

import { useEffect, useState } from "react";
import AccountSelect from "@/components/account-select";
import StatCard from "@/components/stat-card";
import FollowerChart from "@/components/follower-chart";
import { EmptyState } from "@/components/ui/controls";
import { ChartIcon, ExternalIcon, ImageIcon } from "@/components/ui/icons";
import type { OverviewPost, OverviewResponse } from "@/app/api/instagram/overview/route";

function formatNumber(n: number | null): string {
  if (n === null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function mediaLabel(type: string): string {
  const t = type.toLowerCase().replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const COUNT_OPTIONS = [
  { value: "25", label: "Last 25" },
  { value: "50", label: "Last 50" },
  { value: "100", label: "Last 100" },
  { value: "all", label: "All time" },
];

const POST_METRICS: Array<{ key: keyof OverviewPost; label: string }> = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reach" },
  { key: "likes", label: "Likes" },
  { key: "comments", label: "Comments" },
  { key: "saved", label: "Saved" },
  { key: "shares", label: "Shares" },
];

function PostThumb({ post, className }: { post: OverviewPost; className: string }) {
  return post.thumbnailUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={post.thumbnailUrl}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`${className} bg-surface-sunken object-cover`}
    />
  ) : (
    <span className={`${className} grid place-items-center bg-surface-sunken text-muted`}>
      <ImageIcon className="h-5 w-5" />
    </span>
  );
}

function PostCaption({ post }: { post: OverviewPost }) {
  return <>{post.caption || `${mediaLabel(post.mediaType)} post`}</>;
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading analytics">
      <div className="space-y-3">
        <div className="skeleton h-4 w-56 max-w-full" />
        <div className="skeleton h-11 w-72 max-w-full rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="card p-4 sm:p-5">
            <div className="skeleton h-3.5 w-14" />
            <div className="skeleton mt-3 h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="skeleton h-72 rounded-2xl" />
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="skeleton h-28 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const [count, setCount] = useState("50");

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedAccountId !== "all") {
      params.set("instagramAccountId", selectedAccountId);
    }
    params.set("count", count);

    fetch(`/api/instagram/overview?${params}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          setData(res.data);
          setError(null);
        } else {
          setError(res.error ?? "Failed to load overview");
        }
      })
      .catch(() => setError("Failed to load overview"))
      .finally(() => setLoading(false));
  }, [selectedAccountId, count]);

  function handleAccountChange(accountId: string) {
    setLoading(true);
    setSelectedAccountId(accountId);
  }

  function handleCountChange(next: string) {
    if (next === count) return;
    setLoading(true);
    setCount(next);
  }

  if (loading) return <LoadingSkeleton />;

  if (error) {
    const needsConnect = error.includes("connect");
    return (
      <EmptyState
        icon={<ChartIcon className="h-6 w-6" />}
        title={needsConnect ? "Connect Instagram to see analytics" : "Couldn't load analytics"}
        description={<span className={needsConnect ? undefined : "text-error"}>{error}</span>}
        action={
          needsConnect ? (
            <a href="/api/instagram/connect" className="btn btn-primary">
              Connect Instagram
            </a>
          ) : undefined
        }
      />
    );
  }

  if (!data) return null;

  const { totals, posts, accounts, insightsAvailable, followers, followerHistory } =
    data;

  return (
    <div className="space-y-6">
      {/* Context + filters */}
      <section className="space-y-3">
        <p className="text-sm text-muted">
          {data.requestedCount === "all" ? "All-time" : "Recent"} ·{" "}
          <span className="font-medium text-foreground">
            {totals.posts} post{totals.posts === 1 ? "" : "s"}
          </span>{" "}
          from @{data.account.username}
          {data.truncated ? ` (capped at ${totals.posts})` : ""}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="segmented" role="group" aria-label="Post range">
            {COUNT_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={count === o.value}
                onClick={() => handleCountChange(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
          {accounts.length > 1 && (
            <AccountSelect
              accounts={accounts.map((a) => ({
                id: a.id,
                username: a.username,
                instagramId: a.id,
              }))}
              value={selectedAccountId}
              onChange={handleAccountChange}
            />
          )}
        </div>
      </section>

      {!insightsAvailable && (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/25 bg-warning-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-foreground">
              Views, reach, saved and shares need the insights permission.
            </p>
            <p className="mt-0.5 text-muted">
              Reconnect your account to grant it — likes and comments are shown
              in the meantime.
            </p>
          </div>
          <a href="/api/instagram/connect" className="btn btn-secondary shrink-0">
            Reconnect Instagram
          </a>
        </div>
      )}

      {/* Aggregate totals */}
      <section>
        <h2 className="mb-3 text-base font-semibold text-foreground">Totals</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <StatCard label="Views" value={formatNumber(totals.views)} />
          <StatCard label="Reach" value={formatNumber(totals.reach)} />
          <StatCard label="Likes" value={formatNumber(totals.likes)} />
          <StatCard label="Comments" value={formatNumber(totals.comments)} />
          <StatCard label="Saved" value={formatNumber(totals.saved)} />
          <StatCard label="Shares" value={formatNumber(totals.shares)} />
        </div>
      </section>

      {/* Follower trend — account-level, independent of the post range */}
      <FollowerChart data={followerHistory} followers={followers} />

      {/* Per-post breakdown */}
      <section>
        <h2 className="mb-3 text-base font-semibold text-foreground">Posts</h2>
        {posts.length === 0 ? (
          <EmptyState
            icon={<ImageIcon className="h-6 w-6" />}
            title="No posts found"
            description="Posts from this account will appear here once it has published some."
          />
        ) : (
          <>
            {/* Phones, tablets and narrow desktops: one card per post. */}
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:hidden">
              {posts.map((p) => (
                <li key={p.id} className="card p-4">
                  <div className="flex gap-3">
                    <PostThumb post={p} className="h-16 w-16 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-foreground">
                        <PostCaption post={p} />
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {formatDate(p.timestamp)} · {mediaLabel(p.mediaType)}
                      </p>
                    </div>
                    {p.permalink && (
                      <a
                        href={p.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open post on Instagram"
                        className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-hover hover:text-foreground"
                      >
                        <ExternalIcon className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border">
                    {POST_METRICS.map((m) => (
                      <div key={m.key} className="bg-surface-sunken px-2 py-2 text-center">
                        <dt className="text-[11px] text-muted">{m.label}</dt>
                        <dd className="text-sm font-semibold text-foreground tabular-nums">
                          {formatNumber(p[m.key] as number | null)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>

            {/* Wide desktop: full table. */}
            <div className="card hidden overflow-hidden p-0 xl:block">
              <table className="w-full table-fixed text-sm">
                <thead className="bg-surface-sunken">
                  <tr className="border-b border-border text-left text-xs text-muted">
                    <th className="py-3 pl-5 pr-4 font-medium">Post</th>
                    {POST_METRICS.map((m) => (
                      <th key={m.key} className="w-20 px-3 py-3 text-right font-medium">
                        {m.label}
                      </th>
                    ))}
                    <th className="w-24 py-3 pl-3 pr-5 text-right font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-border transition-colors last:border-0 hover:bg-surface-hover"
                    >
                      <td className="py-3 pl-5 pr-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <PostThumb post={p} className="h-10 w-10 shrink-0 rounded-lg" />
                          {p.permalink ? (
                            <a
                              href={p.permalink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block truncate text-foreground hover:text-accent"
                            >
                              <PostCaption post={p} />
                            </a>
                          ) : (
                            <span className="block truncate text-foreground">
                              <PostCaption post={p} />
                            </span>
                          )}
                        </div>
                      </td>
                      {POST_METRICS.map((m) => (
                        <td
                          key={m.key}
                          className="px-3 py-3 text-right text-foreground tabular-nums"
                        >
                          {formatNumber(p[m.key] as number | null)}
                        </td>
                      ))}
                      <td className="whitespace-nowrap py-3 pl-3 pr-5 text-right text-muted">
                        {formatDate(p.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
