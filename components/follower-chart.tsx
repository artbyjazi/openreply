"use client";

/**
 * Followers Over Time
 *
 * Single-series line chart over stored daily snapshots. Deliberately separate
 * from the Overview stat tiles: those sum the selected posts, while this is an
 * account-level total that ignores the post range.
 *
 * History depth is limited by what has been snapshotted — Instagram only serves
 * ~30 days of account insights, so earlier days exist only if this instance was
 * already running then.
 */

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartIcon } from "@/components/ui/icons";

export interface FollowerChartPoint {
  date: string;
  followers: number;
  delta: number | null;
}

// Theme tokens (globals.css), so the chart follows light/dark mode.
const SERIES_COLOR = "var(--accent)";
const GRID_COLOR = "var(--border)";
const AXIS_TEXT = "var(--muted)";

function formatCompact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatSigned(n: number): string {
  return `${n > 0 ? "+" : ""}${n.toLocaleString()}`;
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: FollowerChartPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;

  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="text-muted">{formatDay(point.date)}</p>
      <p className="mt-0.5 font-semibold text-foreground tabular-nums">
        {point.followers.toLocaleString()} followers
      </p>
      {point.delta !== null && point.delta !== 0 && (
        <p className={`tabular-nums ${point.delta > 0 ? "text-success" : "text-error"}`}>
          {formatSigned(point.delta)} that day
        </p>
      )}
    </div>
  );
}

export default function FollowerChart({
  data,
  followers,
}: {
  data: FollowerChartPoint[];
  followers: number | null;
}) {
  const [showTable, setShowTable] = useState(false);

  const current = followers ?? data.at(-1)?.followers ?? null;

  // Net change across the whole visible window, shown once in the header rather
  // than labelling every point.
  const net =
    data.length > 1 ? data[data.length - 1].followers - data[0].followers : null;

  return (
    <section className="card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground sm:text-base">
            Followers
          </h2>
          <p className="mt-1 text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">
            {current === null ? "—" : current.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs text-muted sm:text-sm">
            {current === null ? (
              "Follower count unavailable"
            ) : net !== null ? (
              <>
                <span
                  className={`font-semibold tabular-nums ${net >= 0 ? "text-success" : "text-error"}`}
                >
                  {formatSigned(net)}
                </span>{" "}
                over {data.length} days
              </>
            ) : (
              "Current total"
            )}
          </p>
        </div>
        {data.length > 1 && (
          <div className="segmented" role="group" aria-label="Follower view">
            <button
              type="button"
              aria-pressed={!showTable}
              onClick={() => setShowTable(false)}
            >
              Chart
            </button>
            <button
              type="button"
              aria-pressed={showTable}
              onClick={() => setShowTable(true)}
            >
              Table
            </button>
          </div>
        )}
      </div>

      {data.length < 2 ? (
        <div className="mt-5 flex flex-col items-center rounded-xl bg-surface-sunken px-4 py-8 text-center">
          <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
            <ChartIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-foreground">
            Collecting follower history
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            {data.length === 0
              ? "No snapshots recorded yet."
              : "One day recorded so far."}{" "}
            A point is added daily — the chart appears once there are at least
            two.
          </p>
        </div>
      ) : showTable ? (
        <div className="mt-4 max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface">
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="px-3 py-2 text-right font-medium">Followers</th>
                <th className="py-2 pl-3 text-right font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((p) => (
                <tr key={p.date} className="border-b border-border last:border-0">
                  <td className="py-2.5 pr-3 text-foreground">{formatDay(p.date)}</td>
                  <td className="px-3 py-2.5 text-right text-foreground tabular-nums">
                    {p.followers.toLocaleString()}
                  </td>
                  <td
                    className={`py-2.5 pl-3 text-right tabular-nums ${
                      p.delta === null || p.delta === 0
                        ? "text-muted"
                        : p.delta > 0
                          ? "text-success"
                          : "text-error"
                    }`}
                  >
                    {p.delta === null ? "—" : formatSigned(p.delta)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="-mx-1 mt-5 h-52 sm:mx-0 sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID_COLOR} strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickFormatter={formatDay}
                tick={{ fill: AXIS_TEXT, fontSize: 11 }}
                stroke={GRID_COLOR}
                tickLine={false}
                axisLine={false}
                minTickGap={28}
                tickMargin={8}
              />
              <YAxis
                tickFormatter={formatCompact}
                tick={{ fill: AXIS_TEXT, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={44}
                // Followers rarely start near zero, so a zero baseline would
                // flatten the line into a straight edge.
                domain={["dataMin - 5", "dataMax + 5"]}
              />
              <Tooltip
                content={<ChartTooltip />}
                cursor={{ stroke: GRID_COLOR, strokeWidth: 1 }}
              />
              <Area
                type="monotone"
                dataKey="followers"
                stroke={SERIES_COLOR}
                strokeWidth={2}
                fill={SERIES_COLOR}
                fillOpacity={0.08}
                dot={false}
                activeDot={{
                  r: 4,
                  fill: SERIES_COLOR,
                  stroke: "var(--surface)",
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
