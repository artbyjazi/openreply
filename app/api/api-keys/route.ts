import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { generateApiKey, readBearerKey } from "@/lib/api-keys";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";

// Key management is deliberately session-only: an API key can never list,
// create, or revoke keys, so a leaked key can't mint more of itself.
export const dynamic = "force-dynamic";

const MAX_ACTIVE_KEYS = 20;

async function requireAdminSession(request: NextRequest) {
  if (readBearerKey(request)) {
    return {
      error: NextResponse.json(
        { success: false, error: "API keys can't manage API keys. Sign in instead." },
        { status: 403 }
      ),
    };
  }
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return {
      error: NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      ),
    };
  }
  if (!canManageWorkspace(context.role)) {
    return {
      error: NextResponse.json(
        { success: false, error: "Only owners and admins can manage API keys" },
        { status: 403 }
      ),
    };
  }
  return { context };
}

export async function GET(request: NextRequest) {
  const { context, error } = await requireAdminSession(request);
  if (error) return error;

  const keys = await prisma.apiKey.findMany({
    where: { workspaceId: context.workspaceId, revokedAt: null },
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(
    { success: true, data: keys },
    { headers: { "Cache-Control": "no-store" } }
  );
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export async function POST(request: NextRequest) {
  const { context, error } = await requireAdminSession(request);
  if (error) return error;

  const parsed = createSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Give the key a name (up to 60 characters)" },
      { status: 400 }
    );
  }

  const activeCount = await prisma.apiKey.count({
    where: { workspaceId: context.workspaceId, revokedAt: null },
  });
  if (activeCount >= MAX_ACTIVE_KEYS) {
    return NextResponse.json(
      { success: false, error: `You can have up to ${MAX_ACTIVE_KEYS} keys. Revoke one first.` },
      { status: 400 }
    );
  }

  const { key, prefix, keyHash } = generateApiKey();
  const created = await prisma.apiKey.create({
    data: {
      workspaceId: context.workspaceId,
      name: parsed.data.name,
      prefix,
      keyHash,
      createdByUserId: context.userId,
    },
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true },
  });

  // The only time the plaintext key ever leaves the server.
  return NextResponse.json(
    { success: true, data: { ...created, key } },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(request: NextRequest) {
  const { context, error } = await requireAdminSession(request);
  if (error) return error;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json(
      { success: false, error: "Missing key id" },
      { status: 400 }
    );
  }

  const result = await prisma.apiKey.updateMany({
    where: { id, workspaceId: context.workspaceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) {
    return NextResponse.json(
      { success: false, error: "Key not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data: { revoked: true } });
}
