"use client";

/**
 * Campaign Builder
 *
 * Numbered step cards on the left and a live phone preview on the right
 * (desktop). On phones the preview and the post/story pickers open as
 * full-height sheets, and Save lives in a bottom bar within thumb reach.
 * Used for both creating and editing a campaign.
 */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AccountSelect, { type AccountOption } from "@/components/account-select";
import PostPicker from "@/components/post-picker";
import StoryPicker from "@/components/story-picker";
import Sheet from "@/components/ui/sheet";
import { OptionCard, SwitchRow } from "@/components/ui/controls";
import {
  EyeIcon,
  ImageIcon,
  LinkIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SparklesIcon,
  StoryIcon,
  TrashIcon,
  ZapIcon,
} from "@/components/ui/icons";
import CampaignPreview, { type PreviewTab } from "@/components/campaign-preview";
import { readCache, writeCache } from "@/lib/client-cache";
import {
  IMPORT_QUEUE_KEY,
  IMPORT_ACCOUNT_KEY,
  type ImportRow,
} from "@/lib/import-queue";

type TriggerScope = "specific" | "any" | "next" | "story";
type MatchMode = "specific" | "any";
type EmailDelivery = "DM" | "EMAIL" | "BOTH";

const DEFAULT_EMAIL_PROMPT =
  "What's the best email to send it to? Just reply here with your email address 📩";

interface LoadedCampaign {
  id: string;
  name: string;
  postId: string | null;
  postUrl: string | null;
  pendingNextReel: boolean;
  matchAnyPost: boolean;
  keywords: string[];
  matchAnyWord: boolean;
  dmTriggerEnabled: boolean;
  storyIds?: string[];
  collectOnly?: boolean;
  dmMessage: string;
  openingDmEnabled: boolean;
  openingDmMessage: string | null;
  openingDmButtonLabel: string | null;
  linkButtonLabel: string | null;
  requireFollow: boolean;
  followPromptMessage: string | null;
  followPromptButtonLabel: string | null;
  followUpEnabled: boolean;
  followUpMessage: string | null;
  followUpDelayMinutes: number | null;
  collectEmail: boolean;
  emailPromptMessage: string | null;
  emailDelivery: EmailDelivery;
  emailSubject: string | null;
  publicReplyEnabled: boolean;
  publicReplyMessage: string | null;
  publicReplyMessages: string[];
  isActive: boolean;
  instagramAccountId: string;
  trackedLinks?: { destinationUrl: string; label?: string | null }[];
}

interface CampaignBuilderProps {
  mode: "new" | "edit";
  campaignId?: string;
}

/** One numbered step of the builder, as a card. */
function StepCard({
  step,
  title,
  description,
  children,
}: {
  step: number;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-4 sm:p-6">
      <div className="mb-4 flex items-start gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent">
          {step}
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint block">{hint}</span>}
    </label>
  );
}

/** Shown in place of the DM preview: a collect-only campaign sends nothing. */
function CollectOnlyPreview() {
  return (
    <div className="card w-full max-w-sm space-y-2 p-5 text-sm">
      <p className="font-semibold">They reply to your story</p>
      <p className="text-muted">
        You see their reply in your Instagram inbox as usual. OpenReply saves their
        username and message, and sends them nothing.
      </p>
    </div>
  );
}

/** The shell scrolls <main>, not the window. */
function scrollToTop() {
  document.getElementById("main")?.scrollTo({ top: 0, behavior: "smooth" });
}

export default function CampaignBuilder({ mode, campaignId }: CampaignBuilderProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(mode === "edit");
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(true);

  const [triggerScope, setTriggerScope] = useState<TriggerScope>("specific");
  const [postId, setPostId] = useState<string | null>(null);
  const [postUrl, setPostUrl] = useState<string | null>(null);
  const [postThumb, setPostThumb] = useState<string | null>(null);
  const [postCaption, setPostCaption] = useState("");
  const [storyIds, setStoryIds] = useState<string[]>([]);
  // Story campaigns only: record replies, send nothing.
  const [collectOnly, setCollectOnly] = useState(false);

  // Post IDs already tied to another automation on this account, so the picker
  // can flag them and the user knows not to double-assign. Maps postId ->
  // the campaign name using it (for the tooltip).
  const [usedPosts, setUsedPosts] = useState<Record<string, string>>({});

  const [matchMode, setMatchMode] = useState<MatchMode>("specific");
  const [keywordText, setKeywordText] = useState("");
  const [dmTriggerEnabled, setDmTriggerEnabled] = useState(false);

  const [publicReplyEnabled, setPublicReplyEnabled] = useState(false);
  const [publicReplyMessages, setPublicReplyMessages] = useState<string[]>([""]);

  const [openingDmEnabled, setOpeningDmEnabled] = useState(false);
  const [openingDmMessage, setOpeningDmMessage] = useState("");
  const [openingDmButtonLabel, setOpeningDmButtonLabel] = useState("");

  const [dmMessage, setDmMessage] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [trackedDestinationUrl, setTrackedDestinationUrl] = useState("");
  const [linkButtonLabel, setLinkButtonLabel] = useState("Open link");
  const [secondLinkOpen, setSecondLinkOpen] = useState(false);
  const [secondaryDestinationUrl, setSecondaryDestinationUrl] = useState("");
  const [secondaryButtonLabel, setSecondaryButtonLabel] = useState("Open link");
  const [requireFollow, setRequireFollow] = useState(false);
  const [followPromptMessage, setFollowPromptMessage] = useState("");
  const [followPromptButtonLabel, setFollowPromptButtonLabel] =
    useState("i'm following");
  const [followUpEnabled, setFollowUpEnabled] = useState(false);
  const [followUpMessage, setFollowUpMessage] = useState("");
  const [followUpDelayMinutes, setFollowUpDelayMinutes] = useState(0);
  const [collectEmail, setCollectEmail] = useState(false);
  const [emailPromptMessage, setEmailPromptMessage] = useState("");
  const [emailDelivery, setEmailDelivery] = useState<EmailDelivery>("DM");
  const [emailSubject, setEmailSubject] = useState("");

  const [previewTab, setPreviewTab] = useState<PreviewTab>("dm");
  const [postSheetOpen, setPostSheetOpen] = useState(false);
  const [storySheetOpen, setStorySheetOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // CSV import queue. When present, each save advances to the next row instead
  // of returning to the campaigns list.
  const [importQueue, setImportQueue] = useState<ImportRow[] | null>(null);
  const [importTotal, setImportTotal] = useState(0);

  const keywords = useMemo(
    () =>
      keywordText
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),
    [keywordText]
  );

  // Fetch the connected account's real avatar for the preview (cache-first so
  // it shows instantly on a return visit instead of a blank circle).
  useEffect(() => {
    if (!selectedAccountId) return;
    let cancelled = false;
    const cacheKey = `ig-avatar:${selectedAccountId}`;
    const cached = readCache<string | null>(cacheKey, 30 * 60 * 1000);
    // Hydrating state from cache is a legitimate effect use here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cached.data !== null) setAvatarUrl(cached.data);

    const params = new URLSearchParams({ instagramAccountId: selectedAccountId });
    fetch(`/api/instagram/profile?${params}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const url = d.success ? d.data.profilePictureUrl ?? null : null;
        setAvatarUrl(url);
        writeCache(cacheKey, url);
      })
      .catch(() => {
        if (!cancelled && cached.data === null) setAvatarUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedAccountId]);

  // Load accounts (both modes need them for the preview username + selector).
  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then((r) => r.json())
      .then((payload) => {
        if (!payload.success) return;
        const next: AccountOption[] = payload.data.instagramAccounts ?? [];
        setAccounts(next);
        setSelectedAccountId(
          (prev) => prev || payload.data.selectedInstagramAccountId || next[0]?.id || ""
        );
      })
      .catch(() => setAccounts([]));
  }, []);

  // Prefill when editing.
  useEffect(() => {
    if (mode !== "edit" || !campaignId) return;
    fetch("/api/automations", { cache: "no-store" })
      .then((r) => r.json())
      .then((payload) => {
        if (!payload.success) return setNotFound(true);
        const c = (payload.data as LoadedCampaign[]).find((x) => x.id === campaignId);
        if (!c) return setNotFound(true);
        setName(c.name);
        setSelectedAccountId(c.instagramAccountId);
        setTriggerScope(
          c.storyIds?.length
            ? "story"
            : c.matchAnyPost
              ? "any"
              : c.pendingNextReel
                ? "next"
                : "specific"
        );
        setStoryIds(c.storyIds ?? []);
        setCollectOnly(c.collectOnly ?? false);
        setPostId(c.postId);
        setPostUrl(c.postUrl);
        setMatchMode(c.matchAnyWord ? "any" : "specific");
        setKeywordText(c.keywords.join(", "));
        setDmTriggerEnabled(c.dmTriggerEnabled ?? false);
        setPublicReplyEnabled(c.publicReplyEnabled);
        setPublicReplyMessages(
          c.publicReplyMessages?.length
            ? c.publicReplyMessages
            : c.publicReplyMessage
              ? [c.publicReplyMessage]
              : [""]
        );
        setOpeningDmEnabled(c.openingDmEnabled);
        setOpeningDmMessage(c.openingDmMessage ?? "");
        setOpeningDmButtonLabel(c.openingDmButtonLabel ?? "");
        setDmMessage(c.dmMessage);
        setLinkButtonLabel(c.linkButtonLabel ?? "Open link");
        setIsActive(c.isActive);
        const link = c.trackedLinks?.[0]?.destinationUrl ?? "";
        setTrackedDestinationUrl(link);
        setLinkOpen(Boolean(link));
        const secondLink = c.trackedLinks?.[1];
        setSecondaryDestinationUrl(secondLink?.destinationUrl ?? "");
        setSecondaryButtonLabel(secondLink?.label ?? "Open link");
        setSecondLinkOpen(Boolean(secondLink?.destinationUrl));
        setRequireFollow(c.requireFollow ?? false);
        setFollowPromptMessage(c.followPromptMessage ?? "");
        setFollowPromptButtonLabel(
          c.followPromptButtonLabel ?? "i'm following"
        );
        setFollowUpEnabled(c.followUpEnabled ?? false);
        setFollowUpMessage(c.followUpMessage ?? "");
        setFollowUpDelayMinutes(c.followUpDelayMinutes ?? 0);
        setCollectEmail(c.collectEmail ?? false);
        setEmailPromptMessage(c.emailPromptMessage ?? "");
        setEmailDelivery(c.emailDelivery ?? "DM");
        setEmailSubject(c.emailSubject ?? "");
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [mode, campaignId]);

  // Editing a post campaign: show the post's thumbnail and caption on the
  // "Post selected" card. Uses the picker's cached library when available.
  useEffect(() => {
    if (!postId || postThumb || !selectedAccountId) return;
    let cancelled = false;
    type CachedPost = {
      id: string;
      caption?: string;
      media_url?: string;
      thumbnail_url?: string;
    };
    const apply = (posts: CachedPost[]) => {
      const post = posts.find((p) => p.id === postId);
      if (!post || cancelled) return;
      setPostThumb(post.thumbnail_url ?? post.media_url ?? null);
      setPostCaption(post.caption ?? "");
    };
    const cacheKey = `ig-posts:${selectedAccountId}`;
    const cached = readCache<CachedPost[]>(cacheKey, 60 * 60 * 1000);
    if (cached.data) {
      apply(cached.data);
      return;
    }
    const params = new URLSearchParams({
      instagramAccountId: selectedAccountId,
      all: "true",
    });
    fetch(`/api/instagram/posts?${params}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) return;
        writeCache(cacheKey, d.data);
        apply(d.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [postId, postThumb, selectedAccountId]);

  // Track which posts on the selected account are already assigned to an
  // automation, so the picker can highlight them. The campaign being edited is
  // excluded — its own post should read as selected, not "taken".
  useEffect(() => {
    if (!selectedAccountId) return;
    let cancelled = false;
    fetch("/api/automations", { cache: "no-store" })
      .then((r) => r.json())
      .then((payload) => {
        if (cancelled || !payload.success) return;
        const map: Record<string, string> = {};
        for (const a of payload.data as LoadedCampaign[]) {
          if (!a.postId) continue;
          if (a.instagramAccountId !== selectedAccountId) continue;
          if (mode === "edit" && a.id === campaignId) continue;
          map[a.postId] = a.name;
        }
        setUsedPosts(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedAccountId, mode, campaignId]);

  // Prefill the editable fields from one queued import row. The reel is left
  // unset so the user picks it per row.
  function prefillFromRow(row: ImportRow) {
    setName(row.name ?? "");
    setTriggerScope("specific");
    setPostId(null);
    setPostUrl(null);
    setPostThumb(null);
    setPostCaption("");
    setMatchMode("specific");
    setKeywordText((row.keywords ?? []).join(", "));
    setDmMessage(row.dmMessage ?? "");
    setPublicReplyEnabled(Boolean(row.publicReply));
    setPublicReplyMessages(row.publicReply ? [row.publicReply] : [""]);
    const hasOpening = Boolean(row.openingDmMessage);
    setOpeningDmEnabled(hasOpening);
    setOpeningDmMessage(row.openingDmMessage ?? "");
    setOpeningDmButtonLabel(
      row.openingDmButtonLabel || (hasOpening ? "Send link" : "")
    );
    const link = row.trackedUrl ?? "";
    setTrackedDestinationUrl(link);
    setLinkOpen(Boolean(link));
    setError(null);
  }

  // Pick up a staged CSV import (new mode only) and prefill the first row.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (mode !== "new") return;
    try {
      const raw = window.localStorage.getItem(IMPORT_QUEUE_KEY);
      const acct = window.localStorage.getItem(IMPORT_ACCOUNT_KEY);
      if (!raw) return;
      const queue = JSON.parse(raw) as ImportRow[];
      if (!Array.isArray(queue) || queue.length === 0) return;
      setImportQueue(queue);
      setImportTotal(queue.length);
      if (acct) setSelectedAccountId(acct);
      prefillFromRow(queue[0]);
    } catch {
      // ignore a malformed queue
    }
  }, [mode]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const username =
    accounts.find((a) => a.id === selectedAccountId)?.username ?? "yourbrand";
  const isStory = triggerScope === "story";
  const isCollectOnly = isStory && collectOnly;

  function handlePostSelect(
    id: string,
    url?: string,
    thumb?: string,
    caption?: string
  ) {
    setPostId(id);
    setPostUrl(url ?? null);
    setPostThumb(thumb ?? null);
    setPostCaption(caption ?? "");
  }

  function ensureLinkToken() {
    setDmMessage((cur) => (cur.includes("{link}") ? cur : `${cur.trim()} {link}`.trim()));
  }

  async function handleSubmit(activeValue: boolean) {
    setError(null);

    if (!selectedAccountId) return setError("Connect an Instagram account first.");
    if (triggerScope === "specific" && !postId)
      return setError("Pick a post or reel to trigger the campaign.");
    if (triggerScope === "story" && storyIds.length === 0)
      return setError("Pick at least one story to trigger the campaign.");
    if (matchMode === "specific" && keywords.length === 0)
      return setError("Add at least one keyword, or switch to any word.");
    if (!isCollectOnly && !dmMessage.trim())
      return setError("Add the DM with the link.");
    if (
      !isStory &&
      openingDmEnabled &&
      (!openingDmMessage.trim() || !openingDmButtonLabel.trim())
    )
      return setError("Your opening DM needs a message and a button label.");

    setSaving(true);

    const payload = {
      name: name.trim() || `Campaign for @${username}`,
      instagramAccountId: selectedAccountId,
      postId: triggerScope === "specific" ? postId : null,
      postUrl: triggerScope === "specific" ? postUrl : null,
      matchAnyPost: triggerScope === "any",
      pendingNextReel: triggerScope === "next",
      storyIds: triggerScope === "story" ? storyIds : [],
      matchAnyWord: matchMode === "any",
      keywords: matchMode === "any" ? [] : keywords,
      dmTriggerEnabled,
      dmMessage,
      // A story reply opens the conversation itself, and there's no comment
      // to answer publicly, so neither step applies to story campaigns.
      openingDmEnabled: isStory ? false : openingDmEnabled,
      openingDmMessage: !isStory && openingDmEnabled ? openingDmMessage : null,
      openingDmButtonLabel:
        !isStory && openingDmEnabled ? openingDmButtonLabel : null,
      publicReplyEnabled: isStory ? false : publicReplyEnabled,
      publicReplyMessages:
        !isStory && publicReplyEnabled
          ? publicReplyMessages.map((m) => m.trim()).filter(Boolean)
          : [],
      trackedDestinationUrl: trackedDestinationUrl.trim() || "",
      linkButtonLabel: linkButtonLabel.trim() || "Open link",
      secondaryDestinationUrl: secondaryDestinationUrl.trim() || "",
      secondaryButtonLabel: secondaryButtonLabel.trim() || "Open link",
      requireFollow,
      followPromptMessage: requireFollow ? followPromptMessage.trim() : "",
      followPromptButtonLabel: requireFollow
        ? followPromptButtonLabel.trim() || "i'm following"
        : "",
      followUpEnabled,
      followUpMessage: followUpEnabled ? followUpMessage.trim() : "",
      followUpDelayMinutes: followUpEnabled ? followUpDelayMinutes : 0,
      collectEmail,
      emailPromptMessage: collectEmail ? emailPromptMessage.trim() : "",
      emailDelivery: collectEmail ? emailDelivery : "DM",
      emailSubject: collectEmail ? emailSubject.trim() : "",
      isActive: activeValue,
      collectOnly: isCollectOnly,
      // Collect-only sends nothing; the server turns every messaging option
      // off. Leave the links untouched so switching back keeps them.
      ...(isCollectOnly
        ? {
            dmTriggerEnabled: false,
            trackedDestinationUrl: undefined,
            secondaryDestinationUrl: undefined,
          }
        : {}),
    };

    try {
      const res =
        mode === "new"
          ? await fetch("/api/automations", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            })
          : await fetch(`/api/automations?id=${campaignId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
      const data = await res.json();
      if (data.success) {
        // The post we just assigned is now in use. Reflect it immediately so
        // the picker flags it on the next imported row — the fetch that builds
        // this map doesn't re-run while the builder stays mounted through the
        // import queue.
        if (triggerScope === "specific" && postId) {
          const assignedPostId = postId;
          setUsedPosts((prev) => ({ ...prev, [assignedPostId]: payload.name }));
        }
        // Importing: advance to the next queued row instead of leaving.
        if (importQueue && importQueue.length > 1) {
          const remaining = importQueue.slice(1);
          try {
            window.localStorage.setItem(
              IMPORT_QUEUE_KEY,
              JSON.stringify(remaining)
            );
          } catch {
            // ignore
          }
          setImportQueue(remaining);
          prefillFromRow(remaining[0]);
          setSaving(false);
          scrollToTop();
          return;
        }
        if (importQueue) {
          try {
            window.localStorage.removeItem(IMPORT_QUEUE_KEY);
            window.localStorage.removeItem(IMPORT_ACCOUNT_KEY);
          } catch {
            // ignore
          }
        }
        // refresh() busts the router cache so the list reflects the save
        // instead of landing on a stale (empty) campaigns page.
        router.push("/campaigns");
        router.refresh();
      } else {
        // Surface the specific field that failed validation instead of a
        // generic "Invalid input".
        const fieldErrors = data.details?.fieldErrors as
          | Record<string, string[]>
          | undefined;
        const firstField = fieldErrors && Object.keys(fieldErrors)[0];
        setError(
          firstField
            ? `${firstField}: ${fieldErrors[firstField][0]}`
            : data.error ?? "Failed to save campaign"
        );
        scrollToTop();
      }
    } catch {
      setError("Failed to save campaign");
    } finally {
      setSaving(false);
    }
  }

  // Skip the current imported row without saving a campaign for it, advancing
  // to the next one (or finishing the import if it was the last).
  function skipRow() {
    if (!importQueue) return;
    setError(null);
    if (importQueue.length > 1) {
      const remaining = importQueue.slice(1);
      try {
        window.localStorage.setItem(IMPORT_QUEUE_KEY, JSON.stringify(remaining));
      } catch {
        // ignore
      }
      setImportQueue(remaining);
      prefillFromRow(remaining[0]);
      scrollToTop();
      return;
    }
    // Last row skipped — finish the import.
    try {
      window.localStorage.removeItem(IMPORT_QUEUE_KEY);
      window.localStorage.removeItem(IMPORT_ACCOUNT_KEY);
    } catch {
      // ignore
    }
    router.push("/campaigns");
    router.refresh();
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-24" />
        <div className="skeleton h-64" />
        <div className="skeleton h-48" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-muted">Campaign not found.</p>
        <button
          type="button"
          onClick={() => router.push("/campaigns")}
          className="btn btn-secondary mt-4"
        >
          Back to campaigns
        </button>
      </div>
    );
  }

  const saveLabel = saving
    ? "Saving…"
    : mode === "new"
      ? "Go live"
      : "Save changes";
  const anyPreviewProps = {
    tab: previewTab,
    onTabChange: setPreviewTab,
    username,
    avatarUrl,
    postThumb,
    caption: postCaption,
    sampleComment: keywords[0] ?? "",
    dmTriggerEnabled,
    storyMode: isStory,
    publicReplyEnabled,
    publicReplyMessage: publicReplyMessages.find((m) => m.trim()) ?? "",
    openingDmEnabled,
    openingDmMessage,
    openingDmButtonLabel,
    revealMessage: dmMessage,
    hasLink: Boolean(trackedDestinationUrl.trim()),
    linkButtonLabel: linkButtonLabel || "Open link",
    linkUrl: trackedDestinationUrl.trim() || undefined,
    hasSecondLink: secondLinkOpen && Boolean(secondaryDestinationUrl.trim()),
    secondLinkButtonLabel: secondaryButtonLabel || "Open link",
    requireFollow,
    followPromptMessage,
    followPromptButtonLabel: followPromptButtonLabel || "i'm following",
    followUpEnabled,
    followUpMessage,
    followUpDelayMinutes,
    collectEmail,
    emailPromptMessage: emailPromptMessage || DEFAULT_EMAIL_PROMPT,
    emailDelivery,
  };

  return (
    <div className="pb-24 lg:pb-0">
      {importQueue && (
        <div className="mb-5 rounded-2xl border border-accent/30 bg-accent-soft/60 px-4 py-3 text-sm">
          <span className="font-semibold text-foreground">
            Importing {importTotal - importQueue.length + 1} of {importTotal}.
          </span>{" "}
          <span className="text-muted">
            Fields are prefilled from your CSV. Pick the post, edit anything, and
            save to load the next one, or skip this one.
          </span>
        </div>
      )}

      {/* Header: status + actions. On phones the main action lives in the
          bottom bar, so only the secondary ones show here. */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {mode === "edit" ? (
            <span className={`chip ${isActive ? "chip-success" : ""}`}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-success" : "bg-muted"}`}
              />
              {isActive ? "Live" : "Paused"}
            </span>
          ) : (
            <span className="text-sm text-muted">
              Set it up, preview it, then go live.
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {importQueue && (
            <button
              type="button"
              onClick={skipRow}
              disabled={saving}
              className="btn btn-ghost btn-sm"
            >
              {importQueue.length > 1 ? "Skip" : "Skip & finish"}
            </button>
          )}
          {mode === "edit" && (
            <button
              type="button"
              onClick={() => handleSubmit(!isActive)}
              disabled={saving}
              className="btn btn-secondary btn-sm"
            >
              {isActive ? (
                <>
                  <PauseIcon className="h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <PlayIcon className="h-3.5 w-3.5" /> Go live
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSubmit(mode === "new" ? true : isActive)}
            disabled={saving}
            className="btn btn-primary hidden lg:inline-flex"
          >
            {saveLabel}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-error/30 bg-error-soft px-4 py-3 text-sm text-error"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        {/* Left: the steps */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          <section className="card space-y-3 p-4 sm:p-6">
            <Field label="Campaign name" hint="Only you see this.">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Free guide giveaway"
                className="input"
                maxLength={100}
              />
            </Field>
            {accounts.length > 1 && (
              <AccountSelect
                accounts={accounts}
                value={selectedAccountId}
                onChange={(id) => {
                  setSelectedAccountId(id);
                  setPostId(null);
                  setPostUrl(null);
                  setPostThumb(null);
                  setStoryIds([]);
                }}
                includeAll={false}
                label="Instagram account"
              />
            )}
          </section>

          <StepCard step={1} title="What starts it" description="Pick where people engage.">
            <div role="radiogroup" className="space-y-2">
              <OptionCard
                checked={triggerScope === "specific"}
                onSelect={() => setTriggerScope("specific")}
                icon={<ImageIcon className="h-[18px] w-[18px]" />}
                title="A comment on a specific post"
                description="Pick a post or reel."
              />
              {triggerScope === "specific" && (
                <button
                  type="button"
                  onClick={() => setPostSheetOpen(true)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-border-hover bg-surface-sunken p-3 text-left hover:border-accent"
                >
                  {postThumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={postThumb}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-surface text-muted">
                      <ImageIcon />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {postId ? "Post selected" : "Choose a post"}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {postId
                        ? postCaption || postUrl || "Tap to change"
                        : "Tap to browse your posts and reels"}
                    </span>
                  </span>
                  <span className="btn btn-secondary btn-sm pointer-events-none">
                    {postId ? "Change" : "Browse"}
                  </span>
                </button>
              )}
              <OptionCard
                checked={triggerScope === "any"}
                onSelect={() => setTriggerScope("any")}
                icon={<ZapIcon className="h-[18px] w-[18px]" />}
                title="A comment on any post"
                description="Every post and reel, past and future."
              />
              <OptionCard
                checked={triggerScope === "next"}
                onSelect={() => setTriggerScope("next")}
                icon={<SparklesIcon className="h-[18px] w-[18px]" />}
                title="A comment on your next post"
                description="Attaches itself to the next reel you publish."
              />
              <OptionCard
                checked={triggerScope === "story"}
                onSelect={() => setTriggerScope("story")}
                icon={<StoryIcon className="h-[18px] w-[18px]" />}
                title="A reply to a story"
                description="Pick one or more live stories."
              />
              {triggerScope === "story" && (
                <button
                  type="button"
                  onClick={() => setStorySheetOpen(true)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-border-hover bg-surface-sunken p-3 text-left hover:border-accent"
                >
                  <span className="grid h-14 w-10 shrink-0 place-items-center rounded-lg bg-surface text-muted">
                    <StoryIcon />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {storyIds.length > 0
                        ? `${storyIds.length} ${storyIds.length === 1 ? "story" : "stories"} selected`
                        : "Choose stories"}
                    </span>
                    <span className="block text-xs text-muted">
                      Only live stories (last 24 hours) can be picked.
                    </span>
                  </span>
                  <span className="btn btn-secondary btn-sm pointer-events-none">
                    {storyIds.length > 0 ? "Change" : "Browse"}
                  </span>
                </button>
              )}
              {triggerScope === "story" && (
                <SwitchRow
                  on={collectOnly}
                  onToggle={() => setCollectOnly(!collectOnly)}
                  title="Collect replies only"
                  description="Save who replied and what they said. Nothing is sent to them: no DM, email question or follow-up."
                />
              )}
            </div>
          </StepCard>

          <StepCard
            step={2}
            title={isStory ? "Which replies" : "Which comments"}
            description="Match a keyword, or respond to everything."
          >
            <div className="segmented w-full sm:w-auto">
              <button
                type="button"
                aria-pressed={matchMode === "specific"}
                onClick={() => setMatchMode("specific")}
                className="flex-1 sm:flex-none"
              >
                Specific words
              </button>
              <button
                type="button"
                aria-pressed={matchMode === "any"}
                onClick={() => setMatchMode("any")}
                className="flex-1 sm:flex-none"
              >
                Any word
              </button>
            </div>
            {matchMode === "specific" && (
              <Field label="Keywords" hint="Separate words with commas, e.g. LINK, GUIDE">
                <input
                  value={keywordText}
                  onChange={(e) => setKeywordText(e.target.value)}
                  placeholder="LINK, GUIDE"
                  autoCapitalize="characters"
                  className="input"
                />
              </Field>
            )}
            {matchMode === "specific" && keywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {keywords.map((k) => (
                  <span key={k} className="chip chip-accent">
                    {k}
                  </span>
                ))}
              </div>
            )}
            {!isCollectOnly && (
            <SwitchRow
              on={dmTriggerEnabled}
              onToggle={() => setDmTriggerEnabled(!dmTriggerEnabled)}
              title={`Also reply when someone DMs ${matchMode === "any" ? "anything" : "these words"}`}
              description={
                matchMode === "any"
                  ? "Every DM to this account gets the reply. Use with care."
                  : "No comment needed: a DM with a keyword gets the same reply."
              }
            />
            )}
            {!isStory && (
              <SwitchRow
                on={publicReplyEnabled}
                onToggle={() => setPublicReplyEnabled(!publicReplyEnabled)}
                title="Reply publicly under their comment"
                description="One reply is picked at random each time so they don't look identical."
              >
                {publicReplyMessages.map((msg, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={msg}
                      onChange={(e) =>
                        setPublicReplyMessages((prev) =>
                          prev.map((m, idx) => (idx === i ? e.target.value : m))
                        )
                      }
                      placeholder="Sent you a DM! 📩"
                      maxLength={1000}
                      className="input"
                    />
                    {publicReplyMessages.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPublicReplyMessages((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-error-soft hover:text-error"
                        aria-label="Remove reply"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                {publicReplyMessages.length < 10 && (
                  <button
                    type="button"
                    onClick={() => setPublicReplyMessages((prev) => [...prev, ""])}
                    className="btn btn-ghost btn-sm -ml-2 text-accent"
                  >
                    <PlusIcon className="h-4 w-4" /> Add another reply
                  </button>
                )}
              </SwitchRow>
            )}
          </StepCard>

          {isCollectOnly ? (
            <section className="card space-y-2 p-4 sm:p-6">
              <h2 className="text-base font-semibold tracking-tight">
                Nothing gets sent
              </h2>
              <p className="text-sm text-muted">
                Each reply to the selected stories is saved under Logs as{" "}
                <span className="font-semibold text-foreground">Collected</span>, with
                their username and what they said. It doesn&apos;t use your DM quota and
                doesn&apos;t trigger your other keyword campaigns.
              </p>
            </section>
          ) : (
          <>
          <StepCard
            step={3}
            title="Before the link"
            description="Optional steps they go through first, in this order."
          >
            {!isStory && (
              <SwitchRow
                on={openingDmEnabled}
                onToggle={() => setOpeningDmEnabled(!openingDmEnabled)}
                title="Send an opening DM with a button"
                description="They tap the button to get the next step."
              >
                <Field label="Message">
                  <textarea
                    value={openingDmMessage}
                    onChange={(e) => setOpeningDmMessage(e.target.value)}
                    placeholder="Hey there! I'm so happy you're here 😊"
                    rows={3}
                    className="input"
                    maxLength={1000}
                  />
                </Field>
                <Field label="Button label">
                  <input
                    value={openingDmButtonLabel}
                    onChange={(e) => setOpeningDmButtonLabel(e.target.value)}
                    placeholder="Send me the link"
                    className="input"
                    maxLength={64}
                  />
                </Field>
              </SwitchRow>
            )}
            <SwitchRow
              on={requireFollow}
              onToggle={() => setRequireFollow(!requireFollow)}
              title="Require a follow"
              description="The link is sent once Instagram confirms they follow you."
            >
              <Field label="Message">
                <textarea
                  value={followPromptMessage}
                  onChange={(e) => setFollowPromptMessage(e.target.value)}
                  placeholder="Follow me and tap the button below to grab your link 💛"
                  rows={3}
                  className="input"
                  maxLength={1000}
                />
              </Field>
              <Field
                label="Button label"
                hint="If the follow can't be verified, the link is sent anyway."
              >
                <input
                  value={followPromptButtonLabel}
                  onChange={(e) => setFollowPromptButtonLabel(e.target.value)}
                  placeholder="i'm following"
                  className="input"
                  maxLength={20}
                />
              </Field>
            </SwitchRow>
            <SwitchRow
              on={collectEmail}
              onToggle={() => setCollectEmail(!collectEmail)}
              title="Ask for their email"
              description="They reply with their email in the chat; it's saved under Emails."
            >
              <Field label="Question">
                <textarea
                  value={emailPromptMessage}
                  onChange={(e) => setEmailPromptMessage(e.target.value)}
                  placeholder={DEFAULT_EMAIL_PROMPT}
                  rows={3}
                  className="input"
                  maxLength={1000}
                />
              </Field>
              <div className="space-y-1.5">
                <span className="label">Then send the link</span>
                <div className="segmented w-full">
                  {(
                    [
                      ["DM", "In the DM"],
                      ["EMAIL", "By email"],
                      ["BOTH", "Both"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={emailDelivery === value}
                      onClick={() => setEmailDelivery(value)}
                      className="flex-1"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {emailDelivery !== "DM" && (
                <Field
                  label="Email subject"
                  hint="The email uses your link message below. If it can't be sent, they get the link in the DM instead."
                >
                  <input
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Here's your free guide"
                    maxLength={150}
                    className="input"
                  />
                </Field>
              )}
            </SwitchRow>
          </StepCard>

          <StepCard step={4} title="The link DM" description="What they came for.">
            <Field
              label="Message"
              hint={
                <>
                  <code className="font-mono text-foreground">{"{link}"}</code> inserts
                  the tracked link,{" "}
                  <code className="font-mono text-foreground">{"{username}"}</code>{" "}
                  their name.
                </>
              }
            >
              <textarea
                value={dmMessage}
                onChange={(e) => setDmMessage(e.target.value)}
                placeholder="Here's the guide you asked for {username} 🎉"
                rows={4}
                className="input"
                maxLength={1000}
              />
            </Field>
            {linkOpen ? (
              <div className="space-y-3 rounded-2xl bg-surface-sunken p-3 sm:p-4">
                <Field label="Link">
                  <input
                    value={trackedDestinationUrl}
                    onChange={(e) => setTrackedDestinationUrl(e.target.value)}
                    onBlur={ensureLinkToken}
                    placeholder="https://yourlink.com/offer"
                    inputMode="url"
                    autoCapitalize="none"
                    className="input"
                  />
                </Field>
                <Field label="Button label">
                  <input
                    value={linkButtonLabel}
                    onChange={(e) => setLinkButtonLabel(e.target.value)}
                    placeholder="Open link"
                    maxLength={20}
                    className="input"
                  />
                </Field>
                {secondLinkOpen ? (
                  <div className="space-y-3 border-t border-border pt-3">
                    <Field label="Second link">
                      <input
                        value={secondaryDestinationUrl}
                        onChange={(e) => setSecondaryDestinationUrl(e.target.value)}
                        placeholder="https://yourlink.com/second"
                        inputMode="url"
                        autoCapitalize="none"
                        className="input"
                      />
                    </Field>
                    <Field label="Second button label">
                      <input
                        value={secondaryButtonLabel}
                        onChange={(e) => setSecondaryButtonLabel(e.target.value)}
                        placeholder="Open link"
                        maxLength={20}
                        className="input"
                      />
                    </Field>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSecondLinkOpen(true)}
                    className="btn btn-ghost btn-sm -ml-2 text-accent"
                  >
                    <PlusIcon className="h-4 w-4" /> Add a second link
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLinkOpen(true)}
                className="btn btn-secondary w-full"
              >
                <LinkIcon className="h-4 w-4" /> Add a link
              </button>
            )}
          </StepCard>

          <StepCard step={5} title="After the link" description="Optional.">
            <SwitchRow
              on={followUpEnabled}
              onToggle={() => setFollowUpEnabled(!followUpEnabled)}
              title="Send a thank-you follow-up"
              description="A short message a little after the link."
            >
              <Field label="Message">
                <textarea
                  value={followUpMessage}
                  onChange={(e) => setFollowUpMessage(e.target.value)}
                  placeholder="Thanks for following, I appreciate the support 🙌"
                  rows={3}
                  className="input"
                  maxLength={1000}
                />
              </Field>
              <Field
                label="Delay (minutes)"
                hint={`${
                  followUpDelayMinutes > 0
                    ? `Sent ${followUpDelayMinutes} min after the link.`
                    : "Sent right after the link."
                } Max 24 hours, Instagram's messaging window.`}
              >
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1440}
                  value={followUpDelayMinutes}
                  onChange={(e) =>
                    setFollowUpDelayMinutes(
                      Math.max(0, Math.min(1440, Math.floor(Number(e.target.value) || 0)))
                    )
                  }
                  className="input max-w-[8rem]"
                />
              </Field>
            </SwitchRow>
          </StepCard>
          </>
          )}
        </div>

        {/* Right: live preview (desktop). Phones open it in a sheet. */}
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
              <EyeIcon className="h-4 w-4" /> Live preview
            </p>
            {isCollectOnly ? <CollectOnlyPreview /> : <CampaignPreview {...anyPreviewProps} />}
          </div>
        </aside>
      </div>

      {/* Phone action bar. The tab bar is hidden on this screen, so this sits
          at the very bottom, in thumb reach. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 px-4 pt-3 backdrop-blur-xl pb-safe lg:hidden">
        <div className="mx-auto flex max-w-xl gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="btn btn-secondary btn-lg flex-1"
          >
            <EyeIcon className="h-4 w-4" /> Preview
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(mode === "new" ? true : isActive)}
            disabled={saving}
            className="btn btn-primary btn-lg flex-[1.4]"
          >
            {saveLabel}
          </button>
        </div>
      </div>

      <Sheet
        open={postSheetOpen}
        onClose={() => setPostSheetOpen(false)}
        title="Choose a post"
        description="Tap a post or reel to use it."
        size="lg"
      >
        <PostPicker
          selectedPostId={postId}
          instagramAccountId={selectedAccountId}
          usedPostIds={usedPosts}
          onSelect={(id, url, thumb, caption) => {
            handlePostSelect(id, url, thumb, caption);
            setPostSheetOpen(false);
          }}
        />
      </Sheet>

      <Sheet
        open={storySheetOpen}
        onClose={() => setStorySheetOpen(false)}
        title="Choose stories"
        description="Replies to any selected story trigger this campaign."
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setStorySheetOpen(false)}
            className="btn btn-primary btn-lg w-full"
          >
            Done{storyIds.length > 0 ? ` · ${storyIds.length} selected` : ""}
          </button>
        }
      >
        <StoryPicker
          selectedIds={storyIds}
          instagramAccountId={selectedAccountId}
          onChange={setStoryIds}
        />
      </Sheet>

      <Sheet
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Preview"
        description="How it looks on Instagram."
      >
        <div className="flex justify-center pb-2">
          {isCollectOnly ? <CollectOnlyPreview /> : <CampaignPreview {...anyPreviewProps} />}
        </div>
      </Sheet>
    </div>
  );
}
