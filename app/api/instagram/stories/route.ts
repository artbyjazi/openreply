import { NextRequest, NextResponse } from "next/server";
import { resolveWorkspace } from "@/lib/api-keys";
import { getWorkspaceInstagramAccount } from "@/lib/instagram-accounts";
import { getActiveStories } from "@/lib/meta/client";
import { decryptToken } from "@/lib/meta/oauth";

// Stories expire after 24 hours, so this list must always be live.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const workspaceId = (await resolveWorkspace(request))?.workspaceId;
  if (!workspaceId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  const account = await getWorkspaceInstagramAccount(
    workspaceId,
    request.nextUrl.searchParams.get("instagramAccountId")
  );

  if (!account) {
    return NextResponse.json(
      {
        success: false,
        error: "Instagram account not connected. Please connect your account first.",
      },
      { status: 400 }
    );
  }

  try {
    const stories = await getActiveStories(decryptToken(account.accessToken));
    return NextResponse.json(
      { success: true, data: stories },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[Instagram Stories] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch your stories" },
      { status: 500 }
    );
  }
}
