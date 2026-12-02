/**
 * Workspace API keys, so agents and scripts can manage campaigns without a
 * browser session.
 *
 * A key looks like `or_<43 url-safe chars>` (256 bits of randomness). Only its
 * SHA-256 hash is stored, so a database leak doesn't leak usable keys, and the
 * plaintext is shown exactly once when it's created.
 *
 * Keys only work on routes that opt in by calling `resolveWorkspace(request)`.
 * Account-level actions (team members, connecting Instagram, managing keys
 * themselves) stay session-only, so a leaked key can't escalate.
 */

import { createHash, randomBytes } from "crypto";
import type { WorkspaceRole } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db/client";
import { getCurrentWorkspaceContext } from "@/lib/workspace-access";

const KEY_PREFIX = "or_";
// Shown in the key list so people can tell their keys apart.
const DISPLAY_PREFIX_LENGTH = 10;
// lastUsedAt is informational; don't write to the DB on every request.
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60 * 1000;

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function generateApiKey(): { key: string; prefix: string; keyHash: string } {
  const key = `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return {
    key,
    prefix: key.slice(0, DISPLAY_PREFIX_LENGTH),
    keyHash: hashApiKey(key),
  };
}

/** The bearer token from an Authorization header, if it's an OpenReply key. */
export function readBearerKey(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  return match[1];
}

export interface RequestWorkspace {
  workspaceId: string;
  role: WorkspaceRole;
  /** Set for browser sessions; null when authenticated by API key. */
  userId: string | null;
  apiKeyId: string | null;
}

async function authenticateApiKey(key: string): Promise<RequestWorkspace | null> {
  if (!key.startsWith(KEY_PREFIX)) return null;

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(key) },
    select: { id: true, workspaceId: true, revokedAt: true, lastUsedAt: true },
  });
  if (!apiKey || apiKey.revokedAt) return null;

  if (
    !apiKey.lastUsedAt ||
    Date.now() - apiKey.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS
  ) {
    await prisma.apiKey
      .update({ where: { id: apiKey.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
  }

  // Keys act as a workspace admin: they can manage campaigns, but the routes
  // that need an owner (or a human) don't accept keys at all.
  return {
    workspaceId: apiKey.workspaceId,
    role: "ADMIN",
    userId: null,
    apiKeyId: apiKey.id,
  };
}

/**
 * Who is making this request: an API key (Authorization: Bearer or_…) or the
 * signed-in user's session. A request that sends a key is judged on the key
 * alone, so a bad key is a clean 401 rather than silently using a cookie.
 */
export async function resolveWorkspace(
  request: Request
): Promise<RequestWorkspace | null> {
  const key = readBearerKey(request);
  if (key) return authenticateApiKey(key);

  const context = await getCurrentWorkspaceContext();
  if (!context) return null;
  return {
    workspaceId: context.workspaceId,
    role: context.role,
    userId: context.userId,
    apiKeyId: null,
  };
}
