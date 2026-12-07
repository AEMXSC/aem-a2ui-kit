# aem-a2ui-kit

Open starter kit for **Google A2UI (v0.9 / v1.0)** on **AEM Edge Delivery Services (EDS)**, **Experience Workspace (EW)**, **Adobe Spectrum 2**, and **AEM Operational Telemetry (Optel)**.

Zero build step, zero framework runtime dependencies on live EDS pages.

## Live Demos

| Experience | AEM Edge Delivery (`aem.page`) | GitHub Pages |
| --- | --- | --- |
| **Kit Hub** | https://main--aem-a2ui-kit--aemxsc.aem.page/ | https://aemxsc.github.io/aem-a2ui-kit/ |
| **Fréscopa Guided Coffee Finder** | https://main--aem-a2ui-kit--aemxsc.aem.page/frescopa | https://aemxsc.github.io/aem-a2ui-kit/demos/frescopa.html |
| **SecurBank Mortgage & Rate Advisor** | https://main--aem-a2ui-kit--aemxsc.aem.page/securbank | https://aemxsc.github.io/aem-a2ui-kit/demos/securbank.html |
| **Adobe Spectrum 2 Reference** | https://main--aem-a2ui-kit--aemxsc.aem.page/spectrum | https://aemxsc.github.io/aem-a2ui-kit/demos/spectrum.html |
| **Omnichannel Mobile Companion** | https://main--aem-a2ui-kit--aemxsc.aem.page/mobile | https://aemxsc.github.io/aem-a2ui-kit/demos/mobile.html |
| **A2UI Studio (EW Side Panel)** | https://main--aem-a2ui-kit--aemxsc.aem.page/tools/a2ui-studio/studio.html?demo=1 | https://aemxsc.github.io/aem-a2ui-kit/tools/a2ui-studio/studio.html?demo=1 |

---

## What to click, change, and see in each demo

### 1. Fréscopa Coffee Finder (`/frescopa`)

*Proves an agentic A2UI surface rendered with verbatim Fréscopa EDS blocks, governed prices/SKUs, and an interactive Adobe Commerce cart.*

![Fréscopa Coffee Finder and interactive Bag drawer](docs/screenshots/frescopa-demo.png)

- **Click brew tabs** (`Espresso`, `Pour-Over`, `Drip`, `Cold Brew`) → filters the roast & machine cards in real time without a page reload.
- **Drag the daily cups slider** (`1–6 cups`) → updates recommended bag cadence and bundle copy live.
- **Click cards (`Add to cart` / `In bundle ✓`)** → toggles items in the bundle and recalculates 15% multi-item savings from `/cms` prices (never LLM-invented).
- **Click `Add bundle to bag` (or `Bag (n)` in header)** → opens the Fréscopa mini-cart drawer with SKUs, quantities, 15% bundle savings, **Clear bag**, and **Checkout**.
- **Click bottom-right `A2UI · Optel` dock** (presenter tools):
  - Switch **Cohort** (`New Visitor`, `Returning Member`, `Pour-Over Enthusiast`) → watch the surface re-target defaults and copy.
  - Switch **Catalog** (`AEM EDS` ↔ `Spectrum 2`) → the exact same A2UI JSONL payload re-renders in Adobe Spectrum 2 with zero code changes.
  - Inspect **Telemetry** → see live `viewblock` / `click` / `convert` events and the AA/CJA XDM payload as you interact.

---

### 2. SecurBank Mortgage Advisor (`/securbank`)

*Proves regulated FSI UI where APRs, fees, and NMLS/FDIC disclosures are locked to AEM Content Fragments—never hallucinated.*

![SecurBank Mortgage and Rate Advisor](docs/screenshots/securbank-demo.png)

- **Click loan tabs** (`Buy a home` / `Refinance`) → swaps APR, terms, and product highlights from `/content/securbank/rates.json`.
- **Drag Property Value & Down Payment sliders** → recalculates loan amount, monthly P&I, and estimated total interest live via A2UI data bindings.
- **Click `Get a mortgage offer`** → fires an A2UI `userAction` + AEM Optel `convert` checkpoint and returns a confirmation bound to the governed APR.
- **Click bottom-right `A2UI · Optel` dock** → switch cohorts (`First-Time Buyer`, `Refinance Saver`, `Jumbo High-Net-Worth`) or toggle `AEM EDS` ↔ `Spectrum 2`.

---

### 3. Adobe Spectrum 2 Reference (`/spectrum`)

*Proves dual-catalog portability: the exact same A2UI JSONL stream and governed AEM Content Fragment bindings rendered natively in Adobe Spectrum 2 (`da.live/nx2`) for enterprise portals and Experience Workspace tools.*

![Adobe Spectrum 2 dual-catalog surface](docs/screenshots/spectrum-demo.png)

- Interact with the exact same `Buy a home` / `Refinance` tabs, sliders, and offer action rendered as native Adobe Spectrum 2 components—or open **A2UI Studio** to switch between Fréscopa and SecurBank on the fly.

---

### 4. Omnichannel Web + Mobile Companion (`/mobile`)

*Proves **why AEM + A2UI beats React/Next.js + Headless CMS**: one customer intent morphs **both** an AEM Edge Delivery web surface (`0 KB` React runtime) and a 390px native mobile viewport simultaneously via `updateComponents` — while governed AEM Content Fragments / Structured Content push live APRs, SKUs, and prices to every layout with zero code push or App Store release.*

| Fréscopa Web + Mobile Lockstep (`Gift under $200 + note`) | SecurBank Web + Mobile Lockstep (`Compare rates + callback`) |
| --- | --- |
| ![Fréscopa Mobile Companion](docs/screenshots/mobile-frescopa.png) | ![SecurBank Mobile Companion](docs/screenshots/mobile-securbank.png) |

- **Type a customer intent or click an intent chip** (e.g., *"Show me a giftable pour-over setup under $200 with a gift note"* or *"Compare 15-yr vs 30-yr mortgage rates and have a loan officer call me tomorrow"*) → watch **both** the AEM Edge Delivery web preview and the 390px mobile app morph simultaneously into a brand-new composite screen (real filtered SKUs + gift note input, or `ComparisonTable` + callback intake form) — something Content Fragments alone cannot do.
- **Push a governed AEM Content Fragment / Catalog value** (`30-Yr Fixed APR (%)` or `Midnight Espresso ($)`) and click **Push to Web & Mobile** → proves what **CF owns** (`@path` facts updating every active layout across Web & Mobile instantaneously) alongside what **A2UI owns** (`updateComponents` screen structure).
- **Toggle `Web + Mobile Lockstep` ↔ `Mobile + JSONL Inspector`** → inspect the live shared `/prefs`, `/bundle` / `/recommended` model, AEM Optel checkpoint counts, and exact A2UI v1.0 JSONL stream.

---

### 5. `A2UI Studio` inside Experience Workspace (`author.aem.live` / `da.live`)

*The focused side-rail extension alongside the live Experience Workspace Canvas.*

| Compose & Agentic Chat Handoff | Live AEM Optel (`bundles.aem.page`) |
| --- | --- |
| ![A2UI Studio Compose tab](docs/screenshots/a2ui-studio.png) | ![A2UI Studio AEM Optel tab](docs/screenshots/a2ui-studio-optel.png) |

- **Compose tab:** Pick Brand, Catalog, and Cohort → click **Ask EW Chat** (sends a `/a2ui-surface` prompt to EW Agentic Chat), **Insert Block** (drops the `a2ui-surface` table block onto the open page), or **Save JSONL** (writes the stream to EW). Expand **A2UI v1.0 JSONL Stream** to hand-edit and validate.
- **Content & Guardrails tab:**
  - Click **Pull Live `.plain.html`** (`aemxsc / frescopa26 / /index / cards-product`) → hydrates live product rows from `frescopa26` directly into `/cms`.
  - Change **Midnight Espresso Price ($)** (or **30-Year Fixed APR**) and click **Apply Delta** → pushes a governed `/cms` data delta to the stream.
  - Click **Test Hallucination Guardrail** → injects an unapproved LLM widget, a bad component alias (`CoffeeCard`), and a `javascript:` URL to show exact auto-repair and blocked-fallback audit output.
- **AEM Optel tab:**
  - **Live Optel:** Query real 7-day `bundles.aem.page` data for any domain + domain key (stored in browser `sessionStorage` only) or click **Try Public Demo** (`emigrationbrewing.com`).
  - **Session / Synthetic Holdout:** Inspect live session checkpoints and AA/CJA XDM payloads, or compare A2UI vs. static control cohort lift.

---

## What's included

| Area | Path | What it does |
| --- | --- | --- |
| **Core A2UI Engine** | `scripts/a2ui/` | v0.9 & v1.0 protocol parser (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `userAction`), RFC 6901 JSON Pointer reactive store, guardrail & hallucination repair middleware, and AEM Optel emitter + live reader |
| **CMS & Commerce Hydration** | `scripts/a2ui/cms-hydrator.js`, `commerce-bridge.js` | Hydrates governed Experience Workspace structured content, AEM Content Fragments, Adobe Commerce Catalog Service GraphQL, and live `.plain.html` EDS blocks directly into `/cms` |
| **Dual Catalogs** | `catalogs/eds-blocks/`, `catalogs/spectrum/` | Same A2UI JSONL stream rendered natively as **AEM EDS Blocks** (verbatim Fréscopa & SecurBank themes) or **Adobe Spectrum 2** |
| **Hybrid EDS Block** | `blocks/a2ui-surface/` | Drop-in `A2UI Surface` block for inline generative UI islands inside static CDN-cached EDS pages, with discreet Spectrum 2 presenter dock |
| **Mobile Companion Block** | `blocks/mobile-companion/` | Authentic 390px Fréscopa & SecurBank mobile app viewport driven by the exact same A2UI streams and governed `/cms` data |
| **Experience Workspace Panel** | `tools/a2ui-studio/` | Lean side rail supporting `author.aem.live` & `da.live` SDK (`actions.setPrompt`, `actions.sendHTML`, `actions.daFetch`), live `.plain.html` hydration, guardrail test, and live Optel tab |
| **EW Agentic Chat Skill** | `skills/a2ui-surface/SKILL.md` | Installable in Experience Workspace Skills Editor so EW's built-in assistant generates governed A2UI v1.0 JSONL streams |

## Quick start (zero install)

```bash
npm test
npm run dev
```

## Install into any AEM EDS site (e.g. `AEMXSC/frescopa26`)

```bash
# Preview what will be copied first
npx github:AEMXSC/aem-a2ui-kit install --dry-run

# Install blocks/a2ui-surface, scripts/a2ui, catalogs, and skills/a2ui-surface
npx github:AEMXSC/aem-a2ui-kit install
```

## Add to Experience Workspace (`author.aem.live` / `da.live`)

1. **Panel (`library` sheet in EW config):**
   - Title: `A2UI Studio`
   - Path: `https://main--aem-a2ui-kit--aemxsc.aem.page/tools/a2ui-studio/studio.html` (auto-detects `author.aem.live` vs `da.live`; append `?demo=1` for standalone use)
2. **Built-in Agentic Chat Skill:**
   - Open `https://author.aem.live/apps/skills#/{org}/{site}` (or `https://da.live/apps/skills#/{org}/{site}`) and paste `skills/a2ui-surface/SKILL.md` (or upload to `/.da/skills/a2ui-surface.md` and approve in the `skills` sheet).
3. **Author an inline A2UI surface on any page:**

| A2UI Surface | |
| --- | --- |
| Preset | frescopa |
| Catalog | eds-blocks |
| Cohort | returning-member |
| CMS Source | /content/frescopa/products.json |
| CMS Type | da-sheet |

## AEM Operational Telemetry (Optel)

`scripts/a2ui/telemetry.js` emits cookieless, PII-free `sampleRUM` checkpoints accepted by the live AEM Optel collector, reads live 7-day bundles directly from `bundles.aem.page` (applying weighted views, bot/prerender filtering, and p75 LCP/INP), and dispatches `CustomEvent('a2ui:telemetry')` for Adobe Analytics / CJA / AEP Web SDK (`alloy`):

- `viewblock` — A2UI surface rendered (`a2ui:surface`)
- `loadresource` — governed Content Fragment / structured content hydrated (`a2ui:hydrate`)
- `click` — visitor tab, slider, or card interaction (`a2ui:action`)
- `convert` — Fréscopa bundle add-to-bag / checkout or SecurBank rate-lock (`a2ui:conversion`)
- `error` — guardrail auto-repaired alias or blocked hallucinated widget (`a2ui:fallback`)
