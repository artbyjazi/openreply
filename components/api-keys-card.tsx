"use client";

/**
 * Settings → API keys. Create a key for an agent, see it once, copy a ready
 * setup block to paste into the agent, and revoke keys you no longer use.
 */

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import {
  CheckIcon,
  CopyIcon,
  ExternalIcon,
  KeyIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/ui/icons";

interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

function formatDate(value: string | null) {
  if (!value) return "Never used";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ApiKeysCard() {
  const toast = useToast();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/api-keys", { cache: "no-store" });
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      const data = await res.json();
      if (data.success) setKeys(data.data);
    } catch {
      // Leave the list empty; creating still works.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const docsUrl = `${origin}/api/docs`;

  async function createKey(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || "My agent" }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error ?? "Couldn't create the key");
        return;
      }
      setNewKey({ name: data.data.name, key: data.data.key });
      setName("");
      void load();
    } catch {
      setError("Couldn't create the key");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(key: ApiKey) {
    if (
      !window.confirm(
        `Revoke "${key.name}"? Anything using it will stop working immediately.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/api-keys?id=${encodeURIComponent(key.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (data.success) {
      setKeys((prev) => prev.filter((k) => k.id !== key.id));
      toast("Key revoked");
    } else {
      toast(data.error ?? "Couldn't revoke the key", "error");
    }
  }

  async function copy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(message);
    } catch {
      toast("Copy failed. Select the text and copy it manually.", "error");
    }
  }

  const agentSetup = newKey
    ? [
        "You can manage my Instagram DM automations through the OpenReply API.",
        `API docs (read these first): ${docsUrl}`,
        `Base URL: ${origin}/api`,
        `API key: ${newKey.key}`,
        "Send it on every request as the header: Authorization: Bearer <API key>",
        "Keep the key secret. Ask me before deleting campaigns.",
      ].join("\n")
    : "";

  return (
    <section className="card p-4 sm:p-6">
      <div className="mb-4 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <KeyIcon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">API keys</h2>
          <p className="mt-0.5 text-sm text-muted">
            Let your AI agents and scripts create and manage campaigns. Keys can&apos;t
            change your team, Instagram connection, or other keys.
          </p>
        </div>
      </div>

      {forbidden ? (
        <p className="text-sm text-muted">
          Only workspace owners and admins can manage API keys.
        </p>
      ) : (
        <div className="space-y-4">
          {newKey && (
            <div className="space-y-3 rounded-2xl border border-success/30 bg-success-soft p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-success">
                <CheckIcon className="h-4 w-4" /> &ldquo;{newKey.name}&rdquo; created.
                Copy it now; it won&apos;t be shown again.
              </p>
              <div className="flex items-stretch gap-2">
                <code className="min-w-0 flex-1 break-all rounded-xl border border-border bg-surface px-3 py-2.5 font-mono text-xs">
                  {newKey.key}
                </code>
                <button
                  type="button"
                  onClick={() => copy(newKey.key, "Key copied")}
                  className="btn btn-secondary shrink-0"
                  aria-label="Copy key"
                >
                  <CopyIcon className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => copy(agentSetup, "Agent setup copied")}
                  className="btn btn-primary flex-1"
                >
                  <CopyIcon className="h-4 w-4" /> Copy setup for your agent
                </button>
                <button
                  type="button"
                  onClick={() => setNewKey(null)}
                  className="btn btn-ghost"
                >
                  Done
                </button>
              </div>
              <p className="hint">
                The setup text includes the key, the API address, and a link to the
                docs. Paste it into your agent&apos;s instructions.
              </p>
            </div>
          )}

          <form onSubmit={createKey} className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="api-key-name">
              Key name
            </label>
            <input
              id="api-key-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name it, e.g. Muse"
              maxLength={60}
              className="input sm:flex-1"
            />
            <button type="submit" disabled={creating} className="btn btn-primary">
              <PlusIcon className="h-4 w-4" />
              {creating ? "Creating…" : "Create key"}
            </button>
          </form>
          {error && <p className="text-sm text-error">{error}</p>}

          {loading ? (
            <div className="skeleton h-14" />
          ) : keys.length > 0 ? (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              {keys.map((key) => (
                <li key={key.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{key.name}</p>
                    <p className="truncate text-xs text-muted">
                      <span className="font-mono">{key.prefix}…</span> · Created{" "}
                      {formatDate(key.createdAt)} ·{" "}
                      {key.lastUsedAt ? `Last used ${formatDate(key.lastUsedAt)}` : "Never used"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => revoke(key)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-error-soft hover:text-error"
                    aria-label={`Revoke ${key.name}`}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No keys yet.</p>
          )}

          <a
            href="/api/docs"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent"
          >
            API docs <ExternalIcon className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </section>
  );
}
