import { NextRequest } from "next/server";
import { buildApiDocs } from "@/lib/api-docs";

/**
 * Public API reference in Markdown, so it can be handed to an agent as a URL.
 * It documents the endpoints only; it contains no keys or workspace data.
 */
export function GET(request: NextRequest) {
  const baseUrl = process.env.NEXTAUTH_URL || request.nextUrl.origin;
  return new Response(buildApiDocs(baseUrl), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
