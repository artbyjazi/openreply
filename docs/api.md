# API for agents

OpenReply has an API so AI agents and scripts can create and manage campaigns.

1. In the app, open **Settings → API keys** and create a key (for example "Muse").
2. Click **Copy setup for your agent** and paste it into the agent's instructions.
   It contains the key, the API address, and the docs link.

The full, always-current reference is served by your deployment at
`https://<your-domain>/api/docs` (Markdown, no login needed, contains no secrets).
It is generated from [`lib/api-docs.ts`](../lib/api-docs.ts).

## Security

- Only a SHA-256 hash of each key is stored; the key is shown once.
- Keys act as a workspace admin for campaigns, posts, stories, emails, and logs.
  They cannot manage team members, connect or disconnect Instagram, or manage
  API keys. Those need a signed-in owner or admin.
- Revoke a key in Settings and it stops working immediately.
