"use client";

/**
 * Campaigns List Page
 *
 * One card per campaign. Tapping a card opens it; the less common actions
 * (edit, duplicate, pause, copy links, delete) live behind a "⋯" button that
 * opens a bottom sheet on phones and a small dialog on larger screens.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountSelect, { type AccountOption } from "@/components/account-select";
import { readCache, writeCache } from "@/lib/client-cache";
import Sheet from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { EmptyState, Switch } from "@/components/ui/controls";
import {
  ChevronRightIcon,
  CopyIcon,
  EditIcon,
  ExternalIcon,
  ImageIcon,
  LinkIcon,
  MoreIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  StoryIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
  ZapIcon,
} from "@/components/ui/icons";

interface Campaign {
  id: string;
  name: string;
  goal: string | null;
  postId: string | null;
  postUrl: string | null;
  pendingNextReel: boolean;
  matchAnyPost: boolean;
  storyIds?: string[];
  collectOnly?: boolean;
  keywords: string[];
  matchAnyWord: boolean;
  dmMessage: string;
  openingDmEnabled: boolean;
  openingDmMessage: string | null;
  openingDmButtonLabel: string | null;
  publicReplyEnabled: boolean;
  publicReplyMessage: string | null;
  publicReplyMessages: string[];
  requireFollow: boolean;
  followPromptMessage: string | null;
  followPromptButtonLabel: string | null;
  collectEmail: boolean;
  emailPromptMessage: string | null;
  emailDelivery: "DM" | "EMAIL" | "BOTH";
  emailSubject: string | null;
  isActive: boolean;
  wholeWordMatch: boolean;
  instagramAccountId: string;
  instagramAccount: {
    username: string;
    instagramId: string;
  };
  reportShareSlug: string | null;
  reportShareEnabled: boolean;
  reportUrl: string | null;
  createdAt: string;
  _count: { dmLogs: number };
  trackedLinks: Array<{
    id: string;
    slug: string;
    label: string | null;
    destinationUrl: string;
    trackedUrl: string;
    _count: { clicks: number };
  }>;
  analytics: {
    sent: number;
    skipped: number;
    failed: number;
    collected?: number;
    clicks: number;
    ctr: number;
    topKeywords: { keyword: string; count: number }[];
  };
}

export default function CampaignsPage() {
  const router = useRouter();
  const toast = useToast();
  const [automations, setAutomations] = useState<Campaign[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const [loading, setLoading] = useState(true);
  // postId -> current thumbnail URL, fetched live (Instagram URLs expire, so
  // they are never stored on the campaign).
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  // postId -> video URL for reels, so a campaign thumbnail can play on click.
  const [videos, setVideos] = useState<Record<string, string>>({});
  // The reel currently playing in the lightbox (null when closed).
  const [playingVideo, setPlayingVideo] = useState<{
    url: string;
    postUrl: string | null;
  } | null>(null);
  // The campaign whose action sheet is open (null when closed).
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">(
    "all"
  );

  const fetchAutomations = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (selectedAccountId !== "all") {
        params.set("instagramAccountId", selectedAccountId);
      }
      const res = await fetch(
        `/api/automations${params.size ? `?${params}` : ""}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (data.success) setAutomations(data.data);
    } catch (err) {
      console.error("Failed to fetch campaigns:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then((res) => res.json())
      .then((payload) => {
        if (payload.success) setAccounts(payload.data.instagramAccounts ?? []);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchAutomations();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchAutomations]);

  // Fetch fresh post thumbnails (and reel video URLs) for the accounts in view
  // and map them by postId. Cache-first so they show instantly on a return
  // visit. Instagram URLs expire, so they are never stored on the campaign.
  useEffect(() => {
    if (automations.length === 0) return;
    let cancelled = false;
    const accountIds = Array.from(
      new Set(automations.map((a) => a.instagramAccountId))
    ).sort();
    const cacheKey = `ig-media:${accountIds.join(",")}`;

    const cached = readCache<{
      thumbs: Record<string, string>;
      videos: Record<string, string>;
    }>(cacheKey, 15 * 60 * 1000);
    // Hydrating state from cache is a legitimate effect use here.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (cached.data) {
      setThumbnails(cached.data.thumbs);
      setVideos(cached.data.videos);
    }
    /* eslint-enable react-hooks/set-state-in-effect */

    Promise.all(
      accountIds.map((accountId) =>
        fetch(`/api/instagram/posts?instagramAccountId=${accountId}&limit=50`)
          .then((res) => res.json())
          .then((payload) =>
            payload.success
              ? (payload.data as {
                  id: string;
                  media_type?: string;
                  media_url?: string;
                  thumbnail_url?: string;
                }[])
              : []
          )
          .catch(() => [])
      )
    ).then((lists) => {
      if (cancelled) return;
      const thumbs: Record<string, string> = {};
      const vids: Record<string, string> = {};
      for (const list of lists) {
        for (const media of list) {
          const url = media.thumbnail_url ?? media.media_url;
          if (url) thumbs[media.id] = url;
          if (media.media_type === "VIDEO" && media.media_url) {
            vids[media.id] = media.media_url;
          }
        }
      }
      setThumbnails(thumbs);
      setVideos(vids);
      writeCache(cacheKey, { thumbs, videos: vids });
    });

    return () => {
      cancelled = true;
    };
  }, [automations]);

  // Close the reel lightbox on Escape.
  useEffect(() => {
    if (!playingVideo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlayingVideo(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playingVideo]);

  function handleAccountChange(accountId: string) {
    setLoading(true);
    setSelectedAccountId(accountId);
  }

  async function toggleActive(id: string, isActive: boolean) {
    // Flip the switch immediately; put it back if the save fails.
    const setActive = (value: boolean) =>
      setAutomations((prev) =>
        prev.map((a) => (a.id === id ? { ...a, isActive: value } : a))
      );
    setActive(!isActive);
    try {
      const res = await fetch(`/api/automations?id=${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error ?? "Update failed");
      toast(isActive ? "Campaign paused" : "Campaign is live");
    } catch (err) {
      console.error("Failed to toggle:", err);
      setActive(isActive);
      toast("Could not update the campaign", "error");
    }
  }

  async function copyReelUrl(auto: Campaign) {
    setMenuOpenId(null);
    if (!auto.postUrl) return;
    try {
      await navigator.clipboard.writeText(auto.postUrl);
      toast("Post URL copied");
    } catch (err) {
      console.error("Failed to copy reel URL:", err);
      toast("Could not copy the URL", "error");
    }
  }

  async function copyReportUrl(auto: Campaign) {
    setMenuOpenId(null);
    if (!auto.reportUrl) return;
    try {
      await navigator.clipboard.writeText(auto.reportUrl);
      toast("Report link copied");
    } catch (err) {
      console.error("Failed to copy report URL:", err);
      toast("Could not copy the link", "error");
    }
  }

  async function deleteAutomation(id: string) {
    if (!confirm("Delete this campaign? This cannot be undone.")) return;
    try {
      await fetch(`/api/automations?id=${id}`, { method: "DELETE" });
      setAutomations((prev) => prev.filter((a) => a.id !== id));
      toast("Campaign deleted");
    } catch (err) {
      console.error("Failed to delete:", err);
      toast("Could not delete the campaign", "error");
    }
  }

  async function duplicateAutomation(auto: Campaign) {
    setMenuOpenId(null);
    const specific = !auto.matchAnyPost && !auto.pendingNextReel;
    try {
      const res = await fetch("/api/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${auto.name} copy`,
          instagramAccountId: auto.instagramAccountId,
          postId: specific ? auto.postId : null,
          postUrl: specific ? auto.postUrl : null,
          matchAnyPost: auto.matchAnyPost,
          pendingNextReel: auto.pendingNextReel,
          storyIds: auto.storyIds ?? [],
          collectOnly: auto.collectOnly ?? false,
          matchAnyWord: auto.matchAnyWord,
          keywords: auto.keywords,
          dmMessage: auto.dmMessage,
          openingDmEnabled: auto.openingDmEnabled,
          openingDmMessage: auto.openingDmMessage,
          openingDmButtonLabel: auto.openingDmButtonLabel,
          publicReplyEnabled: auto.publicReplyEnabled,
          publicReplyMessages: auto.publicReplyMessages,
          trackedDestinationUrl: auto.trackedLinks[0]?.destinationUrl ?? "",
          secondaryDestinationUrl: auto.trackedLinks[1]?.destinationUrl ?? "",
          secondaryButtonLabel: auto.trackedLinks[1]?.label ?? "Open link",
          requireFollow: auto.requireFollow,
          followPromptMessage: auto.followPromptMessage,
          followPromptButtonLabel: auto.followPromptButtonLabel,
          collectEmail: auto.collectEmail,
          emailPromptMessage: auto.emailPromptMessage,
          emailDelivery: auto.emailDelivery,
          emailSubject: auto.emailSubject,
          wholeWordMatch: auto.wholeWordMatch,
          isActive: false,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast("Campaign duplicated (paused)");
        void fetchAutomations();
      } else {
        console.error("Duplicate failed:", data.error);
        toast("Could not duplicate the campaign", "error");
      }
    } catch (err) {
      console.error("Failed to duplicate:", err);
      toast("Could not duplicate the campaign", "error");
    }
  }


  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading campaigns">
        <div className="flex items-center justify-between gap-3">
          <div className="skeleton h-4 w-28" />
          <div className="skeleton h-11 w-28 rounded-xl" />
        </div>
        <div className="skeleton h-11 w-full rounded-xl" />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="card p-4 sm:p-5">
            <div className="flex gap-3">
              <div className="skeleton h-14 w-14 shrink-0 rounded-xl sm:h-16 sm:w-16" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="skeleton h-4 w-2/3" />
                <div className="skeleton h-3 w-1/3" />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <div className="skeleton h-6 w-16 rounded-full" />
              <div className="skeleton h-6 w-24 rounded-full" />
            </div>
            <div className="skeleton mt-4 h-14 w-full rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  const query = search.trim().toLowerCase();
  const filtered = automations.filter((a) => {
    if (statusFilter === "active" && !a.isActive) return false;
    if (statusFilter === "paused" && a.isActive) return false;
    if (!query) return true;
    return (
      a.name.toLowerCase().includes(query) ||
      a.keywords.some((k) => k.toLowerCase().includes(query)) ||
      a.dmMessage.toLowerCase().includes(query)
    );
  });

  const liveCount = automations.filter((a) => a.isActive).length;
  const filters = [
    { key: "all" as const, label: "All", count: automations.length },
    { key: "active" as const, label: "Live", count: liveCount },
    { key: "paused" as const, label: "Paused", count: automations.length - liveCount },
  ];
  const menuCampaign = menuOpenId
    ? automations.find((a) => a.id === menuOpenId) ?? null
    : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Toolbar: count, account picker, import / new */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-end gap-x-4 gap-y-3">
          {accounts.length > 1 && (
            <div className="w-full sm:w-auto">
              <AccountSelect
                accounts={accounts}
                value={selectedAccountId}
                onChange={handleAccountChange}
              />
            </div>
          )}
          <p className="py-2 text-sm text-muted">
            {filtered.length}
            {filtered.length !== automations.length
              ? ` of ${automations.length}`
              : ""}{" "}
            campaign{automations.length !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/campaigns/import" className="btn btn-secondary min-h-11">
            <UploadIcon className="h-4 w-4" />
            Import CSV
          </Link>
          {/* Phones already have the "+" in the bottom tab bar. */}
          <Link
            href="/campaigns/new"
            className="btn btn-primary hidden min-h-11 sm:inline-flex"
          >
            <PlusIcon className="h-4 w-4" />
            New campaign
          </Link>
        </div>
      </div>

      {/* Search + status filter */}
      {automations.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, keyword, or message"
              aria-label="Search campaigns"
              className="input pl-10"
            />
          </div>
          <div
            className="segmented self-start sm:self-auto"
            role="group"
            aria-label="Filter by status"
          >
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={statusFilter === f.key}
                onClick={() => setStatusFilter(f.key)}
                className="min-h-10"
              >
                {f.label}
                <span className="ml-1.5 tabular-nums opacity-60">{f.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {automations.length === 0 && (
        <EmptyState
          icon={<ZapIcon />}
          title="No campaigns yet"
          description="Turn a post, reel, or story into a conversation: people comment a keyword and get your link in their DMs."
          action={
            <div className="flex flex-col items-stretch gap-2 sm:flex-row">
              <Link href="/campaigns/new" className="btn btn-primary btn-lg">
                <PlusIcon className="h-4 w-4" />
                Create your first campaign
              </Link>
              <Link href="/campaigns/import" className="btn btn-ghost btn-lg">
                Import from CSV
              </Link>
            </div>
          }
        />
      )}

      {/* No matches for the current filter */}
      {automations.length > 0 && filtered.length === 0 && (
        <EmptyState
          icon={<SearchIcon />}
          title="No matching campaigns"
          description="Try a different search, or show all campaigns."
          action={
            <button
              type="button"
              className="btn btn-secondary min-h-11"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
              }}
            >
              Clear filters
            </button>
          }
        />
      )}

      {/* Campaign cards */}
      {filtered.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((auto) => (
            <li key={auto.id} className="min-w-0">
              <CampaignCard
                campaign={auto}
                thumb={auto.postId ? thumbnails[auto.postId] : undefined}
                videoUrl={auto.postId ? videos[auto.postId] : undefined}
                onPlay={(url) =>
                  setPlayingVideo({ url, postUrl: auto.postUrl })
                }
                onToggle={() => void toggleActive(auto.id, auto.isActive)}
                onMore={() => setMenuOpenId(auto.id)}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Per-campaign actions */}
      <Sheet
        open={menuCampaign !== null}
        onClose={() => setMenuOpenId(null)}
        title={menuCampaign?.name ?? "Campaign"}
        description={
          menuCampaign
            ? `@${menuCampaign.instagramAccount.username} · ${
                menuCampaign.isActive ? "Live" : "Paused"
              }`
            : undefined
        }
      >
        {menuCampaign && (
          <div className="-mx-2 flex flex-col">
            <SheetAction
              icon={<ChevronRightIcon />}
              onClick={() => {
                setMenuOpenId(null);
                router.push(`/campaigns/${menuCampaign.id}`);
              }}
            >
              Open insights
            </SheetAction>
            <SheetAction
              icon={<EditIcon />}
              onClick={() => {
                setMenuOpenId(null);
                router.push(`/campaigns/${menuCampaign.id}/edit`);
              }}
            >
              Edit
            </SheetAction>
            <SheetAction
              icon={menuCampaign.isActive ? <PauseIcon /> : <PlayIcon />}
              onClick={() => {
                setMenuOpenId(null);
                void toggleActive(menuCampaign.id, menuCampaign.isActive);
              }}
            >
              {menuCampaign.isActive ? "Pause campaign" : "Go live"}
            </SheetAction>
            <SheetAction
              icon={<CopyIcon />}
              onClick={() => void duplicateAutomation(menuCampaign)}
            >
              Duplicate
            </SheetAction>
            {menuCampaign.postUrl && (
              <SheetAction
                icon={<LinkIcon />}
                onClick={() => void copyReelUrl(menuCampaign)}
              >
                Copy post URL
              </SheetAction>
            )}
            {menuCampaign.postUrl && (
              <a
                href={menuCampaign.postUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setMenuOpenId(null)}
                className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium text-foreground hover:bg-surface-hover"
              >
                <span className="text-muted">
                  <ExternalIcon />
                </span>
                Open post on Instagram
              </a>
            )}
            {menuCampaign.reportShareEnabled && menuCampaign.reportUrl && (
              <SheetAction
                icon={<LinkIcon />}
                onClick={() => void copyReportUrl(menuCampaign)}
              >
                Copy report link
              </SheetAction>
            )}
            <div className="my-2 h-px bg-border" />
            <SheetAction
              danger
              icon={<TrashIcon />}
              onClick={() => {
                const id = menuCampaign.id;
                setMenuOpenId(null);
                void deleteAutomation(id);
              }}
            >
              Delete
            </SheetAction>
          </div>
        )}
      </Sheet>

      {/* Reel lightbox: full screen on phones, thumb-sized controls. */}
      {playingVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reel preview"
          className="fixed inset-0 z-[100] flex flex-col bg-black/90 animate-fade-in"
          onClick={() => setPlayingVideo(null)}
        >
          <div className="flex items-center gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            {playingVideo.postUrl && (
              <a
                href={playingVideo.postUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
              >
                Open on Instagram
                <ExternalIcon className="h-4 w-4" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setPlayingVideo(null)}
              aria-label="Close preview"
              className="ml-auto grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <XIcon />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-4 pb-safe">
            <video
              src={playingVideo.url}
              controls
              autoPlay
              loop
              playsInline
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full rounded-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function CampaignCard({
  campaign: auto,
  thumb,
  videoUrl,
  onPlay,
  onToggle,
  onMore,
}: {
  campaign: Campaign;
  thumb?: string;
  videoUrl?: string;
  onPlay: (url: string) => void;
  onToggle: () => void;
  onMore: () => void;
}) {
  const isStory = (auto.storyIds?.length ?? 0) > 0;
  const collectOnly = Boolean(auto.collectOnly);
  const collected = auto.analytics.collected ?? 0;
  const shownKeywords = auto.keywords.slice(0, 4);
  const hiddenKeywords = auto.keywords.length - shownKeywords.length;

  return (
    <article className="card relative h-full min-w-0 p-3 transition-colors hover:border-border-hover sm:p-5">
      <div className="flex items-center gap-3 sm:items-start sm:gap-4">
        <CampaignThumb
          campaign={auto}
          thumb={thumb}
          videoUrl={videoUrl}
          onPlay={onPlay}
        />

        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold leading-snug text-foreground">
            {/* Stretched link: the whole card opens the campaign. */}
            <Link
              href={`/campaigns/${auto.id}`}
              className="after:absolute after:inset-0 after:rounded-2xl after:content-['']"
            >
              {auto.name}
            </Link>
          </h3>
          <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                auto.isActive ? "bg-success" : "bg-muted"
              }`}
            />
            <span
              className={`shrink-0 font-semibold ${auto.isActive ? "text-success" : ""}`}
            >
              {auto.isActive ? "Live" : "Paused"}
            </span>
            {/* Phones get a one-line stat summary instead of the stat panel. */}
            <span className="min-w-0 truncate sm:hidden">
              {collectOnly
                ? `· ${collected} collected`
                : `· ${auto.analytics.sent} sent · ${auto.analytics.clicks} clicks`}
            </span>
            <span className="hidden min-w-0 truncate sm:inline">
              · @{auto.instagramAccount.username}
            </span>
          </div>
        </div>

        {/* Actions sit above the stretched link. */}
        <div className="relative z-10 -mr-1 flex shrink-0 items-center gap-0.5 sm:-mr-2 sm:-mt-1.5">
          <span className="flex h-11 items-center px-1">
            <Switch
              on={auto.isActive}
              onToggle={onToggle}
              label={auto.isActive ? "Pause campaign" : "Make campaign live"}
            />
          </span>
          <button
            type="button"
            onClick={onMore}
            aria-label={`Actions for ${auto.name}`}
            aria-haspopup="dialog"
            className="grid h-11 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-foreground sm:w-11"
          >
            <MoreIcon />
          </button>
        </div>
      </div>

      {/* Trigger chips */}
      <div className="mt-2.5 flex flex-wrap gap-1.5 sm:mt-3">
        {auto.matchAnyWord ? (
          <span className="chip chip-accent">
            {isStory ? "Any reply" : "Any comment"}
          </span>
        ) : (
          <>
            {shownKeywords.map((kw) => (
              <span key={kw} className="chip chip-accent max-w-[10rem]">
                <span className="min-w-0 truncate">{kw}</span>
              </span>
            ))}
            {hiddenKeywords > 0 && (
              <span className="chip chip-accent">+{hiddenKeywords}</span>
            )}
          </>
        )}
        {auto.pendingNextReel && (
          <span className="chip chip-warning">Waiting for next reel</span>
        )}
        {isStory && <span className="chip">Story replies</span>}
        {collectOnly && <span className="chip chip-warning">Collect only</span>}
        {auto.collectEmail && <span className="chip">Collects emails</span>}
        {auto.requireFollow && <span className="chip">Follow gate</span>}
        {auto.trackedLinks.length >= 2 && <span className="chip">2 links</span>}
      </div>

      {/* The fuller detail is for tablets and up; phones open the campaign. */}
      <div className="hidden sm:block">
        <p className="mt-3 line-clamp-2 text-sm text-muted">
          {collectOnly
            ? "Saves who replied and what they said. Sends nothing."
            : <>&ldquo;{auto.dmMessage}&rdquo;</>}
        </p>
        {!collectOnly && auto.trackedLinks[0]?.trackedUrl && (
          <p className="mt-1 truncate font-mono text-xs text-muted">
            {auto.trackedLinks[0].trackedUrl}
          </p>
        )}

        {collectOnly ? (
          <dl className="mt-4 grid grid-cols-1 rounded-xl bg-surface-sunken py-2.5 text-center">
            <Stat label="Collected" value={collected} />
          </dl>
        ) : (
          <dl className="mt-4 grid grid-cols-3 divide-x divide-border rounded-xl bg-surface-sunken py-2.5 text-center">
            <Stat label="Sends" value={auto.analytics.sent} />
            <Stat label="Clicks" value={auto.analytics.clicks} />
            <Stat label="CTR" value={`${auto.analytics.ctr}%`} />
          </dl>
        )}

        {(auto.analytics.failed > 0 ||
          auto.analytics.skipped > 0 ||
          auto.analytics.topKeywords.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
            <span>{auto._count.dmLogs} runs</span>
            {auto.analytics.skipped > 0 && (
              <span>{auto.analytics.skipped} skipped</span>
            )}
            {auto.analytics.failed > 0 && (
              <span className="font-medium text-error">
                {auto.analytics.failed} failed
              </span>
            )}
            {auto.analytics.topKeywords.length > 0 && (
              <span className="min-w-0 truncate">
                Top:{" "}
                {auto.analytics.topKeywords
                  .map((k) => `${k.keyword} (${k.count})`)
                  .join(", ")}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Failures matter even on a phone. */}
      {auto.analytics.failed > 0 && (
        <p className="mt-2 text-xs font-medium text-error sm:hidden">
          {auto.analytics.failed} failed
        </p>
      )}
    </article>
  );
}

function CampaignThumb({
  campaign,
  thumb,
  videoUrl,
  onPlay,
}: {
  campaign: Campaign;
  thumb?: string;
  videoUrl?: string;
  onPlay: (url: string) => void;
}) {
  const isStory = (campaign.storyIds?.length ?? 0) > 0;
  const placeholderLabel = isStory
    ? "Story"
    : campaign.pendingNextReel
      ? "Next reel"
      : campaign.matchAnyPost
        ? "Any post"
        : "Post";

  const tile = (
    <span className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface-sunken text-muted sm:h-16 sm:w-16">
      <span className="flex flex-col items-center gap-0.5">
        {isStory ? (
          <StoryIcon className="h-5 w-5" />
        ) : campaign.matchAnyPost || campaign.pendingNextReel ? (
          <ZapIcon className="h-5 w-5" />
        ) : (
          <ImageIcon className="h-5 w-5" />
        )}
        <span className="hidden text-[10px] font-medium leading-none sm:block">
          {placeholderLabel}
        </span>
      </span>
      {thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumb}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      {thumb && videoUrl && (
        <span className="absolute inset-0 grid place-items-center bg-black/25">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white">
            <PlayIcon className="ml-0.5 h-3.5 w-3.5" fill="currentColor" />
          </span>
        </span>
      )}
    </span>
  );

  if (thumb && videoUrl) {
    return (
      <button
        type="button"
        onClick={() => onPlay(videoUrl)}
        aria-label={`Play reel for ${campaign.name}`}
        className="relative z-10 shrink-0 rounded-xl transition-opacity hover:opacity-90"
      >
        {tile}
      </button>
    );
  }
  return tile;
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0 px-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
        {value}
      </dd>
    </div>
  );
}

function SheetAction({
  icon,
  onClick,
  danger,
  children,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition-colors ${
        danger
          ? "text-error hover:bg-error-soft"
          : "text-foreground hover:bg-surface-hover"
      }`}
    >
      <span className={danger ? "text-error" : "text-muted"}>{icon}</span>
      {children}
    </button>
  );
}
