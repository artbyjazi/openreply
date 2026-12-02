import Link from "next/link";
import { LogoMark, MailIcon } from "@/components/ui/icons";

export const metadata = {
  title: "Check your email - OpenReply",
  description: "A sign-in link was sent to your email.",
};

export default function VerifyRequestPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[28rem] bg-[radial-gradient(40rem_20rem_at_50%_0%,var(--accent-soft),transparent_70%)]"
      />

      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <LogoMark className="h-14 w-14" />
          <p className="mt-4 text-xl font-bold tracking-tight text-foreground">
            OpenReply
          </p>
        </div>

        <div className="card p-6 text-center shadow-pop sm:p-8">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent">
            <MailIcon />
          </span>
          <h1 className="mt-4 text-lg font-semibold tracking-tight">
            Check your email
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            We sent you a secure sign-in link. Open it on this device to
            continue.
          </p>
          <Link href="/login" className="btn btn-secondary btn-lg mt-6 w-full">
            Back to sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
