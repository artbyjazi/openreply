import { Worker, type Job } from "bullmq";
import {
  getDMQueue,
  getRedisConnection,
  MESSAGE_JOB_NAME,
  POSTBACK_JOB_NAME,
  FOLLOWUP_JOB_NAME,
  type DmQueueJob,
  type ProcessCommentJob,
  type ProcessMessageJob,
  type ProcessPostbackJob,
  type ProcessFollowUpJob,
} from "./client";
import { prisma } from "@/lib/db/client";
import {
  MetaApiError,
  RateLimitError,
  TokenExpiredError,
  getMessagingUsername,
  getUserFollowStatus,
  sendCommentReply,
  sendDirectMessage,
  sendDirectMessageWithButton,
  sendDirectMessageWithLinkButton,
  sendPrivateReply,
  sendPrivateReplyWithButton,
  sendPrivateReplyWithLinkButton,
} from "@/lib/meta/client";
import { decryptToken } from "@/lib/meta/oauth";
import type { EmailDelivery, Prisma } from "@/app/generated/prisma/client";
import {
  DEFAULT_EMAIL_PROMPT,
  DEFAULT_EMAIL_SUBJECT,
  EMAIL_RETRY_MESSAGE,
  EMAIL_SENT_CONFIRMATION,
  extractEmail,
  sendProductEmail,
} from "@/lib/email/lead-email";
import { matchKeywords } from "@/lib/utils/keyword-matcher";
import { reserveDMSlot } from "@/lib/utils/rate-limiter";
import {
  releaseWorkspaceDMReservation,
  reserveWorkspaceDMSend,
} from "@/lib/billing/usage";
import { recordWorkerAlert } from "@/lib/ops/worker-health";
import {
  buildTrackedUrl,
  renderMessageWithTracking,
  renderMessageWithoutLink,
} from "@/lib/tracking/message";

const BACKOFF_DELAYS = [5 * 60 * 1000, 15 * 60 * 1000, 45 * 60 * 1000];

function formatError(error: unknown): string {
  if (error instanceof MetaApiError) {
    return `Meta API Error ${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}

// Meta rejections that a plain-text retry cannot fix: the send was refused for
// the conversation, not for the button template. Retrying as text just burns
// the attempt and — worse — overwrites the real error with a misleading one
// ("invalid for a private reply", because the first attempt already used up the
// comment's single allowed private reply).
const NON_TEMPLATE_REJECTIONS = [
  /outside of allowed window/i,
  /invalid for a private reply/i,
  /requested user cannot be found/i,
];

function isTemplateRejection(error: unknown): boolean {
  if (error instanceof TokenExpiredError || error instanceof RateLimitError) {
    return false;
  }
  const message = error instanceof Error ? error.message : "";
  return !NON_TEMPLATE_REJECTIONS.some((pattern) => pattern.test(message));
}

type WorkerTrackedLink = {
  slug: string;
  label: string | null;
  destinationUrl: string;
};

/**
 * Build the tappable link buttons for a DM. The first link uses the campaign's
 * `linkButtonLabel`; each additional link uses its own stored `label`. Capped at
 * Meta's 3-button limit for a button template.
 */
function buildLinkButtons(
  trackedLinks: WorkerTrackedLink[],
  primaryLabel: string | null
): { title: string; url: string }[] {
  return trackedLinks.slice(0, 3).map((link, index) => ({
    url: buildTrackedUrl(link.slug),
    title: (index === 0 ? primaryLabel : link.label) || link.label || "Open link",
  }));
}

/**
 * Fallback text when Meta rejects the button template: render the primary link
 * inline, then append any extra tracked URLs on their own lines so no link is
 * lost.
 */
function buildInlineLinkFallback(
  message: string,
  commenterName: string | null | undefined,
  trackedLinks: WorkerTrackedLink[],
  bodyText: string
): string {
  const base =
    renderMessageWithTracking({ message, commenterName, trackedLinks }) ||
    bodyText;
  const extraUrls = trackedLinks.slice(1).map((link) => buildTrackedUrl(link.slug));
  return extraUrls.length > 0 ? `${base}\n${extraUrls.join("\n")}` : base;
}

type RevealAutomation = {
  id: string;
  workspaceId: string;
  instagramAccountId: string;
  dmMessage: string;
  linkButtonLabel: string | null;
  trackedLinks: WorkerTrackedLink[];
  instagramAccount: { instagramId: string };
  collectEmail: boolean;
  emailPromptMessage: string | null;
  emailDelivery: EmailDelivery;
  emailSubject: string | null;
};

/**
 * Where a message goes. A comment is answered with its one private reply; an
 * open conversation (button tap, inbound DM) gets a plain direct message. The
 * reveal and email-gate logic is the same either way, so it is written once
 * against this interface.
 */
interface MessageChannel {
  sendText(text: string): Promise<unknown>;
  sendLinks(text: string, buttons: { title: string; url: string }[]): Promise<unknown>;
}

function privateReplyChannel(
  accessToken: string,
  instagramId: string,
  commentId: string
): MessageChannel {
  return {
    sendText: (text) => sendPrivateReply(accessToken, instagramId, commentId, text),
    sendLinks: (text, buttons) =>
      sendPrivateReplyWithLinkButton(accessToken, instagramId, commentId, text, buttons),
  };
}

function directChannel(
  accessToken: string,
  instagramId: string,
  userId: string
): MessageChannel {
  return {
    sendText: (text) => sendDirectMessage(accessToken, instagramId, userId, text),
    sendLinks: (text, buttons) =>
      sendDirectMessageWithLinkButton(accessToken, instagramId, userId, text, buttons),
  };
}

/**
 * Deliver a campaign's reveal message (the DM with the link). Tries the button
 * template first and falls back to inline links if Meta rejects the template.
 */
async function sendReveal(
  channel: MessageChannel,
  automation: RevealAutomation,
  commenterName: string | null,
  context: string
): Promise<void> {
  if (automation.trackedLinks.length === 0) {
    await channel.sendText(
      renderMessageWithTracking({
        message: automation.dmMessage,
        commenterName,
        trackedLinks: automation.trackedLinks,
      })
    );
    return;
  }

  const bodyText =
    renderMessageWithoutLink({
      message: automation.dmMessage,
      commenterName,
    }) || "Here's your link:";
  const buttons = buildLinkButtons(
    automation.trackedLinks,
    automation.linkButtonLabel
  );

  try {
    await channel.sendLinks(bodyText, buttons);
  } catch (buttonError) {
    // Only a template rejection is worth retrying as text. Anything else
    // (closed window, comment already replied to) fails the same way and
    // would replace the real error with a misleading one.
    if (!isTemplateRejection(buttonError)) throw buttonError;

    console.log(
      `[DM Worker] Button template rejected in ${context}, falling back to inline link:`,
      formatError(buttonError)
    );
    try {
      await channel.sendText(
        buildInlineLinkFallback(
          automation.dmMessage,
          commenterName,
          automation.trackedLinks,
          bodyText
        )
      );
    } catch {
      // For a private reply the first attempt consumed the comment's single
      // allowed reply, so this one fails with "invalid for a private reply"
      // whatever the real problem was. Surface the original rejection.
      throw buttonError;
    }
  }
}

// A product email sent this recently is treated as already delivered, so a
// retried job (BullMQ backs off 5 + 15 + 45 min) never emails the person twice.
const PRODUCT_EMAIL_DEDUPE_MS = 2 * 60 * 60 * 1000;

type DeliverableLead = {
  id: string;
  email: string;
  productEmailedAt: Date | null;
};

/**
 * Deliver the campaign's link to someone whose email has been captured,
 * honouring the campaign's delivery setting:
 *   DM    → the usual link DM
 *   EMAIL → email the link, then confirm in the DM
 *   BOTH  → email the link and send the link DM
 * If the email can't be sent, the link goes out in the DM instead so the
 * person is never left with nothing.
 */
async function deliverToLead(
  channel: MessageChannel,
  automation: RevealAutomation,
  lead: DeliverableLead,
  commenterName: string | null,
  context: string
): Promise<void> {
  let emailed = false;

  if (automation.emailDelivery !== "DM") {
    const recentlyEmailed =
      lead.productEmailedAt &&
      Date.now() - lead.productEmailedAt.getTime() < PRODUCT_EMAIL_DEDUPE_MS;

    if (recentlyEmailed) {
      emailed = true;
    } else {
      const hasButtons = automation.trackedLinks.length > 0;
      try {
        await sendProductEmail({
          to: lead.email,
          subject: renderMessageWithoutLink({
            message: automation.emailSubject?.trim() || DEFAULT_EMAIL_SUBJECT,
            commenterName,
          }),
          body: hasButtons
            ? renderMessageWithoutLink({ message: automation.dmMessage, commenterName })
            : renderMessageWithTracking({
                message: automation.dmMessage,
                commenterName,
                trackedLinks: automation.trackedLinks,
              }),
          links: hasButtons
            ? buildLinkButtons(automation.trackedLinks, automation.linkButtonLabel).map(
                (b) => ({ label: b.title, url: b.url })
              )
            : [],
        });
        emailed = true;
        await prisma.lead.update({
          where: { id: lead.id },
          data: { productEmailedAt: new Date(), productEmailError: null },
        });
      } catch (error) {
        console.error("[DM Worker] Product email failed:", formatError(error));
        await prisma.lead
          .update({
            where: { id: lead.id },
            data: { productEmailError: formatError(error) },
          })
          .catch(() => {});
      }
    }
  }

  if (automation.emailDelivery === "EMAIL" && emailed) {
    await channel.sendText(
      EMAIL_SENT_CONFIRMATION.replace("{email}", lead.email)
    );
    return;
  }

  await sendReveal(channel, automation, commenterName, context);
}

/**
 * The last step before the link: if the campaign collects emails and this
 * person hasn't given one yet, ask for it instead of sending the link, and
 * remember that we're waiting (their reply is handled in processMessage).
 * Someone who already gave their email gets the link straight away.
 *
 * Returns "delivered" when the link went out, "asked" when we asked for an
 * email instead, so callers only schedule the follow-up after a delivery.
 */
async function revealOrAskForEmail(
  channel: MessageChannel,
  automation: RevealAutomation,
  userId: string,
  commenterName: string | null,
  context: string
): Promise<"delivered" | "asked"> {
  if (!automation.collectEmail) {
    await sendReveal(channel, automation, commenterName, context);
    return "delivered";
  }

  const lead = await prisma.lead.findUnique({
    where: {
      automationId_igUserId: { automationId: automation.id, igUserId: userId },
    },
  });

  if (lead?.status === "CAPTURED" && lead.email) {
    await deliverToLead(
      channel,
      automation,
      { id: lead.id, email: lead.email, productEmailedAt: lead.productEmailedAt },
      commenterName,
      context
    );
    return "delivered";
  }

  await channel.sendText(
    renderMessageWithoutLink({
      message: automation.emailPromptMessage?.trim() || DEFAULT_EMAIL_PROMPT,
      commenterName,
    })
  );

  // Recorded only after the prompt actually went out, so a failed send never
  // leaves us "waiting" on an email the person was never asked for.
  const now = new Date();
  await prisma.lead.upsert({
    where: {
      automationId_igUserId: { automationId: automation.id, igUserId: userId },
    },
    create: {
      workspaceId: automation.workspaceId,
      automationId: automation.id,
      instagramAccountId: automation.instagramAccountId,
      igUserId: userId,
      username: commenterName,
      status: "AWAITING_EMAIL",
      requestedAt: now,
    },
    update: {
      status: "AWAITING_EMAIL",
      requestedAt: now,
      invalidReplies: 0,
      ...(commenterName ? { username: commenterName } : {}),
    },
  });

  return "asked";
}

async function processComment(job: Job<ProcessCommentJob>): Promise<void> {
  const {
    instagramAccountId,
    commentId,
    commentText,
    commenterId,
    commenterName,
    mediaId,
  } = job.data;
  const requeueAttempt = job.data.requeueAttempt ?? 0;

  const automations = await prisma.automation.findMany({
    where: {
      // Match campaigns bound to this specific post, plus any-post campaigns.
      OR: [{ postId: mediaId }, { matchAnyPost: true }],
      isActive: true,
      instagramAccount: {
        instagramId: instagramAccountId,
      },
    },
    include: {
      instagramAccount: true,
      workspace: true,
      trackedLinks: {
        select: {
          slug: true,
          label: true,
          destinationUrl: true,
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  for (const automation of automations) {
    // Collect-only campaigns are story-only and never send.
    if (automation.collectOnly) continue;

    // "Any word" campaigns fire on every comment; otherwise require a keyword hit.
    const matchResult = automation.matchAnyWord
      ? { matched: true, matchedKeyword: null }
      : matchKeywords(
          commentText,
          automation.keywords,
          automation.wholeWordMatch
        );

    if (!matchResult.matched) {
      continue;
    }

    const existingLog = await prisma.dmLog.findUnique({
      where: {
        automationId_commentId: {
          automationId: automation.id,
          commentId,
        },
      },
    });

    const alreadyDmd = existingLog?.status === "SENT";
    const alreadyPublicReplied = Boolean(existingLog?.publicReplySentAt);
    const needsDm = !alreadyDmd;

    // Skip only when there is genuinely nothing left to do. A comment whose DM
    // already sent but whose public reply never posted (e.g. it hit a rate
    // limit) must still come back so the public reply can be retried.
    if (existingLog?.status === "SKIPPED_PLAN_LIMIT") continue;
    if (alreadyDmd && (alreadyPublicReplied || !automation.publicReplyEnabled)) {
      continue;
    }

    if (!automation.instagramAccount.accessToken) {
      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId,
          },
        },
        create: {
          workspaceId: automation.workspaceId,
          automationId: automation.id,
          instagramAccountId: automation.instagramAccountId,
          commenterId,
          commenterName,
          commentText,
          commentId,
          matchedKeyword: matchResult.matchedKeyword,
          status: "FAILED",
          errorMessage: "No Instagram access token available",
        },
        update: {
          status: "FAILED",
          errorMessage: "No Instagram access token available",
        },
      });
      continue;
    }

    let accessToken: string;
    try {
      accessToken = decryptToken(automation.instagramAccount.accessToken);
    } catch {
      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId,
          },
        },
        create: {
          workspaceId: automation.workspaceId,
          automationId: automation.id,
          instagramAccountId: automation.instagramAccountId,
          commenterId,
          commenterName,
          commentText,
          commentId,
          matchedKeyword: matchResult.matchedKeyword,
          status: "FAILED",
          errorMessage: "Failed to decrypt Instagram access token",
        },
        update: {
          status: "FAILED",
          errorMessage: "Failed to decrypt Instagram access token",
        },
      });
      continue;
    }

    // Ensure a log row exists before the public reply leg (which updates it).
    // Only (re)set PENDING when the DM will actually be attempted, so a prior
    // SENT is never clobbered while we come back just to retry the public reply.
    if (!existingLog) {
      await prisma.dmLog.create({
        data: {
          workspaceId: automation.workspaceId,
          automationId: automation.id,
          instagramAccountId: automation.instagramAccountId,
          commenterId,
          commenterName,
          commentText,
          commentId,
          matchedKeyword: matchResult.matchedKeyword,
          status: "PENDING",
          attempts: job.attemptsMade + 1,
        },
      });
    } else if (needsDm) {
      await prisma.dmLog.update({
        where: {
          automationId_commentId: { automationId: automation.id, commentId },
        },
        data: {
          status: "PENDING",
          attempts: job.attemptsMade + 1,
          matchedKeyword: matchResult.matchedKeyword,
          errorMessage: null,
        },
      });
    }

    // Public reply leg — decoupled from the DM and posted first so a DM failure
    // (e.g. a non-follower whose messaging is restricted) never suppresses it.
    // Idempotent across retries via publicReplySentAt.
    const replyPool =
      automation.publicReplyMessages.length > 0
        ? automation.publicReplyMessages
        : automation.publicReplyMessage
          ? [automation.publicReplyMessage]
          : [];
    if (
      automation.publicReplyEnabled &&
      replyPool.length > 0 &&
      !existingLog?.publicReplySentAt
    ) {
      try {
        const chosen = replyPool[Math.floor(Math.random() * replyPool.length)];
        const publicReply = renderMessageWithTracking({
          message: chosen,
          commenterName,
          trackedLinks: automation.trackedLinks,
        });
        await sendCommentReply(accessToken, commentId, publicReply);
        await prisma.dmLog.update({
          where: {
            automationId_commentId: { automationId: automation.id, commentId },
          },
          data: { publicReplySentAt: new Date(), publicReplyError: null },
        });
      } catch (error) {
        console.error(
          "[DM Worker] Public comment reply failed:",
          formatError(error)
        );
        await prisma.dmLog
          .update({
            where: {
              automationId_commentId: { automationId: automation.id, commentId },
            },
            data: { publicReplyError: formatError(error) },
          })
          .catch(() => {});
      }
    }

    // DM already sent on an earlier pass; the public reply retry above was all
    // this run needed. Don't re-send the DM.
    if (!needsDm) continue;

    // Meta allows exactly ONE private reply per comment, ever — across every
    // campaign. When several campaigns match the same comment (duplicated
    // campaigns, or an any-post campaign overlapping a post-specific one), only
    // the first can deliver; the rest would fail with "The comment is invalid
    // for a private reply". Skip them explicitly instead of burning an API call
    // and logging a failure the user can do nothing about. The public reply
    // above still goes out per campaign — only the DM leg is deduped.
    const privateReplyUsedBy = await prisma.dmLog.findFirst({
      where: {
        commentId,
        status: "SENT",
        automationId: { not: automation.id },
      },
      select: { automation: { select: { name: true } } },
    });
    if (privateReplyUsedBy) {
      await prisma.dmLog.update({
        where: {
          automationId_commentId: { automationId: automation.id, commentId },
        },
        data: {
          status: "SKIPPED_DEDUP",
          matchedKeyword: matchResult.matchedKeyword,
          errorMessage: `Another campaign (${privateReplyUsedBy.automation?.name ?? "unknown"}) already sent the one private reply Instagram allows for this comment`,
        },
      });
      continue;
    }

    const usage = await reserveWorkspaceDMSend(automation.workspaceId);
    if (!usage.allowed) {
      await prisma.dmLog.update({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId,
          },
        },
        data: {
          status: "SKIPPED_PLAN_LIMIT",
          matchedKeyword: matchResult.matchedKeyword,
          errorMessage: `Monthly DM limit reached (${usage.limit})`,
        },
      });
      continue;
    }

    let rateLimit;
    try {
      rateLimit = await reserveDMSlot(instagramAccountId, requeueAttempt);
    } catch (error) {
      await releaseWorkspaceDMReservation(
        automation.workspaceId,
        usage.periodStart
      );
      await prisma.dmLog.update({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId,
          },
        },
        data: {
          status: "FAILED",
          attempts: job.attemptsMade + 1,
          errorMessage: formatError(error),
        },
      });
      throw error;
    }

    if (!rateLimit.allowed) {
      await releaseWorkspaceDMReservation(
        automation.workspaceId,
        usage.periodStart
      );

      if (rateLimit.shouldSkip) {
        await prisma.dmLog.update({
          where: {
            automationId_commentId: {
              automationId: automation.id,
              commentId,
            },
          },
          data: {
            status: "SKIPPED_RATE_LIMIT",
            matchedKeyword: matchResult.matchedKeyword,
            errorMessage: "Hourly Instagram DM rate limit reached",
          },
        });
        continue;
      }

      if (rateLimit.shouldRequeue) {
        await prisma.dmLog.update({
          where: {
            automationId_commentId: {
              automationId: automation.id,
              commentId,
            },
          },
          data: {
            status: "PENDING",
            matchedKeyword: matchResult.matchedKeyword,
            errorMessage: "Hourly rate limit hit; retry scheduled",
          },
        });

        await getDMQueue().add(
          "process-comment",
          {
            ...job.data,
            requeueAttempt: requeueAttempt + 1,
          },
          {
            delay: rateLimit.requeueDelayMs,
            jobId: `comment_${instagramAccountId}_${commentId}_retry_${requeueAttempt + 1}`,
          }
        );
        continue;
      }
    }

    // With an opening DM, the private reply is a button message; tapping it
    // fires a postback that delivers the reveal (see processPostback). Without
    // one, we send the reveal text directly as today.
    const useOpeningDm =
      automation.openingDmEnabled &&
      Boolean(automation.openingDmMessage) &&
      Boolean(automation.openingDmButtonLabel);

    // Follow-gating: the link is revealed only after a follow. When an opening
    // DM is enabled it comes FIRST, and its button routes into the follow check
    // (opening DM → follow gate → link). Without an opening DM, we check follow
    // status at comment time: confirmed followers get the link now, everyone
    // else gets the "follow me first" prompt (re-verified on tap).
    let sendFollowPrompt = false;
    if (automation.requireFollow && !useOpeningDm) {
      const alreadyFollows = await getUserFollowStatus(accessToken, commenterId);
      sendFollowPrompt = alreadyFollows !== true;
    }

    try {
      if (useOpeningDm) {
        const openingText = renderMessageWithTracking({
          message: automation.openingDmMessage as string,
          commenterName,
          trackedLinks: [],
        });
        await sendPrivateReplyWithButton(
          accessToken,
          automation.instagramAccount.instagramId,
          commentId,
          openingText,
          automation.openingDmButtonLabel as string,
          automation.requireFollow
            ? `followcheck:${automation.id}`
            : `reveal:${automation.id}`
        );
      } else if (sendFollowPrompt) {
        const promptText = renderMessageWithoutLink({
          message:
            automation.followPromptMessage ||
            "quick favor before i send your link. i don't make any money from this, it's free. if you want to support me, just don't unfollow after, and star the repo on github if it helps you. tap the button once you're following and i'll send it over",
          commenterName,
        });
        await sendPrivateReplyWithButton(
          accessToken,
          automation.instagramAccount.instagramId,
          commentId,
          promptText,
          automation.followPromptButtonLabel || "i'm following",
          `followcheck:${automation.id}`
        );
      } else {
        // The link itself — or, for an email-gated campaign, the question
        // asking for their email. Either way it uses the comment's one
        // private reply.
        await revealOrAskForEmail(
          privateReplyChannel(
            accessToken,
            automation.instagramAccount.instagramId,
            commentId
          ),
          automation,
          commenterId,
          commenterName ?? null,
          "comment"
        );
      }

      await prisma.dmLog.update({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId,
          },
        },
        data: {
          status: "SENT",
          dmSentAt: new Date(),
          errorMessage: null,
        },
      });
    } catch (error) {
      await releaseWorkspaceDMReservation(
        automation.workspaceId,
        usage.periodStart
      );

      await prisma.dmLog.update({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId,
          },
        },
        data: {
          status: "FAILED",
          attempts: job.attemptsMade + 1,
          errorMessage: formatError(error),
        },
      });
      throw error;
    }
  }
}

/**
 * Deliver the reveal message after a user taps an opening DM's button.
 * The postback payload is `reveal:<automationId>`; the sender is the user's
 * IGSID (same id as their comment author id), which we DM directly.
 */
async function processPostback(job: Job<ProcessPostbackJob>): Promise<void> {
  const { instagramAccountId, userId, payload, fallback } = job.data;

  const isFollowCheck = payload.startsWith("followcheck:");
  if (!isFollowCheck && !payload.startsWith("reveal:")) return;
  const automationId = payload.slice(
    isFollowCheck ? "followcheck:".length : "reveal:".length
  );

  const automation = await prisma.automation.findFirst({
    where: { id: automationId, isActive: true },
    include: {
      instagramAccount: true,
      workspace: true,
      trackedLinks: {
        select: { slug: true, label: true, destinationUrl: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (
    !automation ||
    // A collect-only campaign never sends, whatever button a stale DM carries.
    automation.collectOnly ||
    automation.instagramAccount.instagramId !== instagramAccountId ||
    !automation.instagramAccount.accessToken
  ) {
    return;
  }

  // Duplicate sends are enabled: every button tap re-sends the reveal
  // instead of only firing once per person.
  const dedupeId = `reveal:${userId}`;

  if (fallback) {
    const existingReveal = await prisma.dmLog.findUnique({
      where: {
        automationId_commentId: {
          automationId: automation.id,
          commentId: dedupeId,
        },
      },
    });
    if (existingReveal?.status === "SENT") return;
  }

  // Personalize {username} from the opening DM log for this user, if present.
  const openingLog = await prisma.dmLog.findFirst({
    where: { automationId: automation.id, commenterId: userId },
    select: { commenterName: true },
  });
  const commenterName = openingLog?.commenterName ?? null;

  let accessToken: string;
  try {
    accessToken = decryptToken(automation.instagramAccount.accessToken);
  } catch {
    return;
  }

  // Follow-gate: before revealing the link, verify the user follows. On a
  // `followcheck:` tap a non-follower gets the prompt again (no quota spent);
  // on a read fallback a non-follower is silently skipped — the gate must not
  // be bypassable by just reading the DM and waiting. Following, or
  // unverifiable (null), falls through and delivers the link — fail-open so a
  // real follower is never trapped.
  if ((isFollowCheck || fallback) && automation.requireFollow) {
    const follows = await getUserFollowStatus(accessToken, userId);
    if (follows === false) {
      if (fallback) return;
      const promptText = renderMessageWithoutLink({
        message:
          automation.followPromptMessage ||
          "quick favor before i send your link. i don't make any money from this, it's free. if you want to support me, just don't unfollow after, and star the repo on github if it helps you. tap the button once you're following and i'll send it over",
        commenterName,
      });
      try {
        await sendDirectMessageWithButton(
          accessToken,
          automation.instagramAccount.instagramId,
          userId,
          promptText,
          automation.followPromptButtonLabel || "i'm following",
          `followcheck:${automation.id}`
        );
      } catch (error) {
        console.log(
          "[DM Worker] Failed to re-send follow prompt:",
          formatError(error)
        );
      }
      return;
    }
  }

  const usage = await reserveWorkspaceDMSend(automation.workspaceId);
  if (!usage.allowed) {
    await prisma.dmLog.upsert({
      where: {
        automationId_commentId: { automationId: automation.id, commentId: dedupeId },
      },
      create: {
        workspaceId: automation.workspaceId,
        automationId: automation.id,
        instagramAccountId: automation.instagramAccountId,
        commenterId: userId,
        commenterName,
        commentText: "(button tap)",
        commentId: dedupeId,
        status: "SKIPPED_PLAN_LIMIT",
        errorMessage: `Monthly DM limit reached (${usage.limit})`,
      },
      update: { status: "SKIPPED_PLAN_LIMIT" },
    });
    return;
  }

  try {
    const outcome = await revealOrAskForEmail(
      directChannel(accessToken, automation.instagramAccount.instagramId, userId),
      automation,
      userId,
      commenterName,
      "postback"
    );
    // The thank-you follows the link, so it waits until the link actually
    // went out — not when we've only asked for an email.
    if (outcome === "delivered") {
      await scheduleFollowUp(automation, userId, commenterName);
    }
    await prisma.dmLog.upsert({
      where: {
        automationId_commentId: { automationId: automation.id, commentId: dedupeId },
      },
      create: {
        workspaceId: automation.workspaceId,
        automationId: automation.id,
        instagramAccountId: automation.instagramAccountId,
        commenterId: userId,
        commenterName,
        commentText: "(button tap)",
        commentId: dedupeId,
        status: "SENT",
        dmSentAt: new Date(),
      },
      update: { status: "SENT", dmSentAt: new Date(), errorMessage: null },
    });
  } catch (error) {
    await releaseWorkspaceDMReservation(automation.workspaceId, usage.periodStart);

    // The read fallback is speculative: it only runs when the user read the
    // opening DM and never tapped the button, which means they never messaged
    // us, which means the 24-hour window is closed and Meta rejects the send
    // ("outside of allowed window"). That is the expected outcome here, not a
    // failure the user can act on — so don't log it as FAILED and don't retry
    // it against a window that cannot reopen on its own. It still delivers in
    // the case that does work: the user replied by typing instead of tapping.
    if (fallback) {
      console.log(
        "[DM Worker] Read fallback not delivered (messaging window closed):",
        formatError(error)
      );
      return;
    }

    await prisma.dmLog.upsert({
      where: {
        automationId_commentId: { automationId: automation.id, commentId: dedupeId },
      },
      create: {
        workspaceId: automation.workspaceId,
        automationId: automation.id,
        instagramAccountId: automation.instagramAccountId,
        commenterId: userId,
        commenterName,
        commentText: "(button tap)",
        commentId: dedupeId,
        status: "FAILED",
        errorMessage: formatError(error),
      },
      update: { status: "FAILED", errorMessage: formatError(error) },
    });
    throw error;
  }
}

/**
 * Queue the optional appreciation follow-up after the link is delivered. It
 * runs as its own delayed job so it can go out some minutes later
 * (followUpDelayMinutes). The deterministic job id dedupes repeat deliveries
 * to one follow-up per person.
 */
async function scheduleFollowUp(
  automation: {
    id: string;
    followUpEnabled: boolean;
    followUpMessage: string | null;
    followUpDelayMinutes: number | null;
    instagramAccount: { instagramId: string };
  },
  userId: string,
  commenterName: string | null
): Promise<void> {
  if (!automation.followUpEnabled || !automation.followUpMessage?.trim()) return;
  await getDMQueue().add(
    FOLLOWUP_JOB_NAME,
    {
      instagramAccountId: automation.instagramAccount.instagramId,
      userId,
      automationId: automation.id,
      commenterName,
    },
    {
      delay: Math.max(0, automation.followUpDelayMinutes ?? 0) * 60_000,
      jobId: `followup_${automation.id}_${userId}`,
    }
  );
}

/**
 * Send the scheduled appreciation follow-up. Runs after its delay elapses.
 * Best-effort: if the message can't be delivered (e.g. the 24-hour messaging
 * window closed because the delay was long), it is logged, not retried forever.
 */
async function processFollowUp(job: Job<ProcessFollowUpJob>): Promise<void> {
  const { instagramAccountId, userId, automationId, commenterName } = job.data;

  const automation = await prisma.automation.findFirst({
    where: { id: automationId, isActive: true },
    include: { instagramAccount: true },
  });

  if (
    !automation ||
    automation.collectOnly ||
    !automation.followUpEnabled ||
    !automation.followUpMessage?.trim() ||
    automation.instagramAccount.instagramId !== instagramAccountId ||
    !automation.instagramAccount.accessToken
  ) {
    return;
  }

  let accessToken: string;
  try {
    accessToken = decryptToken(automation.instagramAccount.accessToken);
  } catch {
    return;
  }

  try {
    await sendDirectMessage(
      accessToken,
      automation.instagramAccount.instagramId,
      userId,
      renderMessageWithoutLink({
        message: automation.followUpMessage,
        commenterName: commenterName ?? null,
      })
    );
  } catch (error) {
    console.log(
      "[DM Worker] Failed to send follow-up message:",
      formatError(error)
    );
  }
}

// Replies without an email that get a "that doesn't look like an email" nudge.
// After this many, we stop answering so someone who just keeps chatting isn't
// nagged — their messages go back to normal keyword handling.
const MAX_INVALID_EMAIL_REPLIES = 2;
// Instagram only lets us message someone within 24 hours of their last
// message, so an older pending ask can't be answered anyway.
const EMAIL_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * If this sender has a pending email request, treat their DM as the answer:
 * capture the email and deliver the link, or nudge them to try again.
 * Returns true when the message was handled here and must not also run
 * through keyword triggers.
 */
async function handleEmailReply(job: Job<ProcessMessageJob>): Promise<boolean> {
  const { instagramAccountId, messageId, messageText, senderId } = job.data;

  const lead = await prisma.lead.findFirst({
    where: {
      igUserId: senderId,
      instagramAccount: { instagramId: instagramAccountId },
      automation: { isActive: true, collectEmail: true },
      OR: [
        {
          status: "AWAITING_EMAIL",
          requestedAt: { gte: new Date(Date.now() - EMAIL_REPLY_WINDOW_MS) },
          invalidReplies: { lt: MAX_INVALID_EMAIL_REPLIES },
        },
        // A retry of the job that already captured this email: finish the
        // delivery rather than losing it to the keyword path.
        { captureMessageId: messageId },
      ],
    },
    orderBy: { requestedAt: "desc" },
    include: {
      automation: {
        include: {
          instagramAccount: true,
          trackedLinks: {
            select: { slug: true, label: true, destinationUrl: true },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (!lead || !lead.automation.instagramAccount.accessToken) return false;
  const automation = lead.automation;
  const dedupeId = `dm:${messageId}`;

  const existingLog = await prisma.dmLog.findUnique({
    where: {
      automationId_commentId: { automationId: automation.id, commentId: dedupeId },
    },
  });
  // This exact message was already answered (it may even be the keyword DM
  // that triggered the question in the first place).
  if (existingLog?.status === "SENT") return true;

  let accessToken: string;
  try {
    accessToken = decryptToken(automation.instagramAccount.accessToken);
  } catch {
    return false;
  }

  const channel = directChannel(
    accessToken,
    automation.instagramAccount.instagramId,
    senderId
  );

  const email =
    lead.captureMessageId === messageId && lead.email
      ? lead.email
      : extractEmail(messageText);

  if (!email) {
    try {
      await channel.sendText(EMAIL_RETRY_MESSAGE);
    } catch (error) {
      console.log(
        "[DM Worker] Failed to send email retry prompt:",
        formatError(error)
      );
    }
    await prisma.lead.update({
      where: { id: lead.id },
      data: { invalidReplies: { increment: 1 } },
    });
    return true;
  }

  const username =
    lead.username ?? (await getMessagingUsername(accessToken, senderId));

  const captured = await prisma.lead.update({
    where: { id: lead.id },
    data: {
      email,
      status: "CAPTURED",
      capturedAt: lead.capturedAt ?? new Date(),
      captureMessageId: messageId,
      ...(username ? { username } : {}),
    },
  });

  const logBase = {
    workspaceId: automation.workspaceId,
    automationId: automation.id,
    instagramAccountId: automation.instagramAccountId,
    commenterId: senderId,
    commenterName: username,
    commentText: messageText,
    commentId: dedupeId,
  };

  const usage = await reserveWorkspaceDMSend(automation.workspaceId);
  if (!usage.allowed) {
    await prisma.dmLog.upsert({
      where: {
        automationId_commentId: { automationId: automation.id, commentId: dedupeId },
      },
      create: {
        ...logBase,
        status: "SKIPPED_PLAN_LIMIT",
        errorMessage: `Monthly DM limit reached (${usage.limit})`,
      },
      update: {
        status: "SKIPPED_PLAN_LIMIT",
        errorMessage: `Monthly DM limit reached (${usage.limit})`,
      },
    });
    return true;
  }

  try {
    await deliverToLead(
      channel,
      automation,
      { id: captured.id, email, productEmailedAt: captured.productEmailedAt },
      username,
      "email capture"
    );
    await scheduleFollowUp(automation, senderId, username);
    await prisma.dmLog.upsert({
      where: {
        automationId_commentId: { automationId: automation.id, commentId: dedupeId },
      },
      create: { ...logBase, status: "SENT", dmSentAt: new Date() },
      update: { status: "SENT", dmSentAt: new Date(), errorMessage: null },
    });
  } catch (error) {
    await releaseWorkspaceDMReservation(automation.workspaceId, usage.periodStart);
    await prisma.dmLog.upsert({
      where: {
        automationId_commentId: { automationId: automation.id, commentId: dedupeId },
      },
      create: {
        ...logBase,
        status: "FAILED",
        attempts: job.attemptsMade + 1,
        errorMessage: formatError(error),
      },
      update: {
        status: "FAILED",
        attempts: job.attemptsMade + 1,
        errorMessage: formatError(error),
      },
    });
    throw error;
  }

  return true;
}

/**
 * Record a story reply for a collect-only campaign: who replied (sender id and
 * username) and what they said, as a COLLECTED log. Sends nothing, spends no
 * DM quota, and leaves dmSentAt empty. Idempotent per message, so a retried
 * job never duplicates the row.
 */
async function collectReply(
  automation: {
    id: string;
    workspaceId: string;
    instagramAccountId: string;
    instagramAccount: { accessToken: string | null };
  },
  message: Pick<ProcessMessageJob, "messageId" | "messageText" | "senderId">,
  matchedKeyword: string | null
): Promise<void> {
  const { messageId, messageText, senderId } = message;
  const dedupeId = `dm:${messageId}`;

  const existingLog = await prisma.dmLog.findUnique({
    where: {
      automationId_commentId: { automationId: automation.id, commentId: dedupeId },
    },
    select: { status: true },
  });
  if (existingLog?.status === "COLLECTED") return;

  // Story webhooks carry only the sender's id. Reuse a name we already know,
  // otherwise look it up. A failed lookup still saves the reply.
  const knownName = await prisma.dmLog.findFirst({
    where: {
      workspaceId: automation.workspaceId,
      commenterId: senderId,
      commenterName: { not: null },
    },
    select: { commenterName: true },
    orderBy: { createdAt: "desc" },
  });
  let username = knownName?.commenterName ?? null;
  if (!username && automation.instagramAccount.accessToken) {
    try {
      username = await getMessagingUsername(
        decryptToken(automation.instagramAccount.accessToken),
        senderId
      );
    } catch (error) {
      console.log("[DM Worker] Username lookup failed:", formatError(error));
    }
  }

  const collected = {
    status: "COLLECTED" as const,
    commenterName: username,
    commentText: messageText,
    matchedKeyword,
    errorMessage: null,
    dmSentAt: null,
  };

  await prisma.dmLog.upsert({
    where: {
      automationId_commentId: { automationId: automation.id, commentId: dedupeId },
    },
    create: {
      workspaceId: automation.workspaceId,
      automationId: automation.id,
      instagramAccountId: automation.instagramAccountId,
      commenterId: senderId,
      commentId: dedupeId,
      attempts: 1,
      ...collected,
    },
    update: collected,
  });
}

/**
 * Reply to an inbound DM whose text matches a campaign's keywords.
 *
 * The user has messaged us, so the conversation is already open: this path
 * skips the opening DM (which exists to work around private-reply limits from
 * comments) and delivers the reveal directly, honouring the follow gate.
 * Dedup is per inbound message id, so each message triggers at most one reply.
 */
async function processMessage(job: Job<ProcessMessageJob>): Promise<void> {
  const { instagramAccountId, messageId, messageText, senderId, storyId } =
    job.data;

  const include = {
    instagramAccount: true,
    workspace: true,
    trackedLinks: {
      select: { slug: true, label: true, destinationUrl: true },
      orderBy: { createdAt: "asc" },
    },
  } satisfies Prisma.AutomationInclude;

  const matches = (automation: {
    matchAnyWord: boolean;
    keywords: string[];
    wholeWordMatch: boolean;
  }) =>
    automation.matchAnyWord
      ? { matched: true, matchedKeyword: null }
      : matchKeywords(messageText, automation.keywords, automation.wholeWordMatch);

  // A story reply is answered by the campaigns targeting that story. Only if
  // none of them match does it fall through to the general DM-keyword
  // campaigns — so one reply never triggers both a story and a DM campaign.
  // A matching collect-only campaign counts as a match here too.
  let storyCandidates: {
    automation: Prisma.AutomationGetPayload<{ include: typeof include }>;
    matchResult: { matched: boolean; matchedKeyword: string | null };
  }[] = [];

  if (storyId) {
    const storyAutomations = await prisma.automation.findMany({
      where: {
        storyIds: { has: storyId },
        isActive: true,
        instagramAccount: { instagramId: instagramAccountId },
      },
      include,
      orderBy: { createdAt: "asc" },
    });
    storyCandidates = storyAutomations
      .map((automation) => ({ automation, matchResult: matches(automation) }))
      .filter((c) => c.matchResult.matched);
  }

  // Collect-only campaigns record the reply and send nothing. They run before
  // the email-reply check: a reply to a collect-only story is never taken as
  // the answer to another campaign's "what's your email?", which would
  // message the person.
  const collectCandidates = storyCandidates.filter((c) => c.automation.collectOnly);
  for (const { automation, matchResult } of collectCandidates) {
    await collectReply(automation, job.data, matchResult.matchedKeyword);
  }
  const sendingStoryCandidates = storyCandidates.filter(
    (c) => !c.automation.collectOnly
  );
  if (collectCandidates.length > 0 && sendingStoryCandidates.length === 0) {
    return;
  }

  // A reply to "what's your email?" is handled next. It is the answer to a
  // question we asked, not a new keyword trigger.
  if (await handleEmailReply(job)) return;

  let candidates = sendingStoryCandidates;

  if (storyCandidates.length === 0) {
    const automations = await prisma.automation.findMany({
      where: {
        dmTriggerEnabled: true,
        // Collect-only campaigns never answer general DMs.
        collectOnly: false,
        isActive: true,
        instagramAccount: { instagramId: instagramAccountId },
      },
      include,
      orderBy: { createdAt: "asc" },
    });
    candidates = automations
      .map((automation) => ({ automation, matchResult: matches(automation) }))
      .filter((c) => c.matchResult.matched);
  }

  const dedupeId = `dm:${messageId}`;

  for (const { automation, matchResult } of candidates) {
    // Never reached for collect-only campaigns (filtered above); kept so no
    // future change can make one send.
    if (automation.collectOnly) continue;

    const existingLog = await prisma.dmLog.findUnique({
      where: {
        automationId_commentId: {
          automationId: automation.id,
          commentId: dedupeId,
        },
      },
    });

    // Already replied to this message (or deliberately skipped it) — a retry
    // of the job must not send a second DM.
    if (
      existingLog?.status === "SENT" ||
      existingLog?.status === "SKIPPED_PLAN_LIMIT" ||
      existingLog?.status === "COLLECTED"
    ) {
      continue;
    }

    const logBase = {
      workspaceId: automation.workspaceId,
      automationId: automation.id,
      instagramAccountId: automation.instagramAccountId,
      commenterId: senderId,
      commentText: messageText,
      commentId: dedupeId,
      matchedKeyword: matchResult.matchedKeyword,
    };

    if (!automation.instagramAccount.accessToken) {
      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId: dedupeId,
          },
        },
        create: {
          ...logBase,
          status: "FAILED",
          errorMessage: "No Instagram access token available",
        },
        update: {
          status: "FAILED",
          errorMessage: "No Instagram access token available",
        },
      });
      continue;
    }

    let accessToken: string;
    try {
      accessToken = decryptToken(automation.instagramAccount.accessToken);
    } catch {
      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId: dedupeId,
          },
        },
        create: {
          ...logBase,
          status: "FAILED",
          errorMessage: "Failed to decrypt Instagram access token",
        },
        update: {
          status: "FAILED",
          errorMessage: "Failed to decrypt Instagram access token",
        },
      });
      continue;
    }

    // Reuse a name captured on an earlier interaction so {username} still
    // renders — the messages webhook carries only the sender's IGSID.
    const priorLog = await prisma.dmLog.findFirst({
      where: { automationId: automation.id, commenterId: senderId },
      select: { commenterName: true },
    });
    const commenterName = priorLog?.commenterName ?? null;

    // Follow gate: anyone not confirmed as a follower gets the prompt instead of
    // the link, with the same `followcheck:` button that re-verifies on tap.
    // `null` (unverifiable) prompts too — this is first contact, exactly like a
    // comment, so it follows processComment's fail-closed rule rather than the
    // postback path's fail-open one. Fail-open is only safe after a tap, where
    // the user has already claimed to follow; here it would hand the link to
    // anyone whose status the API happens not to resolve.
    let sendFollowPrompt = false;
    if (automation.requireFollow) {
      const follows = await getUserFollowStatus(accessToken, senderId);
      sendFollowPrompt = follows !== true;
    }

    const usage = await reserveWorkspaceDMSend(automation.workspaceId);
    if (!usage.allowed) {
      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId: dedupeId,
          },
        },
        create: {
          ...logBase,
          status: "SKIPPED_PLAN_LIMIT",
          errorMessage: `Monthly DM limit reached (${usage.limit})`,
        },
        update: {
          status: "SKIPPED_PLAN_LIMIT",
          errorMessage: `Monthly DM limit reached (${usage.limit})`,
        },
      });
      continue;
    }

    try {
      if (sendFollowPrompt) {
        const promptText = renderMessageWithoutLink({
          message:
            automation.followPromptMessage ||
            "Almost there! Follow me and tap the button below to grab your link 💛",
          commenterName,
        });
        await sendDirectMessageWithButton(
          accessToken,
          automation.instagramAccount.instagramId,
          senderId,
          promptText,
          automation.followPromptButtonLabel || "I'm following ✅",
          `followcheck:${automation.id}`
        );
      } else {
        const outcome = await revealOrAskForEmail(
          directChannel(
            accessToken,
            automation.instagramAccount.instagramId,
            senderId
          ),
          automation,
          senderId,
          commenterName,
          "message trigger"
        );

        // The link has been delivered, so the appreciation follow-up applies
        // here exactly as it does after a button tap. Not scheduled behind the
        // follow prompt or the email question — no link went out yet there.
        if (outcome === "delivered") {
          await scheduleFollowUp(automation, senderId, commenterName);
        }
      }

      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId: dedupeId,
          },
        },
        create: {
          ...logBase,
          commenterName,
          status: "SENT",
          dmSentAt: new Date(),
        },
        update: {
          status: "SENT",
          dmSentAt: new Date(),
          errorMessage: null,
        },
      });
    } catch (error) {
      await releaseWorkspaceDMReservation(
        automation.workspaceId,
        usage.periodStart
      );
      await prisma.dmLog.upsert({
        where: {
          automationId_commentId: {
            automationId: automation.id,
            commentId: dedupeId,
          },
        },
        create: {
          ...logBase,
          commenterName,
          status: "FAILED",
          attempts: job.attemptsMade + 1,
          errorMessage: formatError(error),
        },
        update: {
          status: "FAILED",
          attempts: job.attemptsMade + 1,
          errorMessage: formatError(error),
        },
      });
      throw error;
    }
  }
}

async function processJob(job: Job<DmQueueJob>): Promise<void> {
  if (job.name === POSTBACK_JOB_NAME) {
    return processPostback(job as Job<ProcessPostbackJob>);
  }
  if (job.name === FOLLOWUP_JOB_NAME) {
    return processFollowUp(job as Job<ProcessFollowUpJob>);
  }
  if (job.name === MESSAGE_JOB_NAME) {
    return processMessage(job as Job<ProcessMessageJob>);
  }
  return processComment(job as Job<ProcessCommentJob>);
}

async function recordWorkerFailure(
  job: Job<DmQueueJob> | undefined,
  error: Error
) {
  try {
    const instagramAccountId = job?.data.instagramAccountId;
    const commentId =
      job && "commentId" in job.data ? job.data.commentId : null;
    const account = instagramAccountId
      ? await prisma.instagramAccount.findUnique({
          where: { instagramId: instagramAccountId },
          select: { workspaceId: true },
        })
      : null;

    await prisma.operationalEvent.create({
      data: {
        workspaceId: account?.workspaceId ?? null,
        source: "WORKER",
        level: "ERROR",
        message: `DM worker job ${job?.id ?? "unknown"} failed: ${error.message}`,
        payload: {
          jobId: job?.id ?? null,
          attemptsMade: job?.attemptsMade ?? null,
          instagramAccountId: instagramAccountId ?? null,
          commentId,
        },
      },
    });

    await recordWorkerAlert({
      level: "error",
      message: error.message,
      jobId: job?.id,
      instagramAccountId,
      commentId: commentId ?? undefined,
    });
  } catch (recordError) {
    console.error(
      "[DM Worker] Failed to record worker failure:",
      formatError(recordError)
    );
  }
}

export function createDMWorker(): Worker<DmQueueJob> {
  const worker = new Worker<DmQueueJob>(
    "dm-processing",
    processJob,
    {
      connection: getRedisConnection(),
      concurrency: 5,
      settings: {
        backoffStrategy: (attemptsMade: number) =>
          BACKOFF_DELAYS[Math.min(attemptsMade - 1, BACKOFF_DELAYS.length - 1)],
      },
    }
  );

  worker.on("completed", (job) => {
    console.log(`[DM Worker] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[DM Worker] Job ${job?.id} failed (attempt ${job?.attemptsMade}):`,
      err.message
    );
    void recordWorkerFailure(job, err);
  });

  worker.on("error", (err) => {
    console.error("[DM Worker] Worker error:", err.message);
    void prisma.operationalEvent
      .create({
        data: {
          source: "WORKER",
          level: "ERROR",
          message: `DM worker process error: ${err.message}`,
          payload: { name: err.name },
        },
      })
      .catch((recordError) => {
        console.error(
          "[DM Worker] Failed to record worker process error:",
          formatError(recordError)
        );
      });
  });

  return worker;
}

