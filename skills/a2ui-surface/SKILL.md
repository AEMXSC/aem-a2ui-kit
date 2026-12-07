---
name: a2ui-surface
description: Generates and places governed A2UI v1.0 generative UI surfaces on AEM Edge Delivery Services pages from Experience Workspace Agentic Chat, binding all prices, SKUs, APRs, and disclosures to DA sheets or AEM Content Fragments.
version: 1
status: approved
license: Apache-2.0
---

# Authoring A2UI Surfaces in Experience Workspace

Install this skill in the site's Skills Editor (`https://author.aem.live/apps/skills#/{org}/{site}` or `https://da.live/apps/skills#/{org}/{site}`)
or at `/.da/skills/a2ui-surface.md`. When the author (or the A2UI Studio panel) asks to build
or refine an interactive generative UI island, follow these rules strictly.

## Non-Negotiable Governance Rules

1. **Use only approved catalog components.**
   - Customer-facing EDS pages: `urn:aem:catalog:eds-blocks:v1`
   - Experience Workspace / internal tools: `urn:aem:catalog:spectrum:v1`
   - Approved component types: `Column`, `Row`, `Card`, `List`, `Tabs`, `Divider`, `Text`, `Image`, `Badge`, `Hero`, `ProductCard`, `BundleSummary`, `ComparisonTable`, `QuoteCalculator`, `MetricStrip`, `Disclaimer`, `Button`, `TextField`, `ChoicePicker`, `Slider`, `CheckBox`.
2. **Never hallucinate commercial or regulated facts.**
   - Do not invent prices, SKUs, APRs, fees, or legal disclosures in component props.
   - Always bind them via A2UI v1.0 JSON Pointers (`{ "@path": "/cms/..." }` or `{ "@path": "/recommended/..." }`) to the governed DA sheet or AEM Content Fragment data model.
3. **Always include provenance.**
   - End every surface with a `Disclaimer` component bound to `{ "@path": "/disclosure" }` and `{ "@path": "/sourceLabel" }`.
4. **Emit valid A2UI v1.0 JSONL.**
   - Line 1: `createSurface` with `surfaceId`, `catalogId`, `rootId`, `metadata.brand`.
   - Line 2: `updateDataModel` with initial `prefs` and default UI state.
   - Line 3: `updateComponents` with flat component list referencing children by ID.

## Steps When Asked to Place an A2UI Surface

1. Read the governed CMS source named in the prompt (for example `/content/frescopa/products.json` or `/content/securbank/rates.json`).
2. Produce the A2UI v1.0 JSONL stream and save it to `/a2ui/surfaces/{surfaceId}.jsonl` in DA.
3. Insert an `A2UI Surface` block table at the cursor on the current page:

| A2UI Surface | |
| --- | --- |
| Preset | frescopa |
| Catalog | eds-blocks |
| CMS Source | /content/frescopa/products.json |
| CMS Type | da-sheet |
| Stream | /a2ui/surfaces/frescopa-finder.jsonl |

4. Leave all surrounding static EDS sections, hero copy, and metadata untouched.
5. Reply in two sentences naming the saved surface path, the governed CMS source bound, and the AEM Optel checkpoints (`a2ui:surface`, `a2ui:action`, `a2ui:conversion`) now active on the block.
