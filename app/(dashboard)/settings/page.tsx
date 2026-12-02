"use client";

import { Suspense, useEffect, useState } from "react";
import type { AccountOption } from "@/components/account-select";
import ApiKeysCard from "@/components/api-keys-card";
import { InstagramConnectNotice } from "@/components/instagram-connect-notice";
import { CopyIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";

interface SettingsData {
  workspace: {
    name: string;
    dmsSentThisPeriod: number;
  };
  instagramAccount: {
    id: string;
    username: string;
    instagramId: string;
    tokenExpiresAt: string | null;
    webhookSubscribed: boolean;
  } | null;
  instagramAccounts: Array<
    AccountOption & {
      tokenExpiresAt: string | null;
      webhookSubscribed: boolean;
    }
  >;
}

interface WorkspaceMembersData {
  currentUserRole: "OWNER" | "ADMIN" | "MEMBER";
  members: Array<{
    id: string;
    role: "OWNER" | "ADMIN" | "MEMBER";
    createdAt: string;
    user: {
      id: string;
      email: string | null;
      name: string | null;
    };
  }>;
  invitations: Array<{
    id: string;
    email: string;
    role: "OWNER" | "ADMIN" | "MEMBER";
    inviteUrl: string;
    expiresAt: string;
  }>;
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
};

/**
 * One settings section: a card with a title, a short description, an optional
 * badge or action in the header, then its content. Sections stack.
 */
function SettingsSection({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Initial({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-semibold uppercase text-accent"
    >
      {text.replace(/^@/, "").charAt(0) || "?"}
    </span>
  );
}

export default function SettingsPage() {
  const toast = useToast();
  const [data, setData] = useState<SettingsData | null>(null);
  const [membersData, setMembersData] = useState<WorkspaceMembersData | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "MEMBER">("MEMBER");
  const [memberError, setMemberError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/dashboard/stats").then((res) => res.json()),
      fetch("/api/workspace/members").then((res) => res.json()),
    ])
      .then(([statsPayload, membersPayload]) => {
        if (statsPayload.success) setData(statsPayload.data);
        if (membersPayload.success) setMembersData(membersPayload.data);
      })
      .finally(() => setLoading(false));
  }, []);

  async function refreshMembers() {
    const res = await fetch("/api/workspace/members");
    const payload = await res.json();
    if (payload.success) setMembersData(payload.data);
  }

  async function disconnectInstagram(instagramAccountId: string) {
    if (!confirm("Disconnect Instagram? Campaigns for this account will stop sending DMs.")) {
      return;
    }

    setBusy(`disconnect:${instagramAccountId}`);
    await fetch("/api/instagram/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instagramAccountId }),
    });
    window.location.reload();
  }

  async function inviteMember(event: React.FormEvent) {
    event.preventDefault();
    setMemberError(null);
    setBusy("invite");
    const res = await fetch("/api/workspace/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
    });
    const payload = await res.json();
    if (payload.success) {
      setMembersData(payload.data);
      setInviteEmail("");
      toast("Invite created");
    } else {
      setMemberError(payload.error ?? "Could not invite member");
    }
    setBusy(null);
  }

  async function removeInvitation(invitationId: string) {
    setBusy(`invite:${invitationId}`);
    await fetch("/api/workspace/members", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invitationId }),
    });
    await refreshMembers();
    setBusy(null);
  }

  async function copyInviteLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast("Invite link copied");
    } catch {
      toast("Couldn't copy the link", "error");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-6" aria-busy="true" aria-label="Loading settings">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card space-y-4 p-4 sm:p-6">
            <div className="skeleton h-5 w-40" />
            <div className="skeleton h-3 w-2/3" />
            <div className="skeleton h-16 w-full rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  const accounts = data?.instagramAccounts ?? [];
  const canManageMembers =
    membersData?.currentUserRole === "OWNER" ||
    membersData?.currentUserRole === "ADMIN";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Surfaces the ?instagram= code the OAuth routes redirect back with.
          Needs a Suspense boundary: useSearchParams in a prerendered client
          page fails the production build without one. */}
      <Suspense fallback={null}>
        <InstagramConnectNotice />
      </Suspense>

      <SettingsSection
        title="Instagram accounts"
        description="Comment webhooks and private replies depend on this connection."
        aside={
          <span className={`chip ${accounts.length > 0 ? "chip-success" : "chip-warning"}`}>
            {accounts.length > 0
              ? `${accounts.length} connected`
              : "Not connected"}
          </span>
        }
      >
        {accounts.length === 0 ? (
          <p className="rounded-xl bg-surface-sunken px-4 py-4 text-sm text-muted">
            Connect an Instagram professional account to launch campaigns.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {accounts.map((account) => (
              <li
                key={account.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Initial text={account.username} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      @{account.username}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                      <span>
                        Token expires{" "}
                        {account.tokenExpiresAt
                          ? new Date(account.tokenExpiresAt).toLocaleDateString()
                          : "not available"}
                      </span>
                      <span
                        className={`chip ${
                          account.webhookSubscribed ? "chip-success" : "chip-warning"
                        }`}
                      >
                        {account.webhookSubscribed ? "Webhook ready" : "Webhook pending"}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => disconnectInstagram(account.id)}
                  disabled={busy === `disconnect:${account.id}`}
                  className="btn btn-danger min-h-11 w-full sm:w-auto"
                >
                  {busy === `disconnect:${account.id}`
                    ? "Disconnecting..."
                    : "Disconnect"}
                </button>
              </li>
            ))}
          </ul>
        )}

        <a
          href="/api/instagram/connect"
          className={`btn mt-4 min-h-11 w-full sm:w-auto ${
            accounts.length > 0 ? "btn-secondary" : "btn-primary"
          }`}
        >
          <PlusIcon className="h-4 w-4" />
          {accounts.length > 0 ? "Connect another account" : "Connect Instagram"}
        </a>
      </SettingsSection>

      <SettingsSection
        title="Team"
        description="People who can manage campaigns in this workspace."
      >
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {membersData?.members.map((member) => {
            const displayName =
              member.user.name ?? member.user.email ?? "Unknown member";
            return (
              <li key={member.id} className="flex items-center gap-3 p-4">
                <Initial text={displayName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {displayName}
                  </p>
                  {member.user.email && member.user.email !== displayName && (
                    <p className="truncate text-xs text-muted">{member.user.email}</p>
                  )}
                </div>
                <span className={`chip ${member.role === "OWNER" ? "chip-accent" : ""}`}>
                  {ROLE_LABELS[member.role] ?? member.role}
                </span>
              </li>
            );
          })}
        </ul>

        {membersData?.invitations.length ? (
          <div className="mt-6">
            <h3 className="label">Pending invites</h3>
            <ul className="mt-2 space-y-2">
              {membersData.invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-col gap-3 rounded-xl border border-dashed border-border-hover bg-surface-sunken p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {invitation.email}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {ROLE_LABELS[invitation.role] ?? invitation.role} ·{" "}
                      {invitation.inviteUrl}
                    </p>
                  </div>
                  <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
                    <button
                      type="button"
                      onClick={() => void copyInviteLink(invitation.inviteUrl)}
                      className="btn btn-secondary min-h-11 sm:min-h-10"
                    >
                      <CopyIcon className="h-4 w-4" />
                      Copy link
                    </button>
                    <button
                      type="button"
                      onClick={() => removeInvitation(invitation.id)}
                      disabled={busy === `invite:${invitation.id}`}
                      className="btn btn-danger min-h-11 sm:min-h-10"
                    >
                      <TrashIcon className="h-4 w-4" />
                      {busy === `invite:${invitation.id}` ? "Revoking..." : "Revoke"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {canManageMembers && (
          <form
            onSubmit={inviteMember}
            className="mt-6 border-t border-border pt-5"
          >
            <h3 className="text-sm font-semibold text-foreground">Invite a teammate</h3>
            <p className="hint mt-0.5">
              They&apos;ll get a link to join with their email.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
              <div className="space-y-1.5">
                <label htmlFor="invite-email" className="label">
                  Email
                </label>
                <input
                  id="invite-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  placeholder="teammate@agency.com"
                  autoComplete="off"
                  className="input"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="invite-role" className="label">
                  Role
                </label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(event) =>
                    setInviteRole(event.target.value as "ADMIN" | "MEMBER")
                  }
                  className="input"
                >
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy === "invite"}
                className="btn btn-primary min-h-11"
              >
                {busy === "invite" ? "Inviting..." : "Send invite"}
              </button>
            </div>
            {memberError && (
              <p role="alert" className="mt-3 rounded-xl bg-error-soft px-4 py-3 text-sm text-error">
                {memberError}
              </p>
            )}
          </form>
        )}
      </SettingsSection>

      <SettingsSection
        title="Usage"
        description="Self-hosted — no plan limits."
      >
        <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-sunken px-4 py-4">
          <p className="text-sm font-medium text-foreground">DMs sent this month</p>
          <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {(data?.workspace.dmsSentThisPeriod ?? 0).toLocaleString()}
          </span>
        </div>
      </SettingsSection>

      <ApiKeysCard />
    </div>
  );
}
