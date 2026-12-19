import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPrisma,
  mockSendPrivateReply,
  mockSendPrivateReplyWithLinkButton,
  mockSendPrivateReplyWithButton,
  mockGetUserFollowStatus,
  mockSendDirectMessageWithButton,
  mockSendDirectMessage,
  mockSendDirectMessageWithLinkButton,
  mockDecryptToken,
  mockMatchKeywords,
  mockReserveDMSlot,
  mockQueueAdd,
  mockReserveWorkspaceDMSend,
  mockReleaseWorkspaceDMReservation,
  mockSendProductEmail,
  mockGetMessagingUsername,
} = vi.hoisted(() => ({
  mockPrisma: {
    automation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    dmLog: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    instagramAccount: {
      findUnique: vi.fn(),
    },
    operationalEvent: {
      create: vi.fn(),
    },
    lead: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
  },
  mockSendPrivateReply: vi.fn(),
  mockSendPrivateReplyWithLinkButton: vi.fn(),
  mockSendPrivateReplyWithButton: vi.fn(),
  mockGetUserFollowStatus: vi.fn(),
  mockSendDirectMessageWithButton: vi.fn(),
  mockSendDirectMessage: vi.fn(),
  mockSendDirectMessageWithLinkButton: vi.fn(),
  mockDecryptToken: vi.fn(),
  mockMatchKeywords: vi.fn(),
  mockReserveDMSlot: vi.fn(),
  mockQueueAdd: vi.fn(),
  mockReserveWorkspaceDMSend: vi.fn(),
  mockReleaseWorkspaceDMReservation: vi.fn(),
  mockSendProductEmail: vi.fn(),
  mockGetMessagingUsername: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/meta/client", () => ({
  sendPrivateReply: mockSendPrivateReply,
  sendPrivateReplyWithLinkButton: mockSendPrivateReplyWithLinkButton,
  sendPrivateReplyWithButton: mockSendPrivateReplyWithButton,
  getUserFollowStatus: mockGetUserFollowStatus,
  getMessagingUsername: mockGetMessagingUsername,
  sendDirectMessageWithButton: mockSendDirectMessageWithButton,
  sendDirectMessage: mockSendDirectMessage,
  sendDirectMessageWithLinkButton: mockSendDirectMessageWithLinkButton,
  sendCommentReply: vi.fn(),
  MetaApiError: class MetaApiError extends Error {
    code: number;
    constructor(
      code: number,
      _subcode: number | undefined,
      _fbTraceId: string | undefined,
      message: string
    ) {
      super(message);
      this.code = code;
      this.name = "MetaApiError";
    }
  },
  TokenExpiredError: class TokenExpiredError extends Error {
    name = "TokenExpiredError";
  },
  RateLimitError: class RateLimitError extends Error {
    name = "RateLimitError";
  },
}));

vi.mock("@/lib/email/lead-email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/lead-email")>()),
  sendProductEmail: mockSendProductEmail,
}));

vi.mock("@/lib/meta/oauth", () => ({
  decryptToken: mockDecryptToken,
}));

vi.mock("@/lib/utils/keyword-matcher", () => ({
  matchKeywords: mockMatchKeywords,
}));

vi.mock("@/lib/utils/rate-limiter", () => ({
  reserveDMSlot: mockReserveDMSlot,
}));

vi.mock("@/lib/billing/usage", () => ({
  reserveWorkspaceDMSend: mockReserveWorkspaceDMSend,
  releaseWorkspaceDMReservation: mockReleaseWorkspaceDMReservation,
}));

vi.mock("@/lib/ops/worker-health", () => ({
  recordWorkerAlert: vi.fn(),
}));

vi.mock("@/lib/queue/client", () => ({
  getDMQueue: () => ({
    add: mockQueueAdd,
  }),
  getRedisConnection: vi.fn(),
  POSTBACK_JOB_NAME: "process-postback",
  FOLLOWUP_JOB_NAME: "process-followup",
  MESSAGE_JOB_NAME: "process-message",
}));

vi.mock("bullmq", () => {
  function MockWorker(_name: string, processor: unknown) {
    (global as Record<string, unknown>).__dmWorkerProcessor = processor;
    return {
      on: vi.fn(),
      close: vi.fn(),
    };
  }
  return {
    Worker: MockWorker,
  };
});

import { createDMWorker } from "../lib/queue/dm-worker";

const usagePeriodStart = new Date("2026-05-01T00:00:00.000Z");

const mockAutomation = {
  id: "auto_789",
  workspaceId: "workspace_123",
  instagramAccountId: "ig_account_row_1",
  postId: "media_101",
  keywords: ["LINK", "PRICE"],
  dmMessage: "Hey {username}! Here is the link: https://example.com",
  isActive: true,
  wholeWordMatch: true,
  matchAnyPost: false,
  matchAnyWord: false,
  openingDmEnabled: false,
  openingDmMessage: null,
  openingDmButtonLabel: null,
  linkButtonLabel: null,
  publicReplyEnabled: false,
  publicReplyMessage: null,
  publicReplyMessages: [],
  instagramAccount: {
    id: "ig_account_row_1",
    instagramId: "ig_456",
    accessToken: "encrypted_token_abc",
  },
  workspace: {
    id: "workspace_123",
  },
  trackedLinks: [],
};

const mockJobData = {
  instagramAccountId: "ig_456",
  commentId: "comment_555",
  commentText: "I want the LINK!",
  commenterId: "commenter_999",
  commenterName: "commenter_user",
  mediaId: "media_101",
};

function getProcessor(): (job: {
  name?: string;
  data: typeof mockJobData | Record<string, unknown>;
  id: string;
  attemptsMade: number;
}) => Promise<void> {
  createDMWorker();
  return (global as Record<string, unknown>).__dmWorkerProcessor as (job: {
    name?: string;
    data: typeof mockJobData | Record<string, unknown>;
    id: string;
    attemptsMade: number;
  }) => Promise<void>;
}

function createMockJob(data = mockJobData) {
  return {
    data,
    id: "job_001",
    attemptsMade: 0,
  };
}

function createMockPostbackJob(
  data: Record<string, unknown> = {
    instagramAccountId: "ig_456",
    userId: "commenter_999",
    payload: "reveal:auto_789",
  }
) {
  return {
    name: "process-postback",
    data,
    id: "postback_job_001",
    attemptsMade: 0,
  };
}

beforeEach(() => {
  vi.clearAllMocks();

  mockPrisma.automation.findMany.mockResolvedValue([mockAutomation]);
  mockPrisma.automation.findFirst.mockResolvedValue(null);
  mockPrisma.dmLog.findUnique.mockResolvedValue(null);
  mockPrisma.dmLog.create.mockResolvedValue({});
  // Two different lookups share findFirst: the cross-campaign private-reply
  // check (keyed on status SENT) and the postback's name lookup. Only the
  // latter should resolve by default, or every comment would look like a
  // duplicate of an already-answered one.
  mockPrisma.dmLog.findFirst.mockImplementation(
    async (args: { where?: { status?: string } } = {}) =>
      args.where?.status === "SENT" ? null : { commenterName: "commenter_user" }
  );
  mockPrisma.dmLog.upsert.mockResolvedValue({});
  mockPrisma.dmLog.update.mockResolvedValue({});
  mockPrisma.instagramAccount.findUnique.mockResolvedValue({
    workspaceId: "workspace_123",
  });
  mockPrisma.operationalEvent.create.mockResolvedValue({});
  mockDecryptToken.mockReturnValue("decrypted_token");
  mockMatchKeywords.mockReturnValue({ matched: true, matchedKeyword: "LINK" });
  mockReserveWorkspaceDMSend.mockResolvedValue({
    allowed: true,
    reserved: true,
    remaining: 100,
    limit: 2000,
    periodStart: usagePeriodStart,
  });
  mockReserveDMSlot.mockResolvedValue({
    allowed: true,
    currentCount: 11,
    remainingDMs: 179,
    shouldRequeue: false,
    requeueDelayMs: 0,
    shouldSkip: false,
    reserved: true,
  });
  mockReleaseWorkspaceDMReservation.mockResolvedValue({ count: 1 });
  mockSendPrivateReply.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_001",
  });
  mockSendPrivateReplyWithLinkButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_002",
  });
  mockSendPrivateReplyWithButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_003",
  });
  mockSendDirectMessageWithButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_004",
  });
  mockSendDirectMessage.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_005",
  });
  mockSendDirectMessageWithLinkButton.mockResolvedValue({
    recipient_id: "commenter_999",
    message_id: "msg_006",
  });
  mockGetUserFollowStatus.mockResolvedValue(true);
  mockPrisma.lead.findFirst.mockResolvedValue(null);
  mockPrisma.lead.findUnique.mockResolvedValue(null);
  mockPrisma.lead.upsert.mockResolvedValue({});
  mockPrisma.lead.update.mockImplementation(
    async (args: { data: Record<string, unknown> }) => ({
      id: "lead_1",
      productEmailedAt: null,
      ...args.data,
    })
  );
  mockSendProductEmail.mockResolvedValue(undefined);
  mockGetMessagingUsername.mockResolvedValue(null);
});

describe("DM Worker — Full Pipeline", () => {
  it("should send a private reply for a matching comment", async () => {
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockPrisma.automation.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ postId: "media_101" }, { matchAnyPost: true }],
        isActive: true,
        instagramAccount: { instagramId: "ig_456" },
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
    expect(mockMatchKeywords).toHaveBeenCalledWith(
      "I want the LINK!",
      ["LINK", "PRICE"],
      true
    );
    expect(mockReserveWorkspaceDMSend).toHaveBeenCalledWith("workspace_123");
    expect(mockReserveDMSlot).toHaveBeenCalledWith("ig_456", 0);
    expect(mockDecryptToken).toHaveBeenCalledWith("encrypted_token_abc");
    expect(mockSendPrivateReply).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the link: https://example.com"
    );
    expect(mockReleaseWorkspaceDMReservation).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith({
      where: {
        automationId_commentId: {
          automationId: "auto_789",
          commentId: "comment_555",
        },
      },
      data: expect.objectContaining({ status: "SENT" }),
    });
  });

  it("should skip when no automations match the media", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.upsert).not.toHaveBeenCalled();
  });

  it("should skip when keywords do not match", async () => {
    mockMatchKeywords.mockReturnValue({ matched: false, matchedKeyword: null });
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should skip duplicate comments already sent", async () => {
    mockPrisma.dmLog.findUnique.mockResolvedValue({
      id: "existing_log",
      status: "SENT",
    });
    const processor = getProcessor();

    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should skip when monthly plan limit is reached", async () => {
    mockReserveWorkspaceDMSend.mockResolvedValue({
      allowed: false,
      reserved: false,
      remaining: 0,
      limit: 100,
      periodStart: usagePeriodStart,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockReserveDMSlot).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SKIPPED_PLAN_LIMIT" }),
      })
    );
  });

  it("should requeue and release monthly usage when rate limited", async () => {
    mockReserveDMSlot.mockResolvedValue({
      allowed: false,
      currentCount: 190,
      remainingDMs: 0,
      shouldRequeue: true,
      requeueDelayMs: 1800000,
      shouldSkip: false,
      reserved: false,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockQueueAdd).toHaveBeenCalledWith(
      "process-comment",
      expect.objectContaining({
        commentId: "comment_555",
        requeueAttempt: 1,
      }),
      expect.objectContaining({
        delay: 1800000,
        jobId: "comment_ig_456_comment_555_retry_1",
      })
    );
  });

  it("should skip with SKIPPED_RATE_LIMIT after max requeue attempts", async () => {
    mockReserveDMSlot.mockResolvedValue({
      allowed: false,
      currentCount: 190,
      remainingDMs: 0,
      shouldRequeue: false,
      requeueDelayMs: 0,
      shouldSkip: true,
      reserved: false,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SKIPPED_RATE_LIMIT" }),
      })
    );
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should log FAILED, release usage, and re-throw when private reply sending fails", async () => {
    const error = new Error("API Error");
    mockSendPrivateReply.mockRejectedValue(error);

    const processor = getProcessor();

    await expect(processor(createMockJob())).rejects.toThrow("API Error");
    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith({
      where: {
        automationId_commentId: {
          automationId: "auto_789",
          commentId: "comment_555",
        },
      },
      data: expect.objectContaining({
        status: "FAILED",
        errorMessage: "API Error",
      }),
    });
  });

  it("should handle missing access token", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        instagramAccount: {
          ...mockAutomation.instagramAccount,
          accessToken: null,
        },
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: "FAILED",
          errorMessage: "No Instagram access token available",
        }),
      })
    );
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should use 'there' when commenter name is not available", async () => {
    const processor = getProcessor();
    const jobDataWithoutName = {
      instagramAccountId: mockJobData.instagramAccountId,
      commentId: mockJobData.commentId,
      commentText: mockJobData.commentText,
      commenterId: mockJobData.commenterId,
      mediaId: mockJobData.mediaId,
    };

    await processor(createMockJob(jobDataWithoutName as typeof mockJobData));

    expect(mockSendPrivateReply).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey there! Here is the link: https://example.com"
    );
  });

  it("should deliver tracked links as web_url buttons (one or two)", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        dmMessage: "Hey {username}! Here is the offer: {link}",
        linkButtonLabel: "Get offer",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
          {
            slug: "def456",
            label: "Book a call",
            destinationUrl: "https://example.com/book",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // Primary button title comes from linkButtonLabel; the second from its
    // own stored label. Both point at their tracked /r/<slug> URLs.
    expect(mockSendPrivateReplyWithLinkButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the offer:",
      [
        { title: "Get offer", url: "http://localhost:3000/r/abc123" },
        { title: "Book a call", url: "http://localhost:3000/r/def456" },
      ]
    );
  });

  it("should send a follow-gate prompt when a non-follower comments", async () => {
    mockGetUserFollowStatus.mockResolvedValue(false); // not following yet
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        requireFollow: true,
        followPromptMessage: "Follow me first {username}, then tap 👇",
        followPromptButtonLabel: "I'm following ✅",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // The follow prompt goes out with a `followcheck:` postback button; the
    // link is NOT delivered yet.
    expect(mockSendPrivateReplyWithButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Follow me first commenter_user, then tap 👇",
      "I'm following ✅",
      "followcheck:auto_789"
    );
    expect(mockSendPrivateReplyWithLinkButton).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should skip the prompt and send the link when the commenter already follows", async () => {
    mockGetUserFollowStatus.mockResolvedValue(true); // already following
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        requireFollow: true,
        followPromptMessage: "Follow me first, then tap 👇",
        followPromptButtonLabel: "I'm following ✅",
        dmMessage: "Hey {username}! Here is the offer: {link}",
        linkButtonLabel: "Get offer",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // Confirmed follower: no prompt, link delivered right away.
    expect(mockSendPrivateReplyWithButton).not.toHaveBeenCalled();
    expect(mockSendPrivateReplyWithLinkButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the offer:",
      [{ title: "Get offer", url: "http://localhost:3000/r/abc123" }]
    );
  });

  it("should send the opening DM first (routing to the follow check) when both opening DM and follow-gate are on", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        openingDmEnabled: true,
        openingDmMessage: "Hey {username}, welcome!",
        openingDmButtonLabel: "Get the link",
        requireFollow: true,
        followPromptButtonLabel: "I'm following ✅",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Primary campaign link",
            destinationUrl: "https://example.com",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockJob());

    // Opening DM goes out first; its button routes into the follow check.
    expect(mockSendPrivateReplyWithButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user, welcome!",
      "Get the link",
      "followcheck:auto_789"
    );
    // Follow status is verified on the tap, not at comment time.
    expect(mockGetUserFollowStatus).not.toHaveBeenCalled();
    expect(mockSendPrivateReplyWithLinkButton).not.toHaveBeenCalled();
  });

  it("should deliver the next DM from a read fallback when no button tap has sent it yet", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    expect(mockPrisma.dmLog.findUnique).toHaveBeenCalledWith({
      where: {
        automationId_commentId: {
          automationId: "auto_789",
          commentId: "reveal:commenter_999",
        },
      },
    });
    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
  });

  it("should not deliver a read fallback when the button tap already sent the reveal", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });
    mockPrisma.dmLog.findUnique.mockResolvedValue({
      id: "existing_reveal",
      status: "SENT",
    });

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should not let a read fallback bypass the follow gate", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      requireFollow: true,
      trackedLinks: [],
    });
    mockGetUserFollowStatus.mockResolvedValue(false); // still not following

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    // Non-follower on a read fallback: no link, and no re-prompt spam either.
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockSendDirectMessageWithButton).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should deliver a follow-gated read fallback once the user follows", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      requireFollow: true,
      trackedLinks: [],
    });
    mockGetUserFollowStatus.mockResolvedValue(true);

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "commenter_999",
        payload: "reveal:auto_789",
        fallback: true,
      })
    );

    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
  });

  it("should not log a failure when a read fallback hits a closed messaging window", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });
    mockSendDirectMessage.mockRejectedValue(
      new Error("This message is sent outside of allowed window.")
    );

    const processor = getProcessor();
    // The window cannot reopen on its own, so this must not throw (no retries)
    // and must not leave a FAILED row the user can do nothing about.
    await expect(
      processor(
        createMockPostbackJob({
          instagramAccountId: "ig_456",
          userId: "commenter_999",
          payload: "reveal:auto_789",
          fallback: true,
        })
      )
    ).resolves.toBeUndefined();

    expect(mockPrisma.dmLog.upsert).not.toHaveBeenCalled();
    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalled();
  });

  it("should still log a failure for a real button tap that fails", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([]);
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...mockAutomation,
      trackedLinks: [],
    });
    mockSendDirectMessage.mockRejectedValue(new Error("boom"));

    const processor = getProcessor();
    await expect(
      processor(
        createMockPostbackJob({
          instagramAccountId: "ig_456",
          userId: "commenter_999",
          payload: "reveal:auto_789",
        })
      )
    ).rejects.toThrow("boom");

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: "FAILED" }),
      })
    );
  });
});

describe("DM Worker — one private reply per comment", () => {
  it("should skip a campaign when another already used the comment's private reply", async () => {
    mockPrisma.dmLog.findFirst.mockImplementation(
      async (args: { where?: { status?: string } } = {}) =>
        args.where?.status === "SENT"
          ? { automation: { name: "openreply 1" } }
          : { commenterName: "commenter_user" }
    );

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SKIPPED_DEDUP",
          errorMessage: expect.stringContaining("openreply 1"),
        }),
      })
    );
  });

  it("should not fall back to a plain-text private reply when the window is the problem", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        trackedLinks: [
          { slug: "abc123", label: null, destinationUrl: "https://example.com" },
        ],
      },
    ]);
    mockSendPrivateReplyWithLinkButton.mockRejectedValue(
      new Error("The comment is invalid for a private reply")
    );

    const processor = getProcessor();
    await expect(processor(createMockJob())).rejects.toThrow(
      "The comment is invalid for a private reply"
    );

    // A text retry on the same comment would fail identically and overwrite the
    // real reason, so it must not be attempted.
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "FAILED",
          errorMessage: "The comment is invalid for a private reply",
        }),
      })
    );
  });

  it("should still fall back to plain text when the button template itself is rejected", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...mockAutomation,
        trackedLinks: [
          { slug: "abc123", label: null, destinationUrl: "https://example.com" },
        ],
      },
    ]);
    mockSendPrivateReplyWithLinkButton.mockRejectedValue(
      new Error("Unsupported message template")
    );

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockSendPrivateReply).toHaveBeenCalled();
    expect(mockPrisma.dmLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SENT" }),
      })
    );
  });
});

describe("DM Worker — DM keyword trigger", () => {
  const dmTriggerAutomation = {
    ...mockAutomation,
    dmTriggerEnabled: true,
    requireFollow: false,
    followPromptMessage: null,
    followPromptButtonLabel: null,
  };

  function createMockMessageJob(data: Record<string, unknown> = {}) {
    return {
      name: "process-message",
      data: {
        instagramAccountId: "ig_456",
        messageId: "mid_abc",
        messageText: "can I get the LINK?",
        senderId: "commenter_999",
        ...data,
      },
      id: "message_job_001",
      attemptsMade: 0,
    };
  }

  beforeEach(() => {
    mockPrisma.automation.findMany.mockResolvedValue([dmTriggerAutomation]);
  });

  it("should reply to a DM whose text matches the campaign keywords", async () => {
    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockPrisma.automation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dmTriggerEnabled: true,
          isActive: true,
        }),
      })
    );
    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
    // Never a private reply — there is no comment to reply to.
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
  });

  it("should not reply when the DM text matches no keyword", async () => {
    mockMatchKeywords.mockReturnValue({ matched: false, matchedKeyword: null });

    const processor = getProcessor();
    await processor(createMockMessageJob({ messageText: "hello there" }));

    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockSendDirectMessageWithLinkButton).not.toHaveBeenCalled();
  });

  it("should log the reply against the inbound message id for dedup", async () => {
    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          automationId_commentId: {
            automationId: "auto_789",
            commentId: "dm:mid_abc",
          },
        },
        create: expect.objectContaining({
          commenterId: "commenter_999",
          commentText: "can I get the LINK?",
          matchedKeyword: "LINK",
          status: "SENT",
        }),
      })
    );
  });

  it("should not re-send when this message was already answered", async () => {
    mockPrisma.dmLog.findUnique.mockResolvedValue({ status: "SENT" });

    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
  });

  it("should send the link as buttons when the campaign has tracked links", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      {
        ...dmTriggerAutomation,
        linkButtonLabel: "Get it",
        trackedLinks: [
          {
            slug: "abc123",
            label: "Get it",
            destinationUrl: "https://example.com/offer",
          },
        ],
      },
    ]);

    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockSendDirectMessageWithLinkButton).toHaveBeenCalled();
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
  });

  it("should send the follow prompt instead of the link to a non-follower", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      { ...dmTriggerAutomation, requireFollow: true },
    ]);
    mockGetUserFollowStatus.mockResolvedValue(false);

    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockSendDirectMessageWithButton).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      expect.any(String),
      "I'm following ✅",
      "followcheck:auto_789"
    );
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
  });

  // First contact, so the gate is fail-closed like processComment: an
  // unverifiable status must not hand out the link.
  it("should send the follow prompt when follow status cannot be verified", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([
      { ...dmTriggerAutomation, requireFollow: true },
    ]);
    mockGetUserFollowStatus.mockResolvedValue(null);

    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockSendDirectMessageWithButton).toHaveBeenCalled();
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
  });

  it("should skip and log when the workspace is over its monthly limit", async () => {
    mockReserveWorkspaceDMSend.mockResolvedValue({
      allowed: false,
      reserved: false,
      remaining: 0,
      limit: 2000,
      periodStart: usagePeriodStart,
    });

    const processor = getProcessor();
    await processor(createMockMessageJob());

    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: "SKIPPED_PLAN_LIMIT" }),
      })
    );
  });

  it("should release the usage reservation and rethrow when the send fails", async () => {
    mockSendDirectMessage.mockRejectedValue(new Error("Meta is down"));

    const processor = getProcessor();
    await expect(processor(createMockMessageJob())).rejects.toThrow(
      "Meta is down"
    );

    expect(mockReleaseWorkspaceDMReservation).toHaveBeenCalledWith(
      "workspace_123",
      usagePeriodStart
    );
    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: "FAILED" }),
      })
    );
  });
});

describe("DM Worker — email capture", () => {
  const emailAutomation = {
    ...mockAutomation,
    dmTriggerEnabled: true,
    requireFollow: false,
    followPromptMessage: null,
    followPromptButtonLabel: null,
    followUpEnabled: false,
    followUpMessage: null,
    followUpDelayMinutes: 0,
    collectEmail: true,
    emailPromptMessage: "Drop your email {username} and I'll send it",
    emailDelivery: "DM",
    emailSubject: null,
  };

  function messageJob(data: Record<string, unknown> = {}) {
    return {
      name: "process-message",
      data: {
        instagramAccountId: "ig_456",
        messageId: "mid_reply",
        messageText: "sure, it's Jane.Doe@Example.com thanks!",
        senderId: "commenter_999",
        ...data,
      },
      id: "message_job_002",
      attemptsMade: 0,
    };
  }

  function awaitingLead(overrides: Record<string, unknown> = {}) {
    return {
      id: "lead_1",
      igUserId: "commenter_999",
      username: "commenter_user",
      email: null,
      status: "AWAITING_EMAIL",
      invalidReplies: 0,
      capturedAt: null,
      captureMessageId: null,
      productEmailedAt: null,
      automation: emailAutomation,
      ...overrides,
    };
  }

  beforeEach(() => {
    mockPrisma.automation.findMany.mockResolvedValue([emailAutomation]);
  });

  it("asks for an email instead of sending the link on a matching comment", async () => {
    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockSendPrivateReply).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Drop your email commenter_user and I'll send it"
    );
    expect(mockSendPrivateReplyWithLinkButton).not.toHaveBeenCalled();
    expect(mockPrisma.lead.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          automationId_igUserId: {
            automationId: "auto_789",
            igUserId: "commenter_999",
          },
        },
        create: expect.objectContaining({
          status: "AWAITING_EMAIL",
          username: "commenter_user",
          workspaceId: "workspace_123",
        }),
      })
    );
  });

  it("does not record a pending lead when the question fails to send", async () => {
    mockSendPrivateReply.mockRejectedValue(new Error("Meta is down"));

    const processor = getProcessor();
    await expect(processor(createMockJob())).rejects.toThrow("Meta is down");
    expect(mockPrisma.lead.upsert).not.toHaveBeenCalled();
  });

  it("sends the link straight away to someone who already gave their email", async () => {
    mockPrisma.lead.findUnique.mockResolvedValue({
      id: "lead_1",
      status: "CAPTURED",
      email: "jane@example.com",
      productEmailedAt: null,
    });

    const processor = getProcessor();
    await processor(createMockJob());

    expect(mockSendPrivateReply).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "comment_555",
      "Hey commenter_user! Here is the link: https://example.com"
    );
    expect(mockPrisma.lead.upsert).not.toHaveBeenCalled();
  });

  it("captures the email from a reply and delivers the link in the DM", async () => {
    mockPrisma.lead.findFirst.mockResolvedValue(awaitingLead());

    const processor = getProcessor();
    await processor(messageJob());

    expect(mockPrisma.lead.update).toHaveBeenCalledWith({
      where: { id: "lead_1" },
      data: expect.objectContaining({
        email: "jane.doe@example.com",
        status: "CAPTURED",
        captureMessageId: "mid_reply",
      }),
    });
    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
    expect(mockSendProductEmail).not.toHaveBeenCalled();
    // The reply is the answer to our question, not a fresh keyword trigger.
    expect(mockPrisma.automation.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          commentId: "dm:mid_reply",
          status: "SENT",
        }),
      })
    );
  });

  it("emails the link and confirms in the DM when delivery is by email", async () => {
    mockPrisma.lead.findFirst.mockResolvedValue(
      awaitingLead({
        automation: {
          ...emailAutomation,
          emailDelivery: "EMAIL",
          emailSubject: "Your guide, {username}",
        },
      })
    );

    const processor = getProcessor();
    await processor(messageJob());

    expect(mockSendProductEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "jane.doe@example.com",
        subject: "Your guide, commenter_user",
        body: "Hey commenter_user! Here is the link: https://example.com",
      })
    );
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
    expect(mockSendDirectMessage.mock.calls[0][3]).toContain(
      "jane.doe@example.com"
    );
    expect(mockPrisma.lead.update).toHaveBeenCalledWith({
      where: { id: "lead_1" },
      data: expect.objectContaining({ productEmailedAt: expect.any(Date) }),
    });
  });

  it("falls back to the DM link when the email can't be sent", async () => {
    mockSendProductEmail.mockRejectedValue(new Error("Resend rejected"));
    mockPrisma.lead.findFirst.mockResolvedValue(
      awaitingLead({
        automation: { ...emailAutomation, emailDelivery: "EMAIL" },
      })
    );

    const processor = getProcessor();
    await processor(messageJob());

    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
    expect(mockPrisma.lead.update).toHaveBeenCalledWith({
      where: { id: "lead_1" },
      data: { productEmailError: "Resend rejected" },
    });
  });

  it("does not email twice when a retried job finds the lead already emailed", async () => {
    mockPrisma.lead.findFirst.mockResolvedValue(
      awaitingLead({
        status: "CAPTURED",
        email: "jane.doe@example.com",
        captureMessageId: "mid_reply",
        capturedAt: new Date(),
        automation: { ...emailAutomation, emailDelivery: "BOTH" },
      })
    );
    mockPrisma.lead.update.mockResolvedValue({
      id: "lead_1",
      productEmailedAt: new Date(),
    });

    const processor = getProcessor();
    await processor(messageJob());

    expect(mockSendProductEmail).not.toHaveBeenCalled();
    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Hey commenter_user! Here is the link: https://example.com"
    );
  });

  it("nudges for a valid email when the reply has none", async () => {
    mockPrisma.lead.findFirst.mockResolvedValue(awaitingLead());

    const processor = getProcessor();
    await processor(messageJob({ messageText: "what do you mean?" }));

    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      expect.stringContaining("doesn't look like an email")
    );
    expect(mockPrisma.lead.update).toHaveBeenCalledWith({
      where: { id: "lead_1" },
      data: { invalidReplies: { increment: 1 } },
    });
    expect(mockPrisma.automation.findMany).not.toHaveBeenCalled();
  });

  it("only looks for pending asks that are recent and not exhausted", async () => {
    const processor = getProcessor();
    await processor(messageJob());

    const where = mockPrisma.lead.findFirst.mock.calls[0][0].where;
    expect(where.automation).toEqual({ isActive: true, collectEmail: true });
    expect(where.OR[0]).toEqual(
      expect.objectContaining({
        status: "AWAITING_EMAIL",
        invalidReplies: { lt: 2 },
        requestedAt: { gte: expect.any(Date) },
      })
    );
    expect(where.OR[1]).toEqual({ captureMessageId: "mid_reply" });
    // Nothing pending → normal keyword handling.
    expect(mockPrisma.automation.findMany).toHaveBeenCalled();
  });

  it("asks for an email after a button tap and holds the follow-up", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...emailAutomation,
      followUpEnabled: true,
      followUpMessage: "thanks!",
    });

    const processor = getProcessor();
    await processor(createMockPostbackJob());

    expect(mockSendDirectMessage).toHaveBeenCalledWith(
      "decrypted_token",
      "ig_456",
      "commenter_999",
      "Drop your email commenter_user and I'll send it"
    );
    expect(mockQueueAdd).not.toHaveBeenCalled();
  });
});

describe("DM Worker — story replies", () => {
  const storyAutomation = {
    ...mockAutomation,
    id: "auto_story",
    postId: null,
    storyIds: ["story_123"],
    dmTriggerEnabled: false,
    requireFollow: false,
    followUpEnabled: false,
    collectEmail: false,
  };
  const dmAutomation = {
    ...mockAutomation,
    id: "auto_dm",
    dmTriggerEnabled: true,
    requireFollow: false,
    followUpEnabled: false,
    collectEmail: false,
  };

  function storyReplyJob(data: Record<string, unknown> = {}) {
    return {
      name: "process-message",
      data: {
        instagramAccountId: "ig_456",
        messageId: "mid_story",
        messageText: "LINK",
        senderId: "commenter_999",
        storyId: "story_123",
        ...data,
      },
      id: "message_job_story",
      attemptsMade: 0,
    };
  }

  it("answers a story reply with the campaign for that story only", async () => {
    mockPrisma.automation.findMany.mockImplementation(
      async (args: { where: Record<string, unknown> }) =>
        "storyIds" in args.where ? [storyAutomation] : [dmAutomation]
    );

    const processor = getProcessor();
    await processor(storyReplyJob());

    expect(mockPrisma.automation.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.automation.findMany.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ storyIds: { has: "story_123" }, isActive: true })
    );
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          automationId_commentId: {
            automationId: "auto_story",
            commentId: "dm:mid_story",
          },
        },
      })
    );
  });

  it("falls back to DM-keyword campaigns when no story campaign matches", async () => {
    mockPrisma.automation.findMany.mockImplementation(
      async (args: { where: Record<string, unknown> }) =>
        "storyIds" in args.where ? [] : [dmAutomation]
    );

    const processor = getProcessor();
    await processor(storyReplyJob());

    expect(mockPrisma.automation.findMany).toHaveBeenCalledTimes(2);
    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          automationId_commentId: {
            automationId: "auto_dm",
            commentId: "dm:mid_story",
          },
        },
      })
    );
  });

  it("does not look up story campaigns for a plain DM", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([dmAutomation]);

    const processor = getProcessor();
    await processor(storyReplyJob({ storyId: undefined }));

    expect(mockPrisma.automation.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.automation.findMany.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ dmTriggerEnabled: true })
    );
  });
});

describe("DM Worker — collect-only story campaigns", () => {
  const collectAutomation = {
    ...mockAutomation,
    id: "auto_collect",
    name: "Story 1 (collect only)",
    postId: null,
    storyIds: ["story_collect"],
    collectOnly: true,
    matchAnyWord: true,
    keywords: [],
    dmMessage: "",
    dmTriggerEnabled: false,
    requireFollow: false,
    followUpEnabled: false,
    collectEmail: false,
  };
  // A general DM-keyword campaign (like "AI") that must not fire on a reply
  // to a collect-only story.
  const keywordAutomation = {
    ...mockAutomation,
    id: "auto_keyword_ai",
    keywords: ["AI"],
    dmTriggerEnabled: true,
    collectOnly: false,
    requireFollow: false,
    followUpEnabled: false,
    collectEmail: false,
  };

  function collectJob(data: Record<string, unknown> = {}) {
    return {
      name: "process-message",
      data: {
        instagramAccountId: "ig_456",
        messageId: "mid_collect",
        messageText: "I'd love to help!",
        senderId: "replier_42",
        storyId: "story_collect",
        ...data,
      },
      id: "message_job_collect",
      attemptsMade: 0,
    };
  }

  function expectNothingSent() {
    expect(mockSendDirectMessage).not.toHaveBeenCalled();
    expect(mockSendDirectMessageWithButton).not.toHaveBeenCalled();
    expect(mockSendDirectMessageWithLinkButton).not.toHaveBeenCalled();
    expect(mockSendPrivateReply).not.toHaveBeenCalled();
    expect(mockSendPrivateReplyWithButton).not.toHaveBeenCalled();
    expect(mockSendPrivateReplyWithLinkButton).not.toHaveBeenCalled();
    expect(mockSendProductEmail).not.toHaveBeenCalled();
    expect(mockQueueAdd).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    mockPrisma.automation.findMany.mockImplementation(
      async (args: { where: Record<string, unknown> }) =>
        "storyIds" in args.where ? [collectAutomation] : [keywordAutomation]
    );
    // No name known from earlier interactions; the lookup provides it.
    mockPrisma.dmLog.findFirst.mockResolvedValue(null);
    mockGetMessagingUsername.mockResolvedValue("story_fan");
  });

  it("logs the reply as COLLECTED and sends nothing", async () => {
    const processor = getProcessor();
    await processor(collectJob());

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledTimes(1);
    const call = mockPrisma.dmLog.upsert.mock.calls[0][0];
    expect(call.where).toEqual({
      automationId_commentId: {
        automationId: "auto_collect",
        commentId: "dm:mid_collect",
      },
    });
    expect(call.create).toEqual(
      expect.objectContaining({
        status: "COLLECTED",
        commenterId: "replier_42",
        commenterName: "story_fan",
        commentText: "I'd love to help!",
        dmSentAt: null,
        workspaceId: "workspace_123",
        instagramAccountId: "ig_account_row_1",
      })
    );
    expect(mockGetMessagingUsername).toHaveBeenCalledWith(
      "decrypted_token",
      "replier_42"
    );
    expectNothingSent();
  });

  it("uses no DM quota, rate-limit slot or follow check", async () => {
    const processor = getProcessor();
    await processor(collectJob());

    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expect(mockReleaseWorkspaceDMReservation).not.toHaveBeenCalled();
    expect(mockReserveDMSlot).not.toHaveBeenCalled();
    expect(mockGetUserFollowStatus).not.toHaveBeenCalled();
  });

  it("does not duplicate the log on a retried job", async () => {
    mockPrisma.dmLog.findUnique.mockResolvedValue({ status: "COLLECTED" });

    const processor = getProcessor();
    await processor({ ...collectJob(), attemptsMade: 1 });

    expect(mockPrisma.dmLog.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.create).not.toHaveBeenCalled();
    expect(mockGetMessagingUsername).not.toHaveBeenCalled();
    expectNothingSent();
  });

  it("still saves the reply when the username lookup fails", async () => {
    mockGetMessagingUsername.mockResolvedValue(null);

    const processor = getProcessor();
    await processor(collectJob());

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: "COLLECTED",
          commenterId: "replier_42",
          commenterName: null,
        }),
      })
    );
    expectNothingSent();
  });

  it("still saves the reply when the lookup throws or the token can't be read", async () => {
    mockDecryptToken.mockImplementation(() => {
      throw new Error("bad key");
    });

    const processor = getProcessor();
    await processor(collectJob());

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: "COLLECTED", commenterName: null }),
      })
    );
    expectNothingSent();
  });

  it("reuses a username already known for the sender instead of looking it up", async () => {
    mockPrisma.dmLog.findFirst.mockResolvedValue({ commenterName: "known_name" });

    const processor = getProcessor();
    await processor(collectJob());

    expect(mockGetMessagingUsername).not.toHaveBeenCalled();
    expect(mockPrisma.dmLog.upsert.mock.calls[0][0].create.commenterName).toBe(
      "known_name"
    );
  });

  it("does not fall through to DM-keyword campaigns when the reply says AI", async () => {
    mockMatchKeywords.mockReturnValue({ matched: true, matchedKeyword: "AI" });

    const processor = getProcessor();
    await processor(collectJob({ messageText: "AI" }));

    // Only the story lookup ran; the keyword campaigns were never consulted.
    expect(mockPrisma.automation.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.automation.findMany.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ storyIds: { has: "story_collect" } })
    );
    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.dmLog.upsert.mock.calls[0][0].where.automationId_commentId)
      .toEqual({ automationId: "auto_collect", commentId: "dm:mid_collect" });
    expectNothingSent();
  });

  it("logs and sends nothing even when the person owes an email to another campaign", async () => {
    mockPrisma.lead.findFirst.mockResolvedValue({
      id: "lead_pending",
      igUserId: "replier_42",
      username: "story_fan",
      email: null,
      status: "AWAITING_EMAIL",
      invalidReplies: 0,
      capturedAt: null,
      captureMessageId: null,
      productEmailedAt: null,
      automation: {
        ...mockAutomation,
        id: "auto_email",
        collectEmail: true,
        emailDelivery: "DM",
        emailPromptMessage: null,
        emailSubject: null,
        followUpEnabled: false,
      },
    });

    const processor = getProcessor();
    await processor(collectJob({ messageText: "jane@example.com" }));

    expect(mockPrisma.dmLog.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.dmLog.upsert.mock.calls[0][0].create.status).toBe("COLLECTED");
    // The reply was not taken as the email answer.
    expect(mockPrisma.lead.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.lead.update).not.toHaveBeenCalled();
    expectNothingSent();
  });

  it("ignores a collect-only campaign whose story isn't the one replied to", async () => {
    mockPrisma.automation.findMany.mockImplementation(
      async (args: { where: Record<string, unknown> }) =>
        "storyIds" in args.where ? [] : [keywordAutomation]
    );
    mockPrisma.dmLog.findFirst.mockResolvedValue({ commenterName: "story_fan" });

    const processor = getProcessor();
    await processor(collectJob({ storyId: "story_other", messageText: "AI" }));

    // Normal behaviour for other stories: falls through to the keyword campaign.
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
    expect(mockPrisma.dmLog.upsert.mock.calls.at(-1)?.[0].create.status).toBe("SENT");
  });

  it("excludes collect-only campaigns from general DM-keyword matching", async () => {
    mockPrisma.automation.findMany.mockResolvedValue([keywordAutomation]);
    mockPrisma.dmLog.findFirst.mockResolvedValue({ commenterName: "story_fan" });

    const processor = getProcessor();
    await processor(collectJob({ storyId: undefined, messageText: "AI" }));

    expect(mockPrisma.automation.findMany.mock.calls[0][0].where).toEqual(
      expect.objectContaining({ dmTriggerEnabled: true, collectOnly: false })
    );
    expect(mockSendDirectMessage).toHaveBeenCalledTimes(1);
  });

  it("never sends from a button tap on a collect-only campaign", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue(collectAutomation);

    const processor = getProcessor();
    await processor(
      createMockPostbackJob({
        instagramAccountId: "ig_456",
        userId: "replier_42",
        payload: "reveal:auto_collect",
      })
    );

    expect(mockReserveWorkspaceDMSend).not.toHaveBeenCalled();
    expectNothingSent();
  });
});
