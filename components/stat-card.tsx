/**
 * Stat Card
 *
 * A metric tile: small label, big number, and an optional secondary line
 * (context like "3 today") or trend. Sized so two sit side by side on a phone.
 */

interface StatCardProps {
  label: string;
  value: string | number;
  /** Muted context under the number, e.g. "12 today". */
  hint?: string;
  trend?: string;
  trendUp?: boolean;
}

export default function StatCard({ label, value, hint, trend, trendUp }: StatCardProps) {
  return (
    <div className="card flex min-w-0 flex-col p-4 sm:p-5">
      <p className="truncate text-xs font-medium text-muted sm:text-sm">{label}</p>
      <p className="mt-1.5 truncate text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">
        {value}
      </p>
      {trend && (
        <p className={`mt-1 text-xs font-medium ${trendUp ? "text-success" : "text-error"}`}>
          {trendUp ? "Up" : "Down"} {trend}
        </p>
      )}
      {hint && !trend && <p className="mt-1 truncate text-xs text-muted">{hint}</p>}
    </div>
  );
}
