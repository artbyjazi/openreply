import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import InvitationAcceptCard from "@/components/invitation-accept-card";
import { LogoMark, UserIcon } from "@/components/ui/icons";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db/client";

type InvitePageProps = {
  params: Promise<{ token: string }>;
};

export const metadata: Metadata = {
  title: "Accept Workspace Invitation - OpenReply",
  robots: { index: false, follow: false },
};

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  const [session, invitation] = await Promise.all([
    auth(),
    prisma.workspaceInvitation.findUnique({
      where: { token },
      include: {
        workspace: { select: { name: true } },
      },
    }),
  ]);

  if (!invitation || invitation.status !== "PENDING") {
    notFound();
  }

  const expired = invitation.expiresAt <= new Date();

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[28rem] bg-[radial-gradient(40rem_20rem_at_50%_0%,var(--accent-soft),transparent_70%)]"
      />

      <div className="relative w-full max-w-sm">
        <Link
          href="/"
          className="mx-auto mb-8 flex w-fit flex-col items-center text-center"
        >
          <LogoMark className="h-14 w-14" />
          <span className="mt-4 text-xl font-bold tracking-tight text-foreground">
            OpenReply
          </span>
        </Link>

        <section className="card p-6 shadow-pop sm:p-8">
          <span className="chip chip-accent">
            <UserIcon className="h-3.5 w-3.5" />
            Workspace invitation
          </span>
          <h1 className="mt-4 text-2xl font-bold leading-tight tracking-tight">
            Join {invitation.workspace.name}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            You were invited as {invitation.role.toLowerCase()} for{" "}
            <span className="break-all font-medium text-foreground">
              {invitation.email}
            </span>
            .
          </p>
          <div className="mt-6">
            {expired ? (
              <p
                role="alert"
                className="rounded-xl bg-error-soft px-4 py-3 text-sm text-error"
              >
                This invitation has expired. Ask the workspace owner to resend it.
              </p>
            ) : (
              <InvitationAcceptCard
                token={token}
                isSignedIn={Boolean(session?.user?.id)}
                invitedEmail={invitation.email}
              />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
