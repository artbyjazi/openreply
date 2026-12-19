/**
 * Status chip for a DM log entry. Tone carries the state: sent is green,
 * failed is red, anything held back is amber, the rest are neutral.
 */

type Tone = "success" | "error" | "warning" | "neutral";

const statusConfig: Record<string, { tone: Tone; label: string }> = {
  SENT: { tone: "success", label: "Sent" },
  FAILED: { tone: "error", label: "Failed" },
  PENDING: { tone: "warning", label: "Pending" },
  SKIPPED_DEDUP: { tone: "neutral", label: "Dedup" },
  SKIPPED_RATE_LIMIT: { tone: "warning", label: "Rate limited" },
  SKIPPED_PLAN_LIMIT: { tone: "warning", label: "Skipped" },
  SKIPPED_NO_MATCH: { tone: "neutral", label: "No match" },
  // Saved by a collect-only campaign; nothing was sent.
  COLLECTED: { tone: "success", label: "Collected" },
};

const toneClass: Record<Tone, string> = {
  success: "chip-success",
  error: "chip-error",
  warning: "chip-warning",
  neutral: "",
};

const dotClass: Record<Tone, string> = {
  success: "bg-success",
  error: "bg-error",
  warning: "bg-warning",
  neutral: "bg-muted",
};

interface StatusBadgeProps {
  status: string;
}

export default function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusConfig[status] ?? statusConfig.PENDING;

  return (
    <span className={`chip shrink-0 ${toneClass[config.tone]}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dotClass[config.tone]}`} />
      {config.label}
    </span>
  );
}
