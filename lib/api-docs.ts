/**
 * The agent-facing API reference, served as Markdown at /api/docs so an AI
 * agent (or a person) can read it from a URL. Contains no secrets.
 */

export function buildApiDocs(baseUrl: string): string {
  const api = `${baseUrl.replace(/\/$/, "")}/api`;
  return `# OpenReply API

OpenReply sends Instagram DMs automatically when someone comments a keyword on a
post, replies to a story, or DMs a keyword. This API lets an agent manage those
campaigns.

Base URL: ${api}

## Authentication

Every request needs a workspace API key (created under Settings → API keys):

    Authorization: Bearer or_xxxxxxxxxxxxxxxx

Responses are JSON shaped like \`{ "success": true, "data": ... }\` or
\`{ "success": false, "error": "message", "details": {...} }\`.
401 = missing/invalid/revoked key. 400 = invalid input (see \`details.fieldErrors\`).

## Typical workflow

1. \`GET /instagram/accounts\` → pick an \`instagramAccountId\` (the \`id\` field).
2. To target a post: \`GET /instagram/posts?instagramAccountId=ID&all=true\` → use a post's \`id\` as \`postId\` and \`permalink\` as \`postUrl\`.
   To target stories: \`GET /instagram/stories?instagramAccountId=ID\` → use story \`id\`s in \`storyIds\` (only stories from the last 24 hours exist).
3. \`POST /automations\` to create the campaign. It goes live immediately unless \`isActive: false\`.
4. \`GET /automations\` to see campaigns with stats; \`PATCH\` to change, \`DELETE\` to remove.
5. \`GET /leads\` for collected emails, \`GET /logs\` for DM delivery history.

## Endpoints

### GET /instagram/accounts
Connected Instagram accounts: \`{ instagramAccounts: [{ id, username, instagramId, name }] }\`.

### GET /instagram/posts?instagramAccountId=ID&all=true
The account's posts and reels: \`[{ id, caption, media_type, permalink, timestamp, ... }]\`.
Without \`all=true\`, returns the latest \`limit\` (default 25, max 50).

### GET /instagram/stories?instagramAccountId=ID
Live stories (last 24 hours): \`[{ id, media_type, media_url, thumbnail_url, timestamp }]\`.

### GET /automations?instagramAccountId=ID
All campaigns (optionally for one account), newest first, each with
\`trackedLinks\` and \`analytics: { sent, skipped, failed, collected, clicks, ctr, topKeywords }\`.
\`collected\` counts replies saved by a collect-only campaign; they are never
counted as sent or skipped.

### POST /automations
Create a campaign. Fields (only \`dmMessage\` and a trigger are required):

| Field | Type | Notes |
| --- | --- | --- |
| name | string (1–100) | Internal name. |
| instagramAccountId | string | Defaults to the most recently connected account. |
| **Trigger — pick exactly one** | | |
| postId (+ postUrl) | string | Comments on this specific post/reel. |
| matchAnyPost | boolean | Comments on any post. |
| pendingNextReel | boolean | Attaches to the next reel published. |
| storyIds | string[] (≤20) | Replies to these live stories. |
| collectOnly | boolean | Story campaigns only. Record who replied and what they said, send nothing. See below. |
| **Matching** | | |
| keywords | string[] (≤10, each ≤50) | Case-insensitive. Required unless matchAnyWord. |
| matchAnyWord | boolean | Respond to every comment/reply. |
| wholeWordMatch | boolean | Default true ("link" won't match "linking"). |
| dmTriggerEnabled | boolean | Also fire when someone DMs a keyword. |
| **Messages** | | |
| dmMessage | string (≤1000) | **Required** unless \`collectOnly\`. The DM with the link. \`{link}\` inserts the tracked link, \`{username}\` the person's name. |
| trackedDestinationUrl | URL | The link (sent as a button, click-tracked). |
| linkButtonLabel | string (≤20) | Button text, default "Open link". |
| secondaryDestinationUrl, secondaryButtonLabel | URL, string | Optional second button. |
| publicReplyEnabled, publicReplyMessages | boolean, string[] | Public reply under the comment (random pick). Posts only. |
| openingDmEnabled, openingDmMessage, openingDmButtonLabel | boolean, string, string | A first DM with a button; the link comes after the tap. Posts only. |
| requireFollow, followPromptMessage, followPromptButtonLabel | boolean, string, string (≤20) | Only send the link to followers. |
| collectEmail | boolean | Ask for their email in the chat before sending the link. |
| emailPromptMessage | string | The question. |
| emailDelivery | "DM" \\| "EMAIL" \\| "BOTH" | Where the link goes once they reply with an email. |
| emailSubject | string (≤150) | Subject when emailing the link. |
| followUpEnabled, followUpMessage, followUpDelayMinutes | boolean, string, 0–1440 | Thank-you after the link. |
| isActive | boolean | Default true (live). |

Example:

    curl -X POST ${api}/automations \\
      -H "Authorization: Bearer $OPENREPLY_API_KEY" \\
      -H "Content-Type: application/json" \\
      -d '{
        "name": "Free guide",
        "postId": "17900000000000000",
        "postUrl": "https://www.instagram.com/reel/ABC123/",
        "keywords": ["GUIDE"],
        "publicReplyEnabled": true,
        "publicReplyMessages": ["Sent you a DM! 📩"],
        "collectEmail": true,
        "emailDelivery": "BOTH",
        "emailSubject": "Your free guide",
        "dmMessage": "Here is the guide, {username}! {link}",
        "trackedDestinationUrl": "https://example.com/guide",
        "linkButtonLabel": "Get the guide"
      }'

### Collect-only story campaigns

Set \`collectOnly: true\` with \`storyIds\` to save replies without messaging
anyone. Each matching reply is logged with status \`COLLECTED\` (sender id,
username when Instagram returns it, and the reply text). Nothing is sent: no
DM, email question, follow prompt, follow-up or public reply, and no DM quota
is used. \`dmMessage\` is optional and every messaging option is forced off.
A reply that matches a collect-only campaign does not fall through to your
DM-keyword campaigns. Collect-only is refused on post campaigns, and turning it
off needs a real \`dmMessage\`.

    curl -X POST ${api}/automations \\
      -H "Authorization: Bearer $OPENREPLY_API_KEY" \\
      -H "Content-Type: application/json" \\
      -d '{
        "name": "Story replies (collect only)",
        "storyIds": ["17900000000000001"],
        "collectOnly": true,
        "matchAnyWord": true,
        "dmTriggerEnabled": false
      }'

### PATCH /automations?id=CAMPAIGN_ID
Update any subset of the fields above (plus \`reportShareEnabled\`). Pause with
\`{ "isActive": false }\`. Send \`trackedDestinationUrl: ""\` to remove the link.

### DELETE /automations?id=CAMPAIGN_ID
Delete a campaign and its history.

### GET /leads
Collected emails. Query: \`status=CAPTURED|AWAITING_EMAIL\`, \`automationId\`,
\`instagramAccountId\`, \`page\`, \`limit\` (≤100). Add \`format=csv\` for a CSV of
captured emails.

### GET /logs
DM delivery history, including \`COLLECTED\` replies from collect-only campaigns.
Query: \`status=SENT|COLLECTED|FAILED|PENDING|SKIPPED_*\`,
\`instagramAccountId\`, \`page\`, \`limit\` (≤50).

## Rules worth knowing

- Instagram allows one private reply per comment, and only within 7 days.
  Automated DMs are only allowed within 24 hours of the person's last message.
- Don't create two campaigns on the same post with overlapping keywords: only
  the first can DM a given comment.
- Keys can't manage team members, connect/disconnect Instagram, or manage keys.
`;
}
