"use client";

/* eslint-disable @next/next/no-img-element */

/**
 * Story Picker
 *
 * Grid of the account's live stories (the last 24 hours), multi-select. A
 * campaign can target several stories; replies to any of them trigger it.
 * Selected stories that have since expired are kept and called out, since
 * Instagram no longer returns them.
 */

import { useEffect, useState } from "react";
import { CheckIcon } from "@/components/ui/icons";

interface InstagramStory {
  id: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  timestamp: string;
}

interface StoryPickerProps {
  selectedIds: string[];
  instagramAccountId?: string | null;
  onChange: (ids: string[]) => void;
}

function hoursLeft(timestamp: string): number {
  const expires = Date.parse(timestamp) + 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((expires - Date.now()) / (60 * 60 * 1000)));
}

export default function StoryPicker({
  selectedIds,
  instagramAccountId,
  onChange,
}: StoryPickerProps) {
  const [stories, setStories] = useState<InstagramStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (instagramAccountId) params.set("instagramAccountId", instagramAccountId);

    fetch(`/api/instagram/stories${params.size ? `?${params}` : ""}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) {
          setStories(data.data);
          setError(null);
        } else {
          setError(data.error ?? "Failed to load stories");
        }
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load stories");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [instagramAccountId]);

  function toggle(id: string) {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((s) => s !== id)
        : [...selectedIds, id]
    );
  }

  const liveIds = new Set(stories.map((s) => s.id));
  // Only judge "expired" against a list that actually loaded; on an error
  // every selected story would otherwise look expired.
  const expiredCount = error
    ? 0
    : selectedIds.filter((id) => !liveIds.has(id)).length;

  if (loading) {
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="skeleton aspect-[9/16] rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {error ? (
        <p className="py-10 text-center text-sm text-muted">{error}</p>
      ) : stories.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium">No live stories right now</p>
          <p className="mt-1 text-sm text-muted">Post a story, then pick it here.</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {stories.map((story) => {
            const isSelected = selectedIds.includes(story.id);
            const thumb = story.thumbnail_url ?? story.media_url;
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => toggle(story.id)}
                aria-pressed={isSelected}
                className={`relative aspect-[9/16] overflow-hidden rounded-xl bg-surface-sunken transition-transform active:scale-[0.97] ${
                  isSelected
                    ? "ring-[3px] ring-accent ring-offset-2 ring-offset-surface"
                    : "hover:opacity-90"
                }`}
              >
                {thumb ? (
                  <img src={thumb} alt="Story" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-xs text-muted">
                    Story
                  </div>
                )}
                <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {hoursLeft(story.timestamp)}h left
                </span>
                <span
                  className={`absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 ${
                    isSelected ? "border-accent bg-accent text-white" : "border-white/80 bg-black/20"
                  }`}
                >
                  {isSelected && <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {expiredCount > 0 && (
        <p className="text-xs text-muted">
          {expiredCount} selected {expiredCount === 1 ? "story has" : "stories have"}{" "}
          expired.{" "}
          <button
            type="button"
            onClick={() => onChange(selectedIds.filter((id) => liveIds.has(id)))}
            className="font-medium text-accent hover:underline"
          >
            Remove
          </button>
        </p>
      )}
    </div>
  );
}
