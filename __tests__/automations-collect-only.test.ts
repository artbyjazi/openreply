import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockResolveWorkspace } = vi.hoisted(() => ({
  mockPrisma: {
    workspace: { findUnique: vi.fn() },
    instagramAccount: { findFirst: vi.fn() },
    automation: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    trackedLink: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  },
  mockResolveWorkspace: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/api-keys", () => ({ resolveWorkspace: mockResolveWorkspace }));
vi.mock("@/lib/workspace-access", () => ({ canManageWorkspace: () => true }));

import { POST, PATCH } from "../app/api/automations/route";

function post(body: Record<string, unknown>) {
  return POST(
    new NextRequest("https://app.test/api/automations", {
      method: "POST",
      body: JSON.stringify(body),
    })
  );
}

function patch(body: Record<string, unknown>) {
  return PATCH(
    new NextRequest("https://app.test/api/automations?id=auto_1", {
      method: "PATCH",
      body: JSON.stringify(body),
    })
  );
}

const storyCampaign = {
  name: "Story 1 (collect only)",
  instagramAccountId: "acct_1",
  storyIds: ["18488465263113937"],
  matchAnyWord: true,
};

const existingNormal = {
  id: "auto_1",
  workspaceId: "ws_1",
  collectOnly: false,
  storyIds: ["story_1"],
  postId: null,
  matchAnyPost: false,
  pendingNextReel: false,
  dmMessage: "Here you go {link}",
};

const existingCollect = {
  ...existingNormal,
  collectOnly: true,
  dmMessage: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockResolveWorkspace.mockResolvedValue({
    workspaceId: "ws_1",
    role: "ADMIN",
    userId: null,
    apiKeyId: "key_1",
  });
  mockPrisma.workspace.findUnique.mockResolvedValue({ id: "ws_1" });
  mockPrisma.instagramAccount.findFirst.mockResolvedValue({ id: "acct_1" });
  mockPrisma.automation.create.mockImplementation(async ({ data }) => ({
    id: "auto_new",
    ...data,
  }));
  mockPrisma.automation.update.mockImplementation(async ({ data }) => ({
    id: "auto_1",
    ...data,
  }));
});

describe("POST /api/automations — collect-only", () => {
  it("creates a collect-only story campaign without a DM message", async () => {
    const res = await post({ ...storyCampaign, collectOnly: true });
    expect(res.status).toBe(201);

    const data = mockPrisma.automation.create.mock.calls[0][0].data;
    expect(data.collectOnly).toBe(true);
    expect(data.dmMessage).toBe("");
    expect(data.storyIds).toEqual(["18488465263113937"]);
  });

  it("forces every messaging option off", async () => {
    const res = await post({
      ...storyCampaign,
      collectOnly: true,
      dmMessage: "This must not be sent",
      dmTriggerEnabled: true,
      requireFollow: true,
      followPromptMessage: "follow me",
      followUpEnabled: true,
      followUpMessage: "thanks",
      collectEmail: true,
      emailPromptMessage: "email?",
      emailDelivery: "BOTH",
      publicReplyEnabled: true,
      publicReplyMessages: ["sent!"],
      openingDmEnabled: true,
      openingDmMessage: "hi",
      openingDmButtonLabel: "tap",
      trackedDestinationUrl: "https://example.com",
    });
    expect(res.status).toBe(201);

    const data = mockPrisma.automation.create.mock.calls[0][0].data;
    expect(data).toEqual(
      expect.objectContaining({
        collectOnly: true,
        dmMessage: "",
        dmTriggerEnabled: false,
        requireFollow: false,
        followPromptMessage: null,
        followUpEnabled: false,
        followUpMessage: null,
        collectEmail: false,
        emailPromptMessage: null,
        emailDelivery: "DM",
        publicReplyEnabled: false,
        publicReplyMessages: [],
        openingDmEnabled: false,
        openingDmMessage: null,
      })
    );
    expect(data.trackedLinks).toBeUndefined();
  });

  it("rejects collect-only on a post campaign", async () => {
    const res = await post({
      name: "Post",
      postId: "media_1",
      keywords: ["AI"],
      collectOnly: true,
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.details.fieldErrors.collectOnly).toBeDefined();
    expect(mockPrisma.automation.create).not.toHaveBeenCalled();
  });

  it("rejects collect-only without stories", async () => {
    const res = await post({ name: "x", matchAnyPost: true, matchAnyWord: true, collectOnly: true });
    expect(res.status).toBe(400);
    expect(mockPrisma.automation.create).not.toHaveBeenCalled();
  });

  it("still requires a DM message for a normal campaign", async () => {
    const res = await post({ ...storyCampaign });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.details.fieldErrors.dmMessage).toBeDefined();

    const blank = await post({ ...storyCampaign, dmMessage: "   " });
    expect(blank.status).toBe(400);
    expect(mockPrisma.automation.create).not.toHaveBeenCalled();
  });

  it("creates a normal campaign as before", async () => {
    const res = await post({ ...storyCampaign, dmMessage: "Hi {username}" });
    expect(res.status).toBe(201);
    const data = mockPrisma.automation.create.mock.calls[0][0].data;
    expect(data.collectOnly).toBe(false);
    expect(data.dmMessage).toBe("Hi {username}");
  });
});

describe("PATCH /api/automations — collect-only", () => {
  it("turns collect-only on for a story campaign and forces messaging off", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue(existingNormal);
    const res = await patch({ collectOnly: true, requireFollow: true });
    expect(res.status).toBe(200);

    const data = mockPrisma.automation.update.mock.calls[0][0].data;
    expect(data).toEqual(
      expect.objectContaining({
        collectOnly: true,
        dmMessage: "",
        requireFollow: false,
        dmTriggerEnabled: false,
        publicReplyEnabled: false,
        collectEmail: false,
        followUpEnabled: false,
      })
    );
  });

  it("refuses to turn collect-only on for a post campaign", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue({
      ...existingNormal,
      storyIds: [],
      postId: "media_1",
    });
    const res = await patch({ collectOnly: true });
    expect(res.status).toBe(400);
    expect(mockPrisma.automation.update).not.toHaveBeenCalled();
  });

  it("refuses to move a collect-only campaign onto a post", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue(existingCollect);
    const res = await patch({ postId: "media_1" });
    expect(res.status).toBe(400);
    expect(mockPrisma.automation.update).not.toHaveBeenCalled();
  });

  it("requires a real DM message to turn collect-only off", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue(existingCollect);

    const withoutMessage = await patch({ collectOnly: false });
    expect(withoutMessage.status).toBe(400);
    const body = await withoutMessage.json();
    expect(body.details.fieldErrors.dmMessage).toBeDefined();

    const blank = await patch({ collectOnly: false, dmMessage: "  " });
    expect(blank.status).toBe(400);
    expect(mockPrisma.automation.update).not.toHaveBeenCalled();

    const withMessage = await patch({ collectOnly: false, dmMessage: "Here it is" });
    expect(withMessage.status).toBe(200);
    expect(mockPrisma.automation.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ collectOnly: false, dmMessage: "Here it is" })
    );
  });

  it("keeps a collect-only campaign silent on an unrelated edit (pause/resume)", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue(existingCollect);
    const res = await patch({ isActive: false, publicReplyEnabled: true });
    expect(res.status).toBe(200);
    expect(mockPrisma.automation.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ isActive: false, publicReplyEnabled: false, dmMessage: "" })
    );
  });

  it("leaves normal campaigns' edits alone", async () => {
    mockPrisma.automation.findFirst.mockResolvedValue(existingNormal);
    const res = await patch({ isActive: false });
    expect(res.status).toBe(200);
    expect(mockPrisma.automation.update.mock.calls[0][0].data).toEqual({ isActive: false });
  });
});
