"use client";

/**
 * Inbox
 *
 * Instagram DM conversations for the selected account, with live message
 * history and a reply composer. Messages are read from the Conversations API
 * (Meta only exposes the 20 most recent per thread) and refreshed by polling.
 * Sending is subject to Instagram's 24-hour messaging window — Meta's error is
 * surfaced verbatim when it applies.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountOption } from "@/components/account-select";
import { EmptyState } from "@/components/ui/controls";
import { ChevronLeftIcon, InboxIcon, MessageIcon } from "@/components/ui/icons";
import { readCache, writeCache } from "@/lib/client-cache";
import type { ConversationListItem } from "@/app/api/instagram/conversations/route";
import type { ThreadMessage } from "@/app/api/instagram/conversations/[id]/route";

const POLL_MS = 12_000;
// Cached list/threads are shown instantly on revisit, then revalidated in the
// background. The Instagram Conversations API is slow (often several seconds),
// so this is what makes the inbox feel fast after the first load.
const CACHE_MAX_AGE_MS = 60_000;
const convCacheKey = (accountId: string) => `inbox:convs:${accountId}`;
const msgCacheKey = (conversationId: string) => `inbox:msgs:${conversationId}`;

function Avatar({ name, size = "md" }: { name: string | null; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-accent-soft font-semibold uppercase text-accent ${
        size === "lg" ? "h-11 w-11 text-base" : "h-9 w-9 text-sm"
      }`}
    >
      {(name ?? "?").charAt(0)}
    </span>
  );
}

function SendGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-5 w-5 shrink-0"
    >
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22l-4-9-9-4z" />
    </svg>
  );
}

function formatTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function InboxPage() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  // Seed from the last-used account so a revisit can paint the cached
  // conversation list immediately, before the account list even loads.
  const [selectedAccountId, setSelectedAccountId] = useState(() => {
    if (typeof window === "undefined") return "";
    return window.sessionStorage.getItem("inbox:selectedAccount") ?? "";
  });

  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [convLoading, setConvLoading] = useState(true);
  const [convError, setConvError] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  const active = conversations.find((c) => c.id === activeId) ?? null;

  // Accounts for the selector; default to the first connected account. Uses the
  // lightweight accounts endpoint (one query) rather than the heavy dashboard
  // stats aggregation, so the inbox isn't gated on analytics before it can load.
  useEffect(() => {
    fetch("/api/instagram/accounts")
      .then((r) => r.json())
      .then((payload) => {
        if (!payload.success) return;
        const next: AccountOption[] = payload.data.instagramAccounts ?? [];
        setAccounts(next);
        setSelectedAccountId((prev) => {
          // Keep the seeded account only if it's still connected; otherwise
          // fall back to the default so a removed account can't wedge the inbox.
          const stillValid = prev && next.some((a) => a.id === prev);
          return stillValid
            ? prev
            : payload.data.selectedInstagramAccountId || next[0]?.id || "";
        });
      })
      .catch(() => setAccounts([]))
      .finally(() => setAccountsLoaded(true));
  }, []);

  // Remember the chosen account for the next visit.
  useEffect(() => {
    if (typeof window === "undefined" || !selectedAccountId) return;
    window.sessionStorage.setItem("inbox:selectedAccount", selectedAccountId);
  }, [selectedAccountId]);

  const loadConversations = useCallback(
    async (silent: boolean) => {
      if (!selectedAccountId) return;
      if (!silent) setConvLoading(true);
      try {
        const res = await fetch(
          `/api/instagram/conversations?instagramAccountId=${selectedAccountId}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (data.success) {
          setConversations(data.data.conversations);
          writeCache(convCacheKey(selectedAccountId), data.data.conversations);
          setConvError(null);
        } else if (!silent) {
          setConvError(data.error ?? "Failed to load conversations");
        }
      } catch {
        if (!silent) setConvError("Failed to load conversations");
      } finally {
        if (!silent) setConvLoading(false);
      }
    },
    [selectedAccountId]
  );

  // Load + poll conversations for the selected account. A cached list is shown
  // immediately (so revisits are instant) while a fresh copy loads silently.
  useEffect(() => {
    if (!selectedAccountId) return;
    // Reset the open thread when switching accounts. This is an intentional
    // synchronous reset on a dependency change, not derived render state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveId(null);
    setMessages([]);
    const cached = readCache<ConversationListItem[]>(
      convCacheKey(selectedAccountId),
      CACHE_MAX_AGE_MS
    );
    if (cached.data) {
      setConversations(cached.data);
      setConvLoading(false);
    } else {
      setConversations([]);
      setConvLoading(true);
    }
    void loadConversations(Boolean(cached.data));
    const timer = window.setInterval(() => void loadConversations(true), POLL_MS);
    return () => window.clearInterval(timer);
  }, [selectedAccountId, loadConversations]);

  const loadMessages = useCallback(
    async (conversationId: string, silent: boolean) => {
      if (!selectedAccountId) return;
      if (!silent) setThreadLoading(true);
      try {
        const res = await fetch(
          `/api/instagram/conversations/${conversationId}?instagramAccountId=${selectedAccountId}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (data.success) {
          setMessages(data.data.messages);
          writeCache(msgCacheKey(conversationId), data.data.messages);
        }
      } catch {
        // keep whatever is shown
      } finally {
        if (!silent) setThreadLoading(false);
      }
    },
    [selectedAccountId]
  );

  // Load + poll the open thread. Cached messages render instantly while a fresh
  // copy loads silently; opening a thread never shows a blank pane on revisit.
  useEffect(() => {
    if (!activeId) return;
    const cached = readCache<ThreadMessage[]>(
      msgCacheKey(activeId),
      CACHE_MAX_AGE_MS
    );
    if (cached.data) {
      // Paint cached messages instantly on thread change; intentional reset.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMessages(cached.data);
      setThreadLoading(false);
    } else {
      setMessages([]);
      setThreadLoading(true);
    }
    void loadMessages(activeId, Boolean(cached.data));
    const timer = window.setInterval(
      () => void loadMessages(activeId, true),
      POLL_MS
    );
    return () => window.clearInterval(timer);
  }, [activeId, loadMessages]);

  // Keep the thread pinned to the latest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  function openConversation(id: string) {
    setActiveId(id);
    setSendError(null);
    // Paint any cached thread synchronously so the pane never flashes empty
    // or shows the previously open conversation while the fetch runs.
    const cached = readCache<ThreadMessage[]>(msgCacheKey(id), CACHE_MAX_AGE_MS);
    setMessages(cached.data ?? []);
    setThreadLoading(!cached.data);
  }

  async function handleSend() {
    const text = draft.trim();
    if (!text || !active?.contact.id || sending) return;
    setSending(true);
    setSendError(null);

    // Optimistically show the reply immediately, then confirm with the server.
    const optimistic: ThreadMessage = {
      id: `optimistic-${Date.now()}`,
      text,
      fromMe: true,
      fromUsername: null,
      createdTime: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");

    try {
      const res = await fetch("/api/instagram/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instagramAccountId: selectedAccountId,
          recipientId: active.contact.id,
          text,
        }),
      });
      const data = await res.json();
      if (data.success) {
        await loadMessages(active.id, true);
        void loadConversations(true);
      } else {
        // Roll the optimistic message back and restore the draft so it's not lost.
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        setDraft(text);
        setSendError(data.error ?? "Failed to send message");
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setDraft(text);
      setSendError("Failed to send message");
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  // No connected account: nothing to show, and no thread can ever load.
  if (accountsLoaded && accounts.length === 0) {
    return (
      <EmptyState
        icon={<InboxIcon className="h-6 w-6" />}
        title="Connect Instagram to use the inbox"
        description="Once an account is connected, its DM conversations show up here and you can reply right from OpenReply."
        action={
          <a href="/api/instagram/connect" className="btn btn-primary">
            Connect Instagram
          </a>
        }
      />
    );
  }

  return (
    // Sized to exactly fill the space between the sticky top bar and the phone
    // tab bar (or the window bottom on desktop), so only the panes scroll. The
    // negative bottom margin cancels the part of the shell's bottom padding the
    // tab bar doesn't actually cover, so the page itself never scrolls.
    <div
      className={[
        "card grid grid-rows-1 overflow-hidden p-0",
        "h-[calc(100dvh_-_148px_-_max(12px,env(safe-area-inset-bottom)))]",
        "sm:h-[calc(100dvh_-_160px_-_max(12px,env(safe-area-inset-bottom)))]",
        "mb-[calc(max(12px,env(safe-area-inset-bottom))_-_40px)]",
        "lg:mb-0 lg:h-[calc(100dvh_-_128px)]",
        "md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)]",
      ].join(" ")}
    >
      {/* Conversation list. On phones it fills the card and is hidden once a
          thread is open; from md up it always sits on the left. */}
      <div
        className={`min-h-0 flex-col md:flex md:border-r md:border-border ${
          active ? "hidden" : "flex"
        }`}
      >
        <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-4 py-2">
          <h2 className="text-sm font-semibold text-foreground">Conversations</h2>
          {!convLoading && conversations.length > 0 && (
            <span className="chip">{conversations.length}</span>
          )}
          {accounts.length > 1 && (
            <select
              aria-label="Instagram account"
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="input ml-auto min-h-10 w-auto min-w-0 max-w-[55%] truncate py-1.5"
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  @{account.username}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {convLoading ? (
            <ul aria-busy="true" aria-label="Loading conversations">
              {[...Array(7)].map((_, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="skeleton h-9 w-9 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="skeleton h-3.5 w-28" />
                    <div className="skeleton h-3 w-44 max-w-full" />
                  </div>
                </li>
              ))}
            </ul>
          ) : convError ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <p className="text-sm font-medium text-error">{convError}</p>
              <button
                type="button"
                onClick={() => void loadConversations(false)}
                className="btn btn-secondary btn-sm mt-4"
              >
                Try again
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent">
                <MessageIcon className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold text-foreground">No conversations yet</p>
              <p className="mt-1 max-w-xs text-sm text-muted">
                DMs to this account will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {conversations.map((c) => {
                const isActive = c.id === activeId;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openConversation(c.id)}
                      aria-current={isActive ? "true" : undefined}
                      className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                        isActive ? "bg-accent-soft" : "hover:bg-surface-hover"
                      }`}
                    >
                      <Avatar name={c.contact.username} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            @{c.contact.username ?? "unknown"}
                          </span>
                          <span className="shrink-0 text-xs text-muted">
                            {formatTime(c.updatedTime)}
                          </span>
                        </span>
                        {c.lastMessage && (
                          <span className="mt-0.5 block truncate text-sm text-muted">
                            {c.lastMessage.fromMe ? "You: " : ""}
                            {c.lastMessage.text || "(no text)"}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Thread. On phones it replaces the list once a conversation is open;
          from md up it always sits beside the list. */}
      <div className={`min-h-0 min-w-0 flex-col ${active ? "flex" : "hidden md:flex"}`}>
        {!active ? (
          <div className="flex flex-1 flex-col items-center justify-center bg-surface-sunken p-6 text-center">
            <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent">
              <InboxIcon className="h-6 w-6" />
            </span>
            <p className="text-sm font-semibold text-foreground">Select a conversation</p>
            <p className="mt-1 text-sm text-muted">Pick a thread to read and reply.</p>
          </div>
        ) : (
          <>
            <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-2 py-2 md:px-4">
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-hover hover:text-foreground md:hidden"
                aria-label="Back to conversations"
              >
                <ChevronLeftIcon className="h-6 w-6" />
              </button>
              <Avatar name={active.contact.username} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  @{active.contact.username ?? "unknown"}
                </p>
                <p className="text-xs text-muted">Instagram DM</p>
              </div>
            </div>

            <div
              ref={scrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface-sunken px-3 py-4 sm:px-5"
            >
              {threadLoading && messages.length === 0 ? (
                <div className="space-y-3" aria-busy="true" aria-label="Loading messages">
                  {["w-40", "ml-auto w-52", "w-32", "ml-auto w-24"].map((w, i) => (
                    <div key={i} className={`skeleton h-10 rounded-2xl ${w}`} />
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">No messages yet.</p>
              ) : (
                <ul className="space-y-2">
                  {messages.map((m) => {
                    const pending = m.id.startsWith("optimistic-");
                    return (
                      <li
                        key={m.id}
                        className={`flex ${m.fromMe ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug sm:max-w-[70%] sm:text-sm ${
                            m.fromMe
                              ? "rounded-br-md bg-accent text-accent-fg"
                              : "rounded-bl-md border border-border bg-surface text-foreground"
                          } ${pending ? "opacity-70" : ""}`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          <p
                            className={`mt-1 text-[11px] ${
                              m.fromMe ? "text-accent-fg/75" : "text-muted"
                            }`}
                          >
                            {pending ? "Sending…" : formatTime(m.createdTime)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="shrink-0 border-t border-border bg-surface p-2 sm:p-3">
              {sendError && (
                <p
                  role="alert"
                  className="mb-2 rounded-xl bg-error-soft px-3 py-2 text-xs text-error"
                >
                  {sendError}
                </p>
              )}
              <div className="flex items-end gap-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={1}
                  aria-label={`Reply to @${active.contact.username ?? "unknown"}`}
                  placeholder="Write a reply…"
                  className="input max-h-32 min-h-11 flex-1 resize-none py-2.5 [field-sizing:content]"
                />
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={sending || !draft.trim()}
                  aria-label={sending ? "Sending" : "Send"}
                  className="btn btn-primary h-11 w-11 shrink-0 rounded-full p-0"
                >
                  <SendGlyph />
                </button>
              </div>
              <p className="mt-1.5 hidden px-1 text-[11px] text-muted md:block">
                Enter to send · Shift+Enter for a new line
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
