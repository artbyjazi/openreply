import Link from "next/link";
import { signIn } from "@/lib/auth";
import { getCampaignTemplate } from "@/lib/templates/campaign-templates";
import { LogoMark, MailIcon, SparklesIcon } from "@/components/ui/icons";

export const metadata = {
  title: "Login - OpenReply",
  description: "Sign in to manage Instagram comment-to-DM campaigns.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    checkEmail?: string;
    callbackUrl?: string;
    template?: string;
  }>;
}) {
  const params = await searchParams;
  const checkEmail = params.checkEmail === "1";
  const selectedTemplate = getCampaignTemplate(params.template);
  const templateCallbackUrl = selectedTemplate
    ? `/campaigns/new?template=${selectedTemplate.slug}`
    : null;
  const callbackUrl = params.callbackUrl ?? templateCallbackUrl ?? "/dashboard";

  async function sendMagicLink(formData: FormData) {
    "use server";
    await signIn("resend", {
      email: String(formData.get("email") ?? ""),
      redirectTo: callbackUrl,
    });
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-10">
      {/* Soft accent glow behind the card. */}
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
          <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted">
            Turn every comment into a conversation.
          </p>
        </div>

        <div className="card p-6 shadow-pop sm:p-8">
          {checkEmail ? (
            <div className="py-2 text-center">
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
            </div>
          ) : (
            <>
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                Sign in
              </h1>
              <p className="mt-1 text-sm text-muted">
                {selectedTemplate
                  ? `Sign in to use the ${selectedTemplate.title} template.`
                  : "Sign in by email, then connect your Instagram professional account."}
              </p>

              {selectedTemplate && (
                <div className="mt-5 flex items-start gap-3 rounded-xl bg-accent-soft p-3.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg">
                    <SparklesIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-accent">
                      Template selected
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      {selectedTemplate.title}
                    </p>
                  </div>
                </div>
              )}

              <form action={sendMagicLink} className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="email" className="label">
                    Email
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="you@example.com"
                    className="input min-h-12"
                  />
                </div>

                <button type="submit" className="btn btn-primary btn-lg w-full">
                  Email me a magic link
                </button>
                <p className="hint text-center">
                  No password needed. We&apos;ll email you a secure link.
                </p>
              </form>
            </>
          )}
        </div>

        {checkEmail && (
          <p className="mt-6 text-center text-sm">
            <Link
              href={
                selectedTemplate
                  ? `/login?template=${selectedTemplate.slug}`
                  : "/login"
              }
              className="inline-flex min-h-11 items-center font-medium text-accent hover:underline"
            >
              Use a different email
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}
