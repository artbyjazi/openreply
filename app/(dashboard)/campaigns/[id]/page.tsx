"use client";

/**
 * Campaign Detail
 *
 * Clicking a campaign opens this read-only view: a header with Edit and the
 * Live switch, Insights / Preview tabs, and the automation laid out as a
 * vertical flow of steps. On large screens the flow sits in a left column;
 * on phones it follows the stats so the numbers come first.
 */

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import CampaignPreview, { type PreviewTab } from "@/components/campaign-preview";
import { EmptyState } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import {
  CopyIcon,
  EditIcon,
  ImageIcon,
  LinkIcon,
  MailIcon,
  MessageIcon,
  RefreshIcon,
  SearchIcon,
  StoryIcon,
  UserIcon,
  ZapIcon,
} from "@/components/ui/icons";

interface Campaign {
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
  emailDelivery: "DM" | "EMAIL" | "BOTH";
  emailSubject: string | null;
  publicReplyEnabled: boolean;
  publicReplyMessage: string | null;
  publicReplyMessages: string[];
  isActive: boolean;
  instagramAccountId: string;
  instagramAccount: { username: string };
  trackedLinks?: {
    destinationUrl: string;
    label?: string | null;
    trackedUrl?: string;
  }[];
  analytics: {
    sent: number;
    skipped: number;
    failed: number;
    collected?: number;
    clicks: number;
    ctr: number;
  };
}

type Tab = "insights" | "preview";

export default function CampaignDetailPage() {
  const toast = useToast();
  const { id } = useParams<{ id: string }>();

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [postThumb, setPostThumb] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("insights");
  const [previewTab, setPreviewTab] = useState<PreviewTab>("dm");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/automations", { cache: "no-store" })
      .then((r) => r.json())
      .then((payload) => {
        if (!payload.success) return setNotFound(true);
        const found = (payload.data as Campaign[]).find((c) => c.id === id);
        if (!found) return setNotFound(true);
        setCampaign(found);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!campaign) return;
    const acct = campaign.instagramAccountId;
    fetch(`/api/instagram/profile?instagramAccountId=${acct}`)
      .then((r) => r.json())
      .then((d) =>
        setAvatarUrl(d.success ? d.data.profilePictureUrl ?? null : null)
      )
      .catch(() => setAvatarUrl(null));

    if (campaign.postId) {
      fetch(`/api/instagram/posts?instagramAccountId=${acct}&limit=50`)
        .then((r) => r.json())
        .then((payload) => {
          if (!payload.success) return;
          const hit = (
            payload.data as {
              id: string;
              thumbnail_url?: string;
              media_url?: string;
            }[]
          ).find((p) => p.id === campaign.postId);
          setPostThumb(hit?.thumbnail_url ?? hit?.media_url ?? null);
        })
        .catch(() => setPostThumb(null));
    }
  }, [campaign]);

  async function toggleActive() {
    if (!campaign || busy) return;
    setBusy(true);
    try {
      await fetch(`/api/automations?id=${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !campaign.isActive }),
      });
      setCampaign({ ...campaign, isActive: !campaign.isActive });
      toast(campaign.isActive ? "Campaign paused" : "Campaign is live");
    } catch {
      toast("Could not update the campaign", "error");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Could not copy the link", "error");
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading campaign">
        <div className="card p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="skeleton h-14 w-14 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-5 w-1/2" />
              <div className="skeleton h-4 w-1/4" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:hidden">
            <div className="skeleton h-11 rounded-xl" />
            <div className="skeleton h-11 rounded-xl" />
          </div>
        </div>
        <div className="skeleton h-11 w-48 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="skeleton h-20 rounded-2xl" />
          ))}
        </div>
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    );
  }
  if (notFound || !campaign) {
    return (
      <EmptyState
        icon={<SearchIcon />}
        title="Campaign not found"
        description="It may have been deleted, or it belongs to another account."
        action={
          <Link href="/campaigns" className="btn btn-secondary min-h-11">
            Back to campaigns
          </Link>
        }
      />
    );
  }

  const publicReplies =
    campaign.publicReplyMessages && campaign.publicReplyMessages.length > 0
      ? campaign.publicReplyMessages
      : campaign.publicReplyMessage
        ? [campaign.publicReplyMessage]
        : [];
  const hasLink = Boolean(campaign.trackedLinks?.[0]?.destinationUrl);
  const hasSecondLink = Boolean(campaign.trackedLinks?.[1]?.destinationUrl);

  const storyCount = campaign.storyIds?.length ?? 0;
  const isStory = storyCount > 0;
  const trigger = isStory
    ? `Replies to ${storyCount} selected ${storyCount === 1 ? "story" : "stories"}`
    : campaign.matchAnyPost
      ? "Any post or reel"
      : campaign.pendingNextReel
        ? "Your next reel"
        : "A specific post or reel";

  const collectOnly = Boolean(campaign.collectOnly);
  const metrics = collectOnly
    ? [{ label: "Collected", value: campaign.analytics.collected ?? 0, tone: "" }]
    : [
    { label: "Sends", value: campaign.analytics.sent, tone: "" },
    { label: "Clicks", value: campaign.analytics.clicks, tone: "" },
    { label: "CTR", value: `${campaign.analytics.ctr}%`, tone: "" },
    {
      label: "Failed",
      value: campaign.analytics.failed,
      tone: campaign.analytics.failed > 0 ? "text-error" : "",
    },
      ];

  const thumbTile = (
    <div className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface-sunken text-muted sm:h-16 sm:w-16">
      {postThumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={postThumb} alt="" className="h-full w-full object-cover" />
      ) : isStory ? (
        <StoryIcon />
      ) : campaign.matchAnyPost || campaign.pendingNextReel ? (
        <ZapIcon />
      ) : (
        <ImageIcon />
      )}
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header: name, status, primary actions */}
      <div className="card p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
            {thumbTile}
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                {campaign.name}
              </h2>
              <div className="mt-1 flex min-w-0 items-center gap-2">
                <span className={`chip ${campaign.isActive ? "chip-success" : ""}`}>
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      campaign.isActive ? "bg-success" : "bg-muted"
                    }`}
                  />
                  {campaign.isActive ? "Live" : "Paused"}
                </span>
                <span className="truncate text-xs text-muted">
                  @{campaign.instagramAccount.username}
                </span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={campaign.isActive}
              aria-label="Campaign live"
              onClick={toggleActive}
              disabled={busy}
              className="btn btn-secondary min-h-11 justify-between gap-3"
            >
              <span>{campaign.isActive ? "Live" : "Paused"}</span>
              <span
                aria-hidden
                className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${
                  campaign.isActive ? "bg-success" : "bg-border-hover"
                }`}
              >
                <span
                  className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    campaign.isActive ? "translate-x-5" : "translate-x-1"
                  }`}
                />
              </span>
            </button>
            <Link
              href={`/campaigns/${campaign.id}/edit`}
              className="btn btn-primary min-h-11"
            >
              <EditIcon className="h-4 w-4" />
              Edit
            </Link>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start">
        {/* Flow: after the stats on phones, a left column on desktop. */}
        <section
          aria-labelledby="flow-title"
          className={`order-2 lg:order-1 ${tab === "preview" ? "hidden lg:block" : ""}`}
        >
          <h3
            id="flow-title"
            className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted"
          >
            How it works
          </h3>
          <ol className="card p-4 sm:p-5">
            <Step
              icon={isStory ? <StoryIcon className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
              title={isStory ? "When someone replies to" : "When someone comments on"}
            >
              <div className="flex items-center gap-3">
                {postThumb && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={postThumb}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                  />
                )}
                <span className="text-sm text-foreground">{trigger}</span>
              </div>
            </Step>

            <Step
              icon={<SearchIcon className="h-4 w-4" />}
              title={isStory ? "And their reply has" : "And the comment has"}
            >
              <div className="flex flex-wrap gap-1.5">
                {campaign.matchAnyWord ? (
                  <span className="chip chip-accent">
                    {isStory ? "Any reply" : "Any comment"}
                  </span>
                ) : campaign.keywords.length > 0 ? (
                  campaign.keywords.map((kw) => (
                    <span key={kw} className="chip chip-accent max-w-full">
                      <span className="min-w-0 truncate">{kw}</span>
                    </span>
                  ))
                ) : (
                  <span className="chip">No keywords</span>
                )}
              </div>
              {campaign.dmTriggerEnabled && (
                <p className="hint">
                  Also replies when someone DMs{" "}
                  {campaign.matchAnyWord ? "anything" : "these words"}.
                </p>
              )}
              {publicReplies.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="hint">Public reply under the post</p>
                  {publicReplies.map((m, i) => (
                    <Bubble key={i}>{m}</Bubble>
                  ))}
                </div>
              )}
            </Step>

            {campaign.openingDmEnabled && (
              <Step icon={<MessageIcon className="h-4 w-4" />} title="They get an opening DM">
                <Bubble>{campaign.openingDmMessage || "Opening message"}</Bubble>
                <ButtonPill>{campaign.openingDmButtonLabel || "Button"}</ButtonPill>
              </Step>
            )}

            {campaign.requireFollow && (
              <Step icon={<UserIcon className="h-4 w-4" />} title="They must follow first">
                <Bubble>
                  {campaign.followPromptMessage ||
                    "quick favor before i send your link. i don't make any money from this, it's free. if you want to support me, just don't unfollow after, and star the repo on github if it helps you. tap the button once you're following and i'll send it over"}
                </Bubble>
                <ButtonPill>
                  {campaign.followPromptButtonLabel || "i'm following"}
                </ButtonPill>
              </Step>
            )}

            {campaign.collectEmail && (
              <Step icon={<MailIcon className="h-4 w-4" />} title="They're asked for their email">
                <Bubble>
                  {campaign.emailPromptMessage ||
                    "What's the best email to send it to? Just reply here with your email address 📩"}
                </Bubble>
                <p className="hint">
                  {campaign.emailDelivery === "EMAIL"
                    ? "Link is sent to their email"
                    : campaign.emailDelivery === "BOTH"
                      ? "Link is sent to their email and in the DM"
                      : "Link is sent in the DM"}
                </p>
              </Step>
            )}

            {collectOnly && (
              <Step icon={<UserIcon className="h-4 w-4" />} title="Their reply is saved">
                <p className="text-sm text-foreground">
                  Their username and what they said go to Logs as Collected. Nothing
                  is sent to them.
                </p>
              </Step>
            )}

            {!collectOnly && (
            <Step
              icon={<LinkIcon className="h-4 w-4" />}
              title={hasLink ? "Then they get the DM with your link" : "Then they get a DM"}
            >
              <Bubble>{campaign.dmMessage}</Bubble>
              {(hasLink || hasSecondLink) && (
                <div className="flex flex-wrap gap-2">
                  {hasLink && (
                    <ButtonPill>{campaign.linkButtonLabel || "Open link"}</ButtonPill>
                  )}
                  {hasSecondLink && (
                    <ButtonPill>
                      {campaign.trackedLinks?.[1]?.label || "Open link"}
                    </ButtonPill>
                  )}
                </div>
              )}
              {hasLink && (
                <div className="space-y-2 pt-1">
                  <p className="hint">The exact link sent</p>
                  {campaign.trackedLinks
                    ?.filter((link) => link.destinationUrl)
                    .map((link, i) => {
                      const sent = link.trackedUrl ?? link.destinationUrl;
                      return (
                        <div
                          key={i}
                          className="rounded-xl border border-border bg-surface-sunken p-1 pl-3"
                        >
                          <div className="flex items-center gap-2">
                            <p className="min-w-0 flex-1 select-all break-all py-1.5 font-mono text-xs text-foreground">
                              {sent}
                            </p>
                            <button
                              type="button"
                              onClick={() => void copyLink(sent)}
                              aria-label="Copy link"
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground"
                            >
                              <CopyIcon className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="pb-2 pr-2 text-xs text-muted">
                            {link.label ? `${link.label} · ` : ""}redirects to{" "}
                            <span className="break-all">{link.destinationUrl}</span>
                          </p>
                        </div>
                      );
                    })}
                </div>
              )}
            </Step>
            )}

            {campaign.followUpEnabled && campaign.followUpMessage && (
              <Step icon={<RefreshIcon className="h-4 w-4" />} title="Then a follow-up message">
                <Bubble>{campaign.followUpMessage}</Bubble>
                <p className="hint">
                  {campaign.followUpDelayMinutes && campaign.followUpDelayMinutes > 0
                    ? `Sent ${campaign.followUpDelayMinutes} min after the link.`
                    : "Sent right after the link."}
                </p>
              </Step>
            )}
          </ol>
        </section>

        {/* Tabs */}
        <div className="order-1 min-w-0 space-y-4 lg:order-2">
          <div className="segmented" role="group" aria-label="View">
            <button
              type="button"
              aria-pressed={tab === "insights"}
              onClick={() => setTab("insights")}
              className="min-h-10"
            >
              Insights
            </button>
            <button
              type="button"
              aria-pressed={tab === "preview"}
              onClick={() => setTab("preview")}
              className="min-h-10"
            >
              Preview
            </button>
          </div>

          {tab === "insights" && (
            <div className="space-y-3">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {metrics.map((m) => (
                  <div key={m.label} className="card p-4">
                    <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                      {m.label}
                    </dt>
                    <dd
                      className={`mt-1 text-2xl font-semibold tabular-nums ${
                        m.tone || "text-foreground"
                      }`}
                    >
                      {m.value}
                    </dd>
                  </div>
                ))}
              </dl>
              {campaign.analytics.skipped > 0 && (
                <p className="hint px-1">
                  {campaign.analytics.skipped} skipped (duplicates, rate or plan
                  limits).
                </p>
              )}
            </div>
          )}

          {tab === "preview" && collectOnly && (
            <div className="card p-5 text-sm text-muted">
              Collect-only: people who reply to the selected stories get nothing from
              OpenReply. Their username and reply are saved under Logs.
            </div>
          )}

          {tab === "preview" && !collectOnly && (
            <div className="flex justify-center rounded-2xl border border-border bg-surface-sunken px-2 py-6 sm:py-8">
              <CampaignPreview
                tab={previewTab}
                onTabChange={setPreviewTab}
                username={campaign.instagramAccount.username}
                avatarUrl={avatarUrl}
                postThumb={postThumb}
                caption=""
                sampleComment={campaign.matchAnyWord ? "nice!" : campaign.keywords[0] ?? "LINK"}
                dmTriggerEnabled={campaign.dmTriggerEnabled}
                storyMode={isStory}
                publicReplyEnabled={campaign.publicReplyEnabled}
                publicReplyMessage={publicReplies[0] ?? ""}
                openingDmEnabled={campaign.openingDmEnabled}
                openingDmMessage={campaign.openingDmMessage ?? ""}
                openingDmButtonLabel={campaign.openingDmButtonLabel ?? ""}
                revealMessage={campaign.dmMessage}
                hasLink={hasLink}
                linkButtonLabel={campaign.linkButtonLabel ?? "Open link"}
                linkUrl={
                  campaign.trackedLinks?.[0]?.trackedUrl ??
                  campaign.trackedLinks?.[0]?.destinationUrl
                }
                hasSecondLink={hasSecondLink}
                secondLinkButtonLabel={
                  campaign.trackedLinks?.[1]?.label ?? "Open link"
                }
                requireFollow={campaign.requireFollow}
                followPromptMessage={campaign.followPromptMessage ?? ""}
                followPromptButtonLabel={
                  campaign.followPromptButtonLabel ?? "i'm following"
                }
                followUpEnabled={campaign.followUpEnabled ?? false}
                followUpMessage={campaign.followUpMessage ?? ""}
                followUpDelayMinutes={campaign.followUpDelayMinutes ?? 0}
                collectEmail={campaign.collectEmail ?? false}
                emailPromptMessage={
                  campaign.emailPromptMessage ||
                  "What's the best email to send it to? Just reply here with your email address 📩"
                }
                emailDelivery={campaign.emailDelivery ?? "DM"}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** One step in the vertical flow, joined to the next by a line. */
function Step({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="relative flex gap-3 pb-6 last:pb-0 before:absolute before:bottom-0 before:left-4 before:top-9 before:w-px before:-translate-x-1/2 before:bg-border last:before:hidden">
      <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
        {icon}
      </span>
      <div className="min-w-0 flex-1 space-y-2 pt-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {children}
      </div>
    </li>
  );
}

/** A message as it will read in the DM. */
function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-md bg-surface-sunken px-3.5 py-2.5 text-sm text-foreground">
      {children}
    </div>
  );
}

/** A DM quick-reply / link button label. */
function ButtonPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-medium text-foreground">
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
