"use client";

/**
 * DM Logs Page
 *
 * Filterable, paginated list of DM logs. Phones get a compact list of cards;
 * large screens get the same rows laid out as table columns. Tapping a row
 * opens a sheet with the full comment and any error.
 */

import { useEffect, useState, useCallback } from "react";
import AccountSelect, { type AccountOption } from "@/components/account-select";
import StatusBadge from "@/components/status-badge";
import Sheet from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/controls";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
} from "@/components/ui/icons";

interface DmLog {
  id: string;
  commenterId: string;
  commenterName: string | null;
  commentText: string;
  status: string;
  errorMessage: string | null;
  createdAt: string;
  automation: { name: string; keywords: string[] };
  instagramAccount: { username: string };
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "SENT", label: "Sent" },
  { value: "COLLECTED", label: "Collected" },
  { value: "FAILED", label: "Failed" },
  { value: "PENDING", label: "Pending" },
  { value: "SKIPPED_RATE_LIMIT", label: "Rate limited" },
  { value: "SKIPPED_PLAN_LIMIT", label: "Plan limit" },
  { value: "SKIPPED_DEDUP", label: "Duplicate" },
];

function commenterHandle(log: DmLog) {
  return `@${log.commenterName ?? log.commenterId.slice(0, 8)}`;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-semibold uppercase text-accent lg:hidden"
    >
      {name.replace(/^@/, "").charAt(0) || "?"}
    </span>
  );
}

export default function LogsPage() {
  const [logs, setLogs] = useState<DmLog[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<DmLog | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: "20" });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (selectedAccountId !== "all") {
        params.set("instagramAccountId", selectedAccountId);
      }

      const res = await fetch(`/api/logs?${params}`);
      const data = await res.json();
      if (data.success) {
        setLogs(data.data.logs);
        setPagination(data.data.pagination);
      }
    } catch (err) {
      console.error("Failed to fetch logs:", err);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, selectedAccountId]);

  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then((res) => res.json())
      .then((payload) => {
        if (payload.success) setAccounts(payload.data.instagramAccounts ?? []);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchLogs();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchLogs]);

  function handleFilterChange(status: string) {
    setLoading(true);
    setStatusFilter(status);
    setPage(1);
  }

  function handleAccountChange(accountId: string) {
    setLoading(true);
    setSelectedAccountId(accountId);
    setPage(1);
  }

  function goToPage(next: number) {
    setLoading(true);
    setPage(next);
  }

  const filtered = statusFilter !== "ALL" || selectedAccountId !== "all";

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div
          role="group"
          aria-label="Filter by status"
          className="segmented self-start"
        >
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={statusFilter === filter.value}
              onClick={() => handleFilterChange(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
        {accounts.length > 1 && (
          <AccountSelect
            accounts={accounts}
            value={selectedAccountId}
            onChange={handleAccountChange}
          />
        )}
      </div>

      {loading ? (
        <div className="card overflow-hidden" aria-busy="true" aria-label="Loading logs">
          <ul className="divide-y divide-border">
            {[...Array(6)].map((_, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-4">
                <span className="skeleton h-10 w-10 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="skeleton h-4 w-1/3" />
                  <div className="skeleton h-3 w-2/3" />
                </div>
                <span className="skeleton h-6 w-16 rounded-full" />
              </li>
            ))}
          </ul>
        </div>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<ListIcon />}
          title={filtered ? "No logs match this filter" : "No DMs sent yet"}
          description={
            filtered
              ? "Try another status or account."
              : "When someone comments a keyword on one of your campaigns, every DM attempt shows up here."
          }
          action={
            filtered ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  handleFilterChange("ALL");
                  setSelectedAccountId("all");
                }}
              >
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="card overflow-hidden">
          {/* Column headings, large screens only. */}
          <div className="hidden border-b border-border px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_minmax(0,1.2fr)_7.5rem_8rem] lg:gap-4">
            <span>Commenter</span>
            <span>Comment</span>
            <span>Campaign</span>
            <span>Status</span>
            <span className="text-right">Time</span>
          </div>

          <ul className="divide-y divide-border">
            {logs.map((log) => (
              <li key={log.id}>
                <button
                  type="button"
                  onClick={() => setSelectedLog(log)}
                  className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_minmax(0,1.2fr)_7.5rem_8rem] lg:items-center lg:gap-4 lg:px-5"
                >
                  {/* Phone layout */}
                  <Avatar name={commenterHandle(log)} />
                  <span className="min-w-0 flex-1 lg:hidden">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {commenterHandle(log)}
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {formatTime(log.createdAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {log.commentText}
                    </span>
                    <span className="mt-2 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-muted">
                        {log.automation.name}
                        {accounts.length > 1 && ` · @${log.instagramAccount.username}`}
                      </span>
                      <StatusBadge status={log.status} />
                    </span>
                  </span>

                  {/* Large-screen columns */}
                  <span className="hidden min-w-0 lg:block">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {commenterHandle(log)}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      to @{log.instagramAccount.username}
                    </span>
                  </span>
                  <span className="hidden truncate text-sm text-muted lg:block">
                    {log.commentText}
                  </span>
                  <span className="hidden truncate text-sm text-muted lg:block">
                    {log.automation.name}
                  </span>
                  <span className="hidden lg:block">
                    <StatusBadge status={log.status} />
                  </span>
                  <span className="hidden whitespace-nowrap text-right text-sm text-muted lg:block">
                    {formatTime(log.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {pagination && pagination.totalPages > 1 && (
            <PaginationBar
              pagination={pagination}
              page={page}
              onPage={goToPage}
            />
          )}
        </div>
      )}

      <Sheet
        open={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? commenterHandle(selectedLog) : ""}
        description={selectedLog ? formatTime(selectedLog.createdAt) : undefined}
        footer={
          <button
            type="button"
            className="btn btn-secondary btn-lg w-full"
            onClick={() => setSelectedLog(null)}
          >
            Done
          </button>
        }
      >
        {selectedLog && <LogDetails log={selectedLog} />}
      </Sheet>
    </div>
  );
}

function LogDetails({ log }: { log: DmLog }) {
  return (
    <div className="space-y-5">
      <div>
        <p className="label mb-1.5">Comment</p>
        <p className="whitespace-pre-wrap break-words rounded-xl bg-surface-sunken px-4 py-3 text-sm text-foreground">
          {log.commentText || <span className="text-muted">No text</span>}
        </p>
      </div>

      {log.errorMessage && (
        <div>
          <p className="label mb-1.5">Error</p>
          <p className="whitespace-pre-wrap break-words rounded-xl bg-error-soft px-4 py-3 text-sm text-error">
            {log.errorMessage}
          </p>
        </div>
      )}

      <dl className="divide-y divide-border rounded-xl border border-border">
        <DetailRow label="Status">
          <StatusBadge status={log.status} />
        </DetailRow>
        <DetailRow label="Campaign">{log.automation.name}</DetailRow>
        {log.automation.keywords.length > 0 && (
          <DetailRow label="Keywords">
            <span className="flex flex-wrap justify-end gap-1.5">
              {log.automation.keywords.map((keyword) => (
                <span key={keyword} className="chip">
                  {keyword}
                </span>
              ))}
            </span>
          </DetailRow>
        )}
        <DetailRow label="Account">@{log.instagramAccount.username}</DetailRow>
        <DetailRow label="Commenter ID">
          <span className="font-mono text-xs">{log.commenterId}</span>
        </DetailRow>
        <DetailRow label="Time">{new Date(log.createdAt).toLocaleString()}</DetailRow>
      </dl>
    </div>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-sm text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm text-foreground">
        {children}
      </dd>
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
