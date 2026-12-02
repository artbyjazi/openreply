"use client";

/**
 * Import Campaigns Page
 *
 * Paste a CSV of everything except the post. Each row is queued and opened in
 * the campaign builder prefilled and editable, one at a time, so you review
 * each campaign and pick its reel before saving.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AccountSelect, { type AccountOption } from "@/components/account-select";
import { parseCsv } from "@/lib/utils/csv";
import { IMPORT_QUEUE_KEY, IMPORT_ACCOUNT_KEY } from "@/lib/import-queue";
import { CheckIcon, UploadIcon, XIcon } from "@/components/ui/icons";

const COLUMNS: { name: string; required?: boolean; note: string }[] = [
  { name: "keywords", required: true, note: "One cell, comma separated (up to 10)" },
  { name: "dm_message", required: true, note: "Use {link} to insert the tracked link" },
  { name: "name", note: "Campaign name" },
  { name: "public_reply", note: "Reply posted under the comment" },
  { name: "tracked_url", note: "Where the link goes" },
  { name: "opening_dm", note: "Message sent before the link" },
  { name: "opening_dm_button", note: "Button on the opening DM" },
];

const SAMPLE = `keywords,dm_message,public_reply,tracked_url,opening_dm,opening_dm_button
"yc","here it is: {link}","sent. check dms","https://events.ycombinator.com/startup-school-2026","hey! click below for the referral","send link"
"LINK,SHOP","grab it here: {link}","dmed u",,,`;

export default function ImportCampaignsPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [csv, setCsv] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Live count of rows detected, so you know the paste/file was understood.
  const rowCount = useMemo(() => (csv.trim() ? parseCsv(csv).length : 0), [csv]);

  async function loadFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setCsv(await file.text());
      setFileName(file.name);
    } catch {
      setError("Could not read that file. Try pasting the CSV instead.");
    }
  }

  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then((res) => res.json())
      .then((payload) => {
        if (payload.success) {
          const next = payload.data.instagramAccounts ?? [];
          setAccounts(next);
          setSelectedAccountId(next[0]?.id ?? "");
        }
      })
      .catch(() => setAccounts([]));
  }, []);

  function startImport() {
    setError(null);
    const parsed = parseCsv(csv);
    if (parsed.length === 0) {
      setError("Paste a CSV with a header row and at least one campaign.");
      return;
    }

    const rows = [];
    for (let i = 0; i < parsed.length; i++) {
      const r = parsed[i];
      const keywords = (r.keywords ?? "")
        .split(/[,;]/)
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 10);
      const dmMessage = (r.dm_message ?? r.message ?? "").trim();
      if (keywords.length === 0 || !dmMessage) {
        setError(`Row ${i + 1} is missing keywords or a message.`);
        return;
      }
      rows.push({
        name: (r.name ?? "").trim(),
        keywords,
        dmMessage,
        publicReply: (r.public_reply ?? "").trim(),
        trackedUrl: (r.tracked_url ?? "").trim(),
        openingDmMessage: (r.opening_dm ?? "").trim(),
        openingDmButtonLabel: (r.opening_dm_button ?? "").trim(),
      });
    }

    try {
      window.localStorage.setItem(IMPORT_QUEUE_KEY, JSON.stringify(rows));
      if (selectedAccountId) {
        window.localStorage.setItem(IMPORT_ACCOUNT_KEY, selectedAccountId);
      }
    } catch {
      setError("Could not stage the import in this browser.");
      return;
    }
    router.push("/campaigns/new");
  }

  const multiAccount = accounts.length > 1;
  const csvStep = multiAccount ? 2 : 1;

  return (
    <div className="mx-auto max-w-2xl space-y-4 sm:space-y-5">
      <p className="text-sm text-muted">
        Each row opens in the campaign builder prefilled and editable, so you
        can review it and pick the post before saving. Nothing is created until
        you save.
      </p>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-error-soft px-4 py-3 text-sm text-error"
        >
          <XIcon className="mt-0.5 h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      {multiAccount && (
        <section className="card p-4 sm:p-5">
          <StepHeading n={1} title="Choose the account" />
          <div className="mt-3">
            <AccountSelect
              accounts={accounts}
              value={selectedAccountId}
              onChange={setSelectedAccountId}
              includeAll={false}
              label="Instagram account"
            />
          </div>
        </section>
      )}

      <section className="card space-y-4 p-4 sm:p-5">
        <StepHeading
          n={csvStep}
          title="Add your CSV"
          hint="Upload a file or paste it below. One row per campaign."
        />

        {/* Drop zone: a big tap target on phones, drag-and-drop on desktop. */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void loadFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed transition-colors ${
            dragging
              ? "border-accent bg-accent-soft/50"
              : "border-border hover:border-border-hover"
          }`}
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-2xl px-4 py-6 text-center"
          >
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
              {fileName ? <CheckIcon /> : <UploadIcon />}
            </span>
            <span className="text-sm font-semibold text-foreground">
              {fileName ?? "Choose a CSV file"}
            </span>
            <span className="hint">
              {fileName ? "Tap to pick a different file" : (
                <>
                  <span className="sm:hidden">Tap to browse your files</span>
                  <span className="hidden sm:inline">or drag and drop it here</span>
                </>
              )}
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void loadFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="csv-input" className="label">
              Or paste CSV
            </label>
            <button
              type="button"
              onClick={() => {
                setCsv(SAMPLE);
                setFileName(null);
              }}
              className="btn btn-ghost btn-sm min-h-11 -mr-2"
            >
              Fill with a sample
            </button>
          </div>
          <textarea
            id="csv-input"
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setFileName(null);
            }}
            placeholder={SAMPLE}
            rows={8}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="input whitespace-pre font-mono text-xs leading-relaxed sm:text-sm"
          />
          {csv.trim() && (
            <p className={`hint ${rowCount > 0 ? "" : "text-warning"}`}>
              {rowCount > 0
                ? `${rowCount} campaign${rowCount === 1 ? "" : "s"} detected`
                : "Add a header row and at least one campaign row."}
            </p>
          )}
        </div>

        <details className="group rounded-xl bg-surface-sunken">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
            Column reference
            <span className="text-muted transition-transform group-open:rotate-180" aria-hidden>
              &#9662;
            </span>
          </summary>
          <ul className="space-y-2 px-3 pb-3">
            {COLUMNS.map((c) => (
              <li key={c.name} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
                <code className="font-mono text-xs font-semibold text-accent">{c.name}</code>
                {c.required && <span className="chip chip-accent">Required</span>}
                <span className="w-full text-xs text-muted sm:w-auto">{c.note}</span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="card p-4 sm:p-5">
        <StepHeading
          n={csvStep + 1}
          title="Review each campaign"
          hint="We'll open them one at a time in the builder."
        />
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Link href="/campaigns" className="btn btn-ghost min-h-11">
            Cancel
          </Link>
          <button
            type="button"
            onClick={startImport}
            className="btn btn-primary btn-lg"
          >
            {rowCount > 0
              ? `Review ${rowCount} campaign${rowCount === 1 ? "" : "s"}`
              : "Review and import"}
          </button>
        </div>
      </section>
    </div>
  );
}

function StepHeading({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-fg">
        {n}
      </span>
      <div className="min-w-0 pt-0.5">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {hint && <p className="hint mt-0.5">{hint}</p>}
      </div>
    </div>
  );
}
