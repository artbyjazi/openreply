"use client";

/**
 * Emails Page
 *
 * Everyone an email-gated campaign asked for their email: the addresses
 * collected so far, who is still being waited on, and a CSV export of the
 * list for use in any email tool.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface Lead {
  id: string;
  igUserId: string;
  username: string | null;
  email: string | null;
  status: "AWAITING_EMAIL" | "CAPTURED";
  requestedAt: string;
  capturedAt: string | null;
  productEmailedAt: string | null;
  productEmailError: string | null;
  automation: { id: string; name: string };
  instagramAccount: { username: string };
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const STATUS_FILTERS = [
  { value: "CAPTURED", label: "Collected" },
  { value: "AWAITING_EMAIL", label: "Waiting for reply" },
  { value: "ALL", label: "All" },
];

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [totals, setTotals] = useState({ captured: 0, awaiting: 0 });
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("CAPTURED");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [copied, setCopied] = useState(false);

  const fetchLeads = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: "25" });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (campaignFilter !== "all") params.set("automationId", campaignFilter);
      const res = await fetch(`/api/leads?${params}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        setLeads(data.data.leads);
        setCampaigns(data.data.campaigns);
        setTotals(data.data.totals);
        setPagination(data.data.pagination);
      }
    } catch (err) {
      console.error("Failed to fetch emails:", err);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, campaignFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchLeads();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchLeads]);

  const exportParams = new URLSearchParams({ format: "csv" });
  if (campaignFilter !== "all") exportParams.set("automationId", campaignFilter);

  async function copyVisibleEmails() {
    const emails = leads.map((l) => l.email).filter(Boolean).join(", ");
    if (!emails) return;
    try {
      await navigator.clipboard.writeText(emails);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; the CSV export still works.
    }
  }

  const isEmpty = !loading && totals.captured === 0 && totals.awaiting === 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:max-w-md">
        <div className="panel rounded p-4">
          <p className="text-xs text-muted">Emails collected</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">
            {totals.captured.toLocaleString()}
          </p>
        </div>
        <div className="panel rounded p-4">
          <p className="text-xs text-muted">Waiting for reply</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">
            {totals.awaiting.toLocaleString()}
          </p>
        </div>
      </div>

      {isEmpty ? (
        <div className="panel rounded px-6 py-12 text-center">
          <p className="text-sm font-medium text-foreground">No emails yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            Turn on <span className="text-foreground">&ldquo;ask for their email first&rdquo;</span>{" "}
            in a campaign. Before sending the link, it asks for their email in the
            chat, saves the reply here, and then delivers the link.
          </p>
          <Link
            href="/campaigns"
            className="mt-5 inline-flex rounded bg-accent px-4 py-2 text-sm font-semibold text-white"
          >
            Go to campaigns
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => {
                    setLoading(true);
                    setStatusFilter(f.value);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    statusFilter === f.value
                      ? "bg-accent/15 text-accent border border-accent/20"
                      : "bg-surface text-muted border border-border hover:border-border-hover hover:text-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {campaigns.length > 1 && (
                <select
                  value={campaignFilter}
                  onChange={(e) => {
                    setLoading(true);
                    setCampaignFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-foreground focus:border-accent/40 focus:outline-none"
                  aria-label="Filter by campaign"
                >
                  <option value="all">All campaigns</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={copyVisibleEmails}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted hover:border-border-hover hover:text-foreground"
              >
                {copied ? "Copied" : "Copy emails"}
              </button>
              <a
                href={`/api/leads?${exportParams}`}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
              >
                Export CSV
              </a>
            </div>
          </div>

          <div className="panel rounded overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    {["Email", "Instagram", "Campaign", "Link sent", "Date"].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-4 text-xs font-semibold text-muted uppercase tracking-wider sm:px-6"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading &&
                    [...Array(5)].map((_, i) => (
                      <tr key={i}>
                        <td colSpan={5} className="px-4 py-4 sm:px-6">
                          <div className="h-4 bg-surface-hover rounded" />
                        </td>
                      </tr>
                    ))}
                  {!loading && leads.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center text-muted sm:px-6">
                        Nothing here for this filter
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    leads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-surface-hover/50 transition-colors">
                        <td className="px-4 py-4 sm:px-6">
                          {lead.email ? (
                            <span className="font-medium text-foreground break-all">
                              {lead.email}
                            </span>
                          ) : (
                            <span className="text-muted italic">waiting for reply</span>
                          )}
                        </td>
                        <td className="px-4 py-4 sm:px-6">
                          <span className="text-muted">
                            {lead.username ? `@${lead.username}` : `user ${lead.igUserId.slice(-6)}`}
                          </span>
                        </td>
                        <td className="px-4 py-4 sm:px-6">
                          <span className="text-muted">{lead.automation.name}</span>
                        </td>
                        <td className="px-4 py-4 sm:px-6">
                          <span
                            className="text-muted"
                            title={lead.productEmailError ?? undefined}
                          >
                            {lead.status === "AWAITING_EMAIL"
                              ? "—"
                              : lead.productEmailedAt
                                ? "By email"
                                : lead.productEmailError
                                  ? "In DM (email failed)"
                                  : "In DM"}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-muted whitespace-nowrap sm:px-6">
                          {formatDate(lead.capturedAt ?? lead.requestedAt)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {pagination && pagination.totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 border-t border-border sm:px-6">
                <p className="text-xs text-muted">
                  Showing {(pagination.page - 1) * pagination.limit + 1}–
                  {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
                  {pagination.total}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => {
                      setLoading(true);
                      setPage(page - 1);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted border border-border hover:text-foreground hover:border-border-hover transition-all disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Previous
                  </button>
                  <span className="text-xs text-muted px-2">
                    {page} / {pagination.totalPages}
                  </span>
                  <button
                    disabled={page >= pagination.totalPages}
                    onClick={() => {
                      setLoading(true);
                      setPage(page + 1);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted border border-border hover:text-foreground hover:border-border-hover transition-all disabled:opacity-30 disabled:pointer-events-none"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
