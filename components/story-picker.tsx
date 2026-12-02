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
      <div className="grid grid-cols-4 gap-2">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="aspect-[9/16] rounded bg-surface" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {error ? (
        <p className="py-6 text-center text-sm text-muted">{error}</p>
      ) : stories.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">
          No live stories right now. Post a story, then pick it here.
        </p>
      ) : (
        <div className="grid grid-cols-4 gap-2 max-h-72 overflow-y-auto p-1">
          {stories.map((story) => {
            const isSelected = selectedIds.includes(story.id);
            const thumb = story.thumbnail_url ?? story.media_url;
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => toggle(story.id)}
                aria-pressed={isSelected}
                className={`relative aspect-[9/16] overflow-hidden rounded border-2 ${
                  isSelected ? "border-accent" : "border-border hover:border-border-hover"
                }`}
              >
                {thumb ? (
                  <img src={thumb} alt="Story" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center bg-surface text-xs text-muted">
                    Story
                  </div>
                )}
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">
                  {hoursLeft(story.timestamp)}h left
                </span>
                {isSelected && (
                  <span className="absolute inset-x-0 bottom-0 bg-accent py-1 text-xs text-white">
                    Selected
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {expiredCount > 0 && (
        <p className="px-1 text-xs text-muted">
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
