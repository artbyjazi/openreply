import { NextRequest, NextResponse } from "next/server";
import { resolveWorkspace } from "@/lib/api-keys";
import { prisma } from "@/lib/db/client";
import { LeadStatus } from "@/app/generated/prisma/client";
import { toCsv } from "@/lib/utils/csv";

// Leads are read-your-writes and private to the workspace; never cache them.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const workspaceId = (await resolveWorkspace(request))?.workspaceId;
  if (!workspaceId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const status = searchParams.get("status");
  const automationId = searchParams.get("automationId");
  const instagramAccountId = searchParams.get("instagramAccountId");
  const parsedStatus =
    status && Object.values(LeadStatus).includes(status as LeadStatus)
      ? (status as LeadStatus)
      : null;

  const where = {
    workspaceId,
    ...(parsedStatus ? { status: parsedStatus } : {}),
    ...(automationId && automationId !== "all" ? { automationId } : {}),
    ...(instagramAccountId && instagramAccountId !== "all"
      ? { instagramAccountId }
      : {}),
  };

  const include = {
    automation: { select: { id: true, name: true } },
    instagramAccount: { select: { username: true } },
  };

  if (searchParams.get("format") === "csv") {
    // The export is the email list, so only rows that actually have an email.
    const leads = await prisma.lead.findMany({
      where: { ...where, status: "CAPTURED", email: { not: null } },
      orderBy: { capturedAt: "desc" },
      include,
    });

    const csv = toCsv([
      ["email", "instagram_username", "campaign", "account", "captured_at"],
      ...leads.map((lead) => [
        lead.email ?? "",
        lead.username ?? "",
        lead.automation.name,
        lead.instagramAccount.username,
        lead.capturedAt?.toISOString() ?? "",
      ]),
    ]);

    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="emails-${date}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(searchParams.get("limit") ?? "25", 10) || 25)
  );

  const [leads, total, capturedCount, awaitingCount, campaigns] =
    await Promise.all([
      prisma.lead.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include,
      }),
      prisma.lead.count({ where }),
      prisma.lead.count({ where: { workspaceId, status: "CAPTURED" } }),
      prisma.lead.count({ where: { workspaceId, status: "AWAITING_EMAIL" } }),
      prisma.automation.findMany({
        where: { workspaceId, collectEmail: true },
        select: { id: true, name: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

  return NextResponse.json(
    {
      success: true,
      data: {
        leads,
        campaigns,
        totals: { captured: capturedCount, awaiting: awaitingCount },
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
