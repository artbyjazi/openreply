"use client";

import { useEffect, useState } from "react";
import StatusBadge from "@/components/status-badge";
import { CheckIcon, RefreshIcon } from "@/components/ui/icons";

interface DiagnosticsData {
  queueCounts: Record<string, number>;
  workerHealth: {
    healthy: boolean;
    ageMs: number | null;
    heartbeat: {
      checkedAt: string;
      hostname?: string;
      pid: number;
      startedAt?: string;
    } | null;
  };
  workerAlerts: Array<{
    level: string;
    message: string;
    jobId?: string;
    commentId?: string;
    createdAt: string;
  }>;
  webhookFailures: Array<{
    id: string;
    object: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
  dmFailures: Array<{
    id: string;
    status: string;
    commentId: string;
    commentText: string;
    errorMessage: string | null;
    updatedAt: string;
    automation: { name: string };
  }>;
  tokenRefreshFailures: Array<{
    id: string;
    message: string;
    createdAt: string;
  }>;
  operationalEvents: Array<{
    id: string;
    source: string;
    level: string;
    message: string;
    createdAt: string;
    resolvedAt: string | null;
  }>;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

/** Chip tone for a free-form log level ("error", "warn", "info"…). */
function levelChip(level: string) {
  const l = level.toLowerCase();
  if (l.startsWith("err") || l === "fatal" || l === "critical") return "chip-error";
  if (l.startsWith("warn")) return "chip-warning";
  if (l === "info" || l === "success") return "chip-accent";
  return "";
}

/** "All clear" line for a section with nothing to report. */
function AllClear({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success">
      <CheckIcon className="h-4 w-4" />
      {label}
    </p>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
        {count != null && count > 0 && (
          <span className="chip chip-error">{count}</span>
        )}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <li className="py-3 first:pt-0 last:pb-0">{children}</li>;
}

export default function DiagnosticsPage() {
  const [data, setData] = useState<DiagnosticsData | null>(null);
  const [loading, setLoading] = useState(true);

  async function refreshDiagnostics() {
    setLoading(true);
    const response = await fetch("/api/admin/diagnostics");
    const payload = await response.json();
    if (payload.success) {
      setData(payload.data);
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;

    async function loadInitialDiagnostics() {
      const response = await fetch("/api/admin/diagnostics");
      const payload = await response.json();
      if (active && payload.success) {
        setData(payload.data);
      }
      if (active) {
        setLoading(false);
      }
    }

    void loadInitialDiagnostics();

    return () => {
      active = false;
    };
  }, []);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-5xl space-y-6" aria-busy="true" aria-label="Loading diagnostics">
        <div className="skeleton h-5 w-64" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="card space-y-3 p-4 sm:p-5">
              <div className="skeleton h-3 w-20" />
              <div className="skeleton h-7 w-12" />
            </div>
          ))}
        </div>
        <div className="card space-y-3 p-4 sm:p-6">
          <div className="skeleton h-5 w-40" />
          <div className="skeleton h-12 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  const workerAgeSeconds =
    data?.workerHealth.ageMs == null
      ? null
      : Math.round(data.workerHealth.ageMs / 1000);
  const healthy = Boolean(data?.workerHealth.healthy);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Health, queues, webhook failures, and worker alerts.
        </p>
        <button
          type="button"
          onClick={() => void refreshDiagnostics()}
          disabled={loading}
          className="btn btn-secondary min-h-11 shrink-0 sm:min-h-10"
        >
          <RefreshIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Refreshing" : "Refresh"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        <div className="card col-span-2 p-4 sm:p-5 md:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">Worker</p>
            <span className={`chip ${healthy ? "chip-success" : "chip-warning"}`}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${healthy ? "bg-success" : "bg-warning"}`}
              />
              {healthy ? "Healthy" : "Needs attention"}
            </span>
          </div>
          <p className="mt-3 text-sm text-foreground">
            {workerAgeSeconds == null
              ? "No heartbeat found"
              : `Last heartbeat ${workerAgeSeconds}s ago`}
          </p>
          {data?.workerHealth.heartbeat?.hostname && (
            <p className="mt-1 truncate text-xs text-muted">
              {data.workerHealth.heartbeat.hostname} · pid{" "}
              {data.workerHealth.heartbeat.pid}
            </p>
          )}
        </div>
        {["waiting", "active", "delayed", "failed"].map((key) => {
          const value = data?.queueCounts[key] ?? 0;
          const alarming = key === "failed" && value > 0;
          return (
            <div key={key} className="card p-4 sm:p-5">
              <p className="text-xs font-medium capitalize text-muted">
                Queue {key}
              </p>
              <p
                className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${
                  alarming ? "text-error" : "text-foreground"
                }`}
              >
                {value.toLocaleString()}
              </p>
            </div>
          );
        })}
      </div>

      <Section title="Recent worker alerts" count={data?.workerAlerts.length}>
        {data?.workerAlerts.length ? (
          <ul className="divide-y divide-border">
            {data.workerAlerts.map((alert) => (
              <Row key={`${alert.createdAt}-${alert.jobId ?? alert.message}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
                    {alert.message}
                  </p>
                  <span className={`chip shrink-0 ${levelChip(alert.level)}`}>
                    {alert.level}
                  </span>
                </div>
                <p className="mt-1 break-all text-xs text-muted">
                  {formatDate(alert.createdAt)}
                  {alert.commentId ? ` · ${alert.commentId}` : ""}
                </p>
              </Row>
            ))}
          </ul>
        ) : (
          <AllClear label="No worker alerts recorded." />
        )}
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Campaign DM failures and skips" count={data?.dmFailures.length}>
          {data?.dmFailures.length ? (
            <ul className="divide-y divide-border">
              {data.dmFailures.map((item) => (
                <Row key={item.id}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                      {item.automation.name}
                    </p>
                    <StatusBadge status={item.status} />
                  </div>
                  <p className="mt-1 truncate text-xs text-muted">
                    {item.commentText}
                  </p>
                  {item.errorMessage && (
                    <p className="mt-2 break-words rounded-lg bg-error-soft px-3 py-2 text-xs text-error">
                      {item.errorMessage}
                    </p>
                  )}
                </Row>
              ))}
            </ul>
          ) : (
            <AllClear label="No DM failures or skips." />
          )}
        </Section>

        <Section title="Webhook failures" count={data?.webhookFailures.length}>
          {data?.webhookFailures.length ? (
            <ul className="divide-y divide-border">
              {data.webhookFailures.map((event) => (
                <Row key={event.id}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                      {event.object ?? "Instagram webhook"}
                    </p>
                    <span className="chip chip-error shrink-0">Failed</span>
                  </div>
                  <p className="mt-1 break-words text-xs text-error">
                    {event.errorMessage ?? "Unknown error"}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {formatDate(event.createdAt)}
                  </p>
                </Row>
              ))}
            </ul>
          ) : (
            <AllClear label="No failed webhook events." />
          )}
        </Section>
      </div>

      <Section title="Token refresh failures" count={data?.tokenRefreshFailures.length}>
        {data?.tokenRefreshFailures.length ? (
          <ul className="divide-y divide-border">
            {data.tokenRefreshFailures.map((event) => (
              <Row key={event.id}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
                    {event.message}
                  </p>
                  <span className="chip chip-error shrink-0">Failed</span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {formatDate(event.createdAt)}
                </p>
              </Row>
            ))}
          </ul>
        ) : (
          <AllClear label="No token refresh failures." />
        )}
      </Section>

      <Section title="Operational event timeline">
        {data?.operationalEvents.length ? (
          <ul className="divide-y divide-border">
            {data.operationalEvents.map((event) => (
              <Row key={event.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`chip ${levelChip(event.level)}`}>{event.level}</span>
                  <span className="text-xs font-semibold text-muted">{event.source}</span>
                  {event.resolvedAt && (
                    <span className="chip chip-success">Resolved</span>
                  )}
                  <span className="ml-auto text-xs text-muted">
                    {formatDate(event.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 break-words text-sm text-foreground">{event.message}</p>
              </Row>
            ))}
          </ul>
        ) : (
          <AllClear label="No operational events recorded." />
        )}
      </Section>
    </div>
  );
}
