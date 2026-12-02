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
import { EmptyState } from "@/components/ui/controls";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  MailIcon,
  MessageIcon,
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";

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

function instagramHandle(lead: Lead) {
  return lead.username ? `@${lead.username}` : `user ${lead.igUserId.slice(-6)}`;
}

/** How the link reached them, as a status chip. */
function DeliveryChip({ lead }: { lead: Lead }) {
  if (lead.status === "AWAITING_EMAIL") {
    return <span className="chip">Waiting</span>;
  }
  if (lead.productEmailedAt) {
    return <span className="chip chip-success">By email</span>;
  }
  if (lead.productEmailError) {
    return (
      <span className="chip chip-warning" title={lead.productEmailError}>
        In DM (email failed)
      </span>
    );
  }
  return <span className="chip chip-accent">In DM</span>;
}

export default function LeadsPage() {
  const toast = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [totals, setTotals] = useState({ captured: 0, awaiting: 0 });
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("CAPTURED");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [page, setPage] = useState(1);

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

  async function copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(message);
    } catch {
      // Clipboard can be blocked; the CSV export still works.
      toast("Couldn't copy. Use Export CSV instead.", "error");
    }
  }

  async function copyVisibleEmails() {
    const emails = leads.map((l) => l.email).filter(Boolean) as string[];
    if (emails.length === 0) {
      toast("No emails on this page to copy", "error");
      return;
    }
    await copyText(
      emails.join(", "),
      `Copied ${emails.length} email${emails.length === 1 ? "" : "s"}`
    );
  }

  function changeStatus(value: string) {
    setLoading(true);
    setStatusFilter(value);
    setPage(1);
  }

  function goToPage(next: number) {
    setLoading(true);
    setPage(next);
  }

  const isEmpty = !loading && totals.captured === 0 && totals.awaiting === 0;

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:max-w-xl">
        <StatTile
          icon={<MailIcon className="h-4 w-4" />}
          label="Emails collected"
          value={totals.captured}
          tone="accent"
          loading={loading && totals.captured === 0 && totals.awaiting === 0}
        />
        <StatTile
          icon={<MessageIcon className="h-4 w-4" />}
          label="Waiting for reply"
          value={totals.awaiting}
          tone="muted"
          loading={loading && totals.captured === 0 && totals.awaiting === 0}
        />
      </div>

      {isEmpty ? (
        <EmptyState
          icon={<MailIcon />}
          title="No emails yet"
          description={
            <>
              Turn on{" "}
              <span className="font-medium text-foreground">
                &ldquo;ask for their email first&rdquo;
              </span>{" "}
              in a campaign. Before sending the link, it asks for their email in
              the chat, saves the reply here, and then delivers the link.
            </>
          }
          action={
            <Link href="/campaigns" className="btn btn-primary">
              Go to campaigns
            </Link>
          }
        />
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
              <div
                role="group"
                aria-label="Filter by status"
                className="segmented self-start"
              >
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={statusFilter === f.value}
                    onClick={() => changeStatus(f.value)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {campaigns.length > 1 && (
                <select
                  value={campaignFilter}
                  onChange={(e) => {
                    setLoading(true);
                    setCampaignFilter(e.target.value);
                    setPage(1);
                  }}
                  className="input sm:w-56"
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
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              <button
                type="button"
                onClick={copyVisibleEmails}
                className="btn btn-secondary min-h-11"
              >
                <CopyIcon className="h-4 w-4" />
                Copy emails
              </button>
              <a
                href={`/api/leads?${exportParams}`}
                className="btn btn-primary min-h-11"
              >
                <DownloadIcon className="h-4 w-4" />
                Export CSV
              </a>
            </div>
          </div>

          {loading ? (
            <div className="card overflow-hidden" aria-busy="true" aria-label="Loading emails">
              <ul className="divide-y divide-border">
                {[...Array(6)].map((_, i) => (
                  <li key={i} className="space-y-2 px-4 py-4">
                    <div className="skeleton h-4 w-1/2" />
                    <div className="skeleton h-3 w-1/3" />
                  </li>
                ))}
              </ul>
            </div>
          ) : leads.length === 0 ? (
            <EmptyState
              icon={<MailIcon />}
              title="Nothing here for this filter"
              description="Try another status or campaign."
            />
          ) : (
            <div className="card overflow-hidden">
              <div className="hidden border-b border-border px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_10rem_8rem_2.75rem] lg:gap-4">
                <span>Email</span>
                <span>Instagram</span>
                <span>Campaign</span>
                <span>Link sent</span>
                <span className="text-right">Date</span>
                <span className="sr-only">Actions</span>
              </div>

              <ul className="divide-y divide-border">
                {leads.map((lead) => (
                  <li
                    key={lead.id}
                    className="flex items-start gap-2 px-4 py-3.5 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_10rem_8rem_2.75rem] lg:items-center lg:gap-4 lg:px-5"
                  >
                    {/* Email (both layouts) plus phone-only meta */}
                    <div className="min-w-0 flex-1">
                      {lead.email ? (
                        <p className="break-all text-sm font-semibold text-foreground lg:truncate lg:break-normal">
                          {lead.email}
                        </p>
                      ) : (
                        <p className="text-sm italic text-muted">waiting for reply</p>
                      )}
                      <p className="mt-0.5 truncate text-xs text-muted lg:hidden">
                        {instagramHandle(lead)} · {lead.automation.name}
                      </p>
                      <div className="mt-2 flex items-center gap-2 lg:hidden">
                        <DeliveryChip lead={lead} />
                        <span className="text-xs text-muted">
                          {formatDate(lead.capturedAt ?? lead.requestedAt)}
                        </span>
                      </div>
                    </div>

                    {/* Large-screen columns */}
                    <span className="hidden truncate text-sm text-muted lg:block">
                      {instagramHandle(lead)}
                    </span>
                    <span className="hidden truncate text-sm text-muted lg:block">
                      {lead.automation.name}
                    </span>
                    <span className="hidden lg:block">
                      <DeliveryChip lead={lead} />
                    </span>
                    <span className="hidden whitespace-nowrap text-right text-sm text-muted lg:block">
                      {formatDate(lead.capturedAt ?? lead.requestedAt)}
                    </span>

                    {lead.email ? (
                      <button
                        type="button"
                        onClick={() => copyText(lead.email ?? "", "Email copied")}
                        aria-label={`Copy ${lead.email}`}
                        className="-mr-2 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-surface-hover hover:text-foreground lg:m-0"
                      >
                        <CopyIcon className="h-4 w-4" />
                      </button>
                    ) : (
                      <span className="hidden lg:block" />
                    )}
                  </li>
                ))}
              </ul>

              {pagination && pagination.totalPages > 1 && (
                <PaginationBar pagination={pagination} page={page} onPage={goToPage} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
  tone,
  loading,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "accent" | "muted";
  loading: boolean;
}) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <span
          className={`grid h-7 w-7 place-items-center rounded-lg ${
            tone === "accent" ? "bg-accent-soft text-accent" : "bg-surface-hover text-muted"
          }`}
        >
          {icon}
        </span>
        <p className="truncate text-xs font-medium text-muted">{label}</p>
      </div>
      {loading ? (
        <div className="skeleton mt-3 h-8 w-16" />
      ) : (
        <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
          {value.toLocaleString()}
        </p>
      )}
    </div>
  );
}

function PaginationBar({
  pagination,
  page,
  onPage,
}: {
  pagination: Pagination;
  page: number;
  onPage: (page: number) => void;
}) {
  const from = (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-3 border-t border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between lg:px-5"
    >
      <p className="text-center text-xs text-muted sm:text-left">
        Showing {from}–{to} of {pagination.total} · Page {page} of{" "}
        {pagination.totalPages}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="btn btn-secondary min-h-11"
        >
          <ChevronLeftIcon className="h-4 w-4" />
          Previous
        </button>
        <button
          type="button"
          disabled={page >= pagination.totalPages}
          onClick={() => onPage(page + 1)}
          className="btn btn-secondary min-h-11"
        >
          Next
          <ChevronRightIcon className="h-4 w-4" />
        </button>
      </div>
    </nav>
  );
}
