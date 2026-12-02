/**
 * Email capture helpers: pull an address out of a DM reply, and email the
 * campaign's link to the person who gave it.
 *
 * Sending goes through Resend's REST API with the same key used for login
 * magic links, so no extra provider or dependency is needed.
 */

// Deliberately permissive: people type emails into a chat with surrounding
// words ("sure it's me@x.com thanks"), so this finds the first address-shaped
// token rather than validating the whole message.
const EMAIL_PATTERN = /[A-Z0-9._%+'-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i;

/** First email address in a message, lowercased, or null if there isn't one. */
export function extractEmail(text: string): string | null {
  const match = text.match(EMAIL_PATTERN);
  if (!match) return null;
  const email = match[0].replace(/^[.'-]+|[.'-]+$/g, "").toLowerCase();
  // RFC 5321 caps an address at 254 characters; anything longer is junk.
  if (email.length > 254 || !email.includes("@")) return null;
  return email;
}

export const DEFAULT_EMAIL_PROMPT =
  "What's the best email to send it to? Just reply here with your email address 📩";

export const EMAIL_RETRY_MESSAGE =
  "Hmm, that doesn't look like an email address. Reply with your email (like name@example.com) and I'll send it right over.";

export const EMAIL_SENT_CONFIRMATION =
  "Done! I just sent it to {email} 📬 Check your inbox (and spam, just in case).";

export const DEFAULT_EMAIL_SUBJECT = "Here's your link";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ProductEmailLink {
  label: string;
  url: string;
}

export interface ProductEmailInput {
  to: string;
  subject: string;
  /** Plain-text body, already personalized, with the link removed. */
  body: string;
  links: ProductEmailLink[];
}

export function buildProductEmail({ body, links }: Pick<ProductEmailInput, "body" | "links">) {
  const text = [
    body,
    "",
    ...links.map((link) => `${link.label}: ${link.url}`),
  ]
    .join("\n")
    .trim();

  const paragraphs = body
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;line-height:1.5">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`
    )
    .join("");
  const buttons = links
    .map(
      (link) =>
        `<p style="margin:0 0 12px"><a href="${escapeHtml(link.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#111;color:#fff;text-decoration:none;font-weight:600">${escapeHtml(link.label)}</a></p>`
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:16px;color:#111">${paragraphs}${buttons}</body></html>`;

  return { text, html };
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("RESEND_API_KEY is not set, so the link can't be emailed");
    this.name = "EmailNotConfiguredError";
  }
}

/**
 * Email the campaign's link to a captured lead. Throws on any failure so the
 * caller can fall back to delivering the link in the DM instead.
 */
export async function sendProductEmail(input: ProductEmailInput): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new EmailNotConfiguredError();

  const from =
    process.env.PRODUCT_EMAIL_FROM ||
    process.env.EMAIL_FROM ||
    "OpenReply <login@example.com>";
  const { text, html } = buildProductEmail(input);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      text,
      html,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Resend rejected the email (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`
    );
  }
}
