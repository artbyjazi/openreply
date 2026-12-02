"use client";

/**
 * Form controls sized for thumbs: every row is at least 44px tall and the
 * whole row is the tap target, not just the little switch or dot.
 */

import { CheckIcon } from "./icons";

export function Switch({
  on,
  onToggle,
  label,
}: {
  on: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
        on ? "bg-accent" : "bg-border-hover"
      }`}
    >
      <span
        className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          on ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

/** A labelled row with a switch on the right; tapping anywhere toggles it. */
export function SwitchRow({
  on,
  onToggle,
  title,
  description,
  children,
}: {
  on: boolean;
  onToggle: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Extra settings revealed while the switch is on. */
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-2xl border transition-colors ${
        on ? "border-accent/40 bg-accent-soft/40" : "border-border bg-surface"
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3"
      >
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{title}</p>
          {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        </div>
        <span onClick={(e) => e.stopPropagation()}>
          <Switch on={on} onToggle={onToggle} />
        </span>
      </div>
      {on && children && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </div>
  );
}

/** A selectable card used like a radio button. */
export function OptionCard({
  checked,
  onSelect,
  icon,
  title,
  description,
}: {
  checked: boolean;
  onSelect: () => void;
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all ${
        checked
          ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
          : "border-border bg-surface hover:border-border-hover"
      }`}
    >
      {icon && (
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
            checked ? "bg-accent text-accent-fg" : "bg-surface-hover text-muted"
          }`}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        {description && (
          <span className="mt-0.5 block text-xs text-muted">{description}</span>
        )}
      </span>
      <span
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors ${
          checked ? "border-accent bg-accent text-white" : "border-border-hover"
        }`}
      >
        {checked && <CheckIcon className="h-3 w-3" strokeWidth={3} />}
      </span>
    </button>
  );
}

/** Page heading with optional subtitle and actions (stacks on phones). */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Friendly empty state with an optional call to action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      {icon && (
        <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          {icon}
        </span>
      )}
      <p className="text-base font-semibold text-foreground">{title}</p>
      {description && (
        <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
