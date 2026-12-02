"use client";

/**
 * Keyword Input
 *
 * Tag-style input for adding/removing keywords. Phone keyboards don't always
 * report Enter or comma as key presses, so typing a comma in the text, tapping
 * "Add", or leaving the field also adds what was typed.
 */

import { useRef, useState, type KeyboardEvent } from "react";
import { PlusIcon, XIcon } from "@/components/ui/icons";

interface KeywordInputProps {
  keywords: string[];
  onChange: (keywords: string[]) => void;
  max?: number;
}

export default function KeywordInput({ keywords, onChange, max = 10 }: KeywordInputProps) {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const full = keywords.length >= max;

  function addKeyword(value: string) {
    const trimmed = value.trim().toUpperCase();
    if (!trimmed) return;
    if (keywords.includes(trimmed)) return;
    if (keywords.length >= max) return;
    onChange([...keywords, trimmed]);
    setInput("");
  }

  function removeKeyword(keyword: string) {
    onChange(keywords.filter((k) => k !== keyword));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addKeyword(input);
    }
    if (e.key === "Backspace" && !input && keywords.length > 0) {
      removeKeyword(keywords[keywords.length - 1]);
    }
  }

  function handleChange(value: string) {
    if (value.includes(",")) {
      addKeyword(value.replace(/,/g, ""));
      return;
    }
    setInput(value);
  }

  return (
    <div className="space-y-1.5">
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-12 cursor-text flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-2 transition-[border-color,box-shadow] hover:border-border-hover focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-soft)]"
      >
        {keywords.map((keyword) => (
          <span key={keyword} className="chip chip-accent min-h-8 pr-1 text-[0.8125rem]">
            {keyword}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeKeyword(keyword);
              }}
              aria-label={`Remove ${keyword}`}
              className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-accent hover:text-accent-fg"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => addKeyword(input)}
          disabled={full}
          enterKeyHint="done"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Add keyword"
          placeholder={
            full ? "Keyword limit reached" : keywords.length === 0 ? "Type a keyword…" : "Add another…"
          }
          className="min-h-8 min-w-[8rem] flex-1 bg-transparent px-1.5 text-sm text-foreground outline-none placeholder:text-muted placeholder:opacity-75 disabled:cursor-not-allowed"
        />
        {input.trim() && !full && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              addKeyword(input);
            }}
            className="btn btn-primary btn-sm"
          >
            <PlusIcon className="h-4 w-4" />
            Add
          </button>
        )}
      </div>
      <p className="hint">
        {keywords.length}/{max} keywords · Press Enter or comma to add
      </p>
    </div>
  );
}
