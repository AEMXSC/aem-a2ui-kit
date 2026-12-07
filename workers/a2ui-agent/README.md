# `aem-a2ui-agent` Cloudflare Worker

50-line Cloudflare Worker proxy holding `GEMINI_API_KEY` or `OPENAI_API_KEY` server-side as a Wrangler secret so any visitor on `*.aem.page`, `*.aem.live`, or GitHub Pages gets live free-form A2UI v1.0 JSONL generation with zero browser key entry.

## Deploy

```bash
cd workers/a2ui-agent
npx wrangler secret put GEMINI_API_KEY   # or OPENAI_API_KEY
npx wrangler deploy
```

## Connect to `aem-a2ui-kit`

Open the bottom-right **`A2UI · Optel`** dock on `/frescopa` or `/securbank` (or the **Live AI agent** drawer on `/mobile`), select **Worker URL**, paste your deployed `https://aem-a2ui-agent.<your-subdomain>.workers.dev` URL, and click **Connect**.
