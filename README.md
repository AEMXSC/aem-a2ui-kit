# aem-a2ui-kit

Open starter kit for **Google A2UI (v0.9 / v1.0)** on **AEM Edge Delivery Services (EDS)**, **Document Authoring (DA)**, **Adobe Experience Workspace**, **Adobe Spectrum 2**, and **AEM Operational Telemetry (Optel)**.

Zero build step, zero framework runtime dependencies on live EDS pages.

## What's included

| Area | Path | What it does |
| --- | --- | --- |
| **Core A2UI Engine** | `scripts/a2ui/` | v0.9 & v1.0 protocol parser (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `userAction`), RFC 6901 JSON Pointer reactive store, guardrail & hallucination repair middleware, and AEM Optel emitter |
| **CMS Hydrator** | `scripts/a2ui/cms-hydrator.js` | Hydrates governed **DA sheets** and **AEM Content Fragments** directly into A2UI `/cms` data models so agents never hallucinate prices, SKUs, APRs, or disclosures |
| **Dual Catalogs** | `catalogs/eds-blocks/`, `catalogs/spectrum/` | Same A2UI JSONL stream rendered natively as **AEM EDS Blocks** (Fréscopa & SecurBank brand themes) or **Adobe Spectrum 2** (Experience Workspace) |
| **Hybrid EDS Block** | `blocks/a2ui-surface/` | Drop-in `A2UI Surface` DA block for inline generative UI islands inside static CDN-cached EDS pages, with live Protocol + Optel inspector |
| **Vertical Demos** | `demos/frescopa.html`, `demos/securbank.html` | **Fréscopa** Guided Coffee & Bundle Finder (DA sheet) and **SecurBank** Regulated Mortgage & Rate Advisor (AEM Content Fragments) |
| **Experience Workspace Panel** | `tools/a2ui-studio/` | Side panel using `da.live/nx/utils/sdk.js`, built-in **EW Agentic Chat** handoff (`actions.setPrompt`), DA block insertion (`actions.sendHTML`), live CMS override, guardrail injector, and Optel tab |
| **EW Agentic Chat Skill** | `skills/a2ui-surface/SKILL.md` | Installable in DA Skills Editor so EW's built-in assistant generates governed A2UI v1.0 JSONL streams |

## Live Demo (GitHub Pages)

- **Kit Hub:** https://aemxsc.github.io/aem-a2ui-kit/
- **Adobe Spectrum 2 Demo:** https://aemxsc.github.io/aem-a2ui-kit/demos/spectrum.html
- **Fréscopa Commerce Hybrid Demo:** https://aemxsc.github.io/aem-a2ui-kit/demos/frescopa.html
- **SecurBank FSI Hybrid Demo:** https://aemxsc.github.io/aem-a2ui-kit/demos/securbank.html
- **Experience Workspace A2UI Studio (`?demo=1`):** https://aemxsc.github.io/aem-a2ui-kit/tools/a2ui-studio/studio.html?demo=1

## Quick start (zero install)

```bash
npm test
npm run dev
```

Open:
- Hub: `http://127.0.0.1:4173/`
- Fréscopa Commerce Hybrid Demo: `http://127.0.0.1:4173/demos/frescopa.html`
- SecurBank FSI Hybrid Demo: `http://127.0.0.1:4173/demos/securbank.html`
- Experience Workspace A2UI Studio (`?demo=1`): `http://127.0.0.1:4173/tools/a2ui-studio/studio.html?demo=1`

## Install into any AEM EDS site (e.g. `AEMXSC/frescopa26`)

```bash
# Preview what will be copied first
npx github:AEMXSC/aem-a2ui-kit install --dry-run

# Install blocks/a2ui-surface, scripts/a2ui, catalogs, and skills/a2ui-surface
npx github:AEMXSC/aem-a2ui-kit install
```

## Add to Experience Workspace (`author.aem.live` / `da.live`)

1. **Panel (`library` sheet in DA config):**
   - Title: `A2UI Studio`
   - Path: `https://main--aem-a2ui-kit--aemxsc.aem.page/tools/a2ui-studio/studio.html` (auto-detects `author.aem.live` vs `da.live` for the EW SDK and workspace links; append `?demo=1` for standalone demos)
2. **Built-in Agentic Chat Skill:**
   - Open `https://author.aem.live/apps/skills#/{org}/{site}` (or `https://da.live/apps/skills#/{org}/{site}`) and paste `skills/a2ui-surface/SKILL.md` (or upload to `/.da/skills/a2ui-surface.md` and approve in the `skills` sheet).
3. **Author an inline A2UI island on any DA page (supports DA sheets, Content Fragments, Adobe Commerce Catalog Service, or live `.plain.html` blocks + Cohorts):**

| A2UI Surface | |
| --- | --- |
| Preset | frescopa |
| Catalog | eds-blocks |
| Cohort | returning-member |
| CMS Source | /content/frescopa/products.json |
| CMS Type | da-sheet |

## Omnichannel Companion (Native Mobile App)

Pair this web & Experience Workspace kit with [`keepthebyte/a2ui-app-editor`](https://github.com/keepthebyte/a2ui-app-editor) to reuse the exact same DA website blocks inside native iOS / Android / Flutter A2UI screens per cohort:
`https://da.live/app/keepthebyte/a2ui-app-editor/tools/app-editor?site=AEMXSC/frescopa26`

## AEM Operational Telemetry (Optel)

`scripts/a2ui/telemetry.js` emits cookieless, PII-free `sampleRUM` checkpoints on live EDS pages and dispatches `CustomEvent('a2ui:telemetry')` for downstream Adobe Analytics / CJA / AEP Web SDK (`alloy`) adapters:

- `a2ui:surface` — surface rendered + render latency + component count
- `a2ui:hydrate` — governed DA sheet / Content Fragment bound
- `a2ui:action` — visitor input or interactive widget action
- `a2ui:conversion` — bundle checkout or rate-lock conversion
- `a2ui:fallback` — guardrail auto-repaired alias or blocked hallucinated widget
