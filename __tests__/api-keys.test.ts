import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma, mockGetContext } = vi.hoisted(() => ({
  mockPrisma: {
    apiKey: { findUnique: vi.fn(), update: vi.fn() },
  },
  mockGetContext: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/workspace-access", () => ({
  getCurrentWorkspaceContext: mockGetContext,
}));

import {
  generateApiKey,
  hashApiKey,
  readBearerKey,
  resolveWorkspace,
} from "../lib/api-keys";

function req(headers: Record<string, string> = {}) {
  return new Request("https://app.test/api/automations", { headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.apiKey.update.mockResolvedValue({});
  mockGetContext.mockResolvedValue({
    userId: "user_1",
    workspaceId: "ws_session",
    role: "OWNER",
  });
});

describe("generateApiKey", () => {
  it("makes a prefixed, high-entropy key and stores only its hash", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.key).toMatch(/^or_[A-Za-z0-9_-]{43}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.prefix).toBe(a.key.slice(0, 10));
    expect(a.keyHash).toBe(hashApiKey(a.key));
    expect(a.keyHash).not.toContain(a.key);
  });
});

describe("readBearerKey", () => {
  it("reads a bearer token", () => {
    expect(readBearerKey(req({ authorization: "Bearer or_abc" }))).toBe("or_abc");
    expect(readBearerKey(req({ authorization: "bearer  or_abc" }))).toBe("or_abc");
  });
  it("ignores other schemes and missing headers", () => {
    expect(readBearerKey(req({ authorization: "Basic xyz" }))).toBeNull();
    expect(readBearerKey(req())).toBeNull();
  });
});

describe("resolveWorkspace", () => {
  it("uses the session when no key is sent", async () => {
    const ws = await resolveWorkspace(req());
    expect(ws).toEqual({
      workspaceId: "ws_session",
      role: "OWNER",
      userId: "user_1",
      apiKeyId: null,
    });
  });

  it("authenticates a valid key as a workspace admin", async () => {
    const { key, keyHash } = generateApiKey();
    mockPrisma.apiKey.findUnique.mockResolvedValue({
      id: "key_1",
      workspaceId: "ws_key",
      revokedAt: null,
      lastUsedAt: null,
    });

    const ws = await resolveWorkspace(req({ authorization: `Bearer ${key}` }));

    expect(mockPrisma.apiKey.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { keyHash } })
    );
    expect(ws).toEqual({
      workspaceId: "ws_key",
      role: "ADMIN",
      userId: null,
      apiKeyId: "key_1",
    });
    expect(mockPrisma.apiKey.update).toHaveBeenCalled();
  });

  it("rejects a revoked key without falling back to the session", async () => {
    mockPrisma.apiKey.findUnique.mockResolvedValue({
      id: "key_1",
      workspaceId: "ws_key",
      revokedAt: new Date(),
      lastUsedAt: null,
    });
    const ws = await resolveWorkspace(req({ authorization: "Bearer or_revoked" }));
    expect(ws).toBeNull();
    expect(mockGetContext).not.toHaveBeenCalled();
  });

  it("rejects unknown and malformed keys", async () => {
    mockPrisma.apiKey.findUnique.mockResolvedValue(null);
    expect(await resolveWorkspace(req({ authorization: "Bearer or_nope" }))).toBeNull();
    expect(await resolveWorkspace(req({ authorization: "Bearer sk_other" }))).toBeNull();
    expect(mockGetContext).not.toHaveBeenCalled();
  });

  it("doesn't rewrite lastUsedAt on every request", async () => {
    mockPrisma.apiKey.findUnique.mockResolvedValue({
      id: "key_1",
      workspaceId: "ws_key",
      revokedAt: null,
      lastUsedAt: new Date(),
    });
    await resolveWorkspace(req({ authorization: "Bearer or_recent" }));
    expect(mockPrisma.apiKey.update).not.toHaveBeenCalled();
  });
});
