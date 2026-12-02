"use client";

import { useState } from "react";

interface InvitationAcceptCardProps {
  token: string;
  isSignedIn: boolean;
  invitedEmail: string;
}

export default function InvitationAcceptCard({
  token,
  isSignedIn,
  invitedEmail,
}: InvitationAcceptCardProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function acceptInvite() {
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/workspace/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const payload = await response.json();
    if (payload.success) {
      window.location.assign("/dashboard");
      return;
    }
    setMessage(payload.error ?? "Could not accept invitation");
    setBusy(false);
  }

  if (!isSignedIn) {
    return (
      <div className="space-y-3">
        <a
          href={`/login?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`}
          className="btn btn-primary btn-lg w-full"
        >
          Sign in to accept
        </a>
        <p className="hint text-center">
          Sign in with {invitedEmail} to join.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={acceptInvite}
        disabled={busy}
        className="btn btn-primary btn-lg w-full"
      >
        {busy ? "Accepting..." : "Accept invitation"}
      </button>
      {message && (
        <p role="alert" className="rounded-xl bg-error-soft px-4 py-3 text-sm text-error">
          {message}
        </p>
      )}
      <p className="hint text-center">
        Use the magic link account for {invitedEmail}.
      </p>
    </div>
  );
}
