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

*Proves the **Web A2UI win** on an AEM Edge Delivery page (no React rebuild on web): visitors can prompt the page for bespoke shopping flows nobody pre-authored, rendered strictly with verbatim Fréscopa EDS blocks, governed Commerce SKUs, and a working mini-cart.*

![Fréscopa Coffee Finder and Top Presenter Bar](docs/screenshots/frescopa-demo.png)

- **Top Presenter Bar (44px Adobe Spectrum 2 chrome above the brand header):** Switch **Cohort** (`New Visitor`, `Returning Member`, `Pour-Over Enthusiast`), toggle **`Glass Box: Off/On`** (live JSONL + guardrail inspector), click **`Test rogue LLM`**, or **`Connect Live AI`** — keeps the brand canvas 100% uncluttered (click `×` to hide presenter controls completely).
- **Dynamic Governance Receipt:** Whenever you prompt the page, switch cohorts, or trigger a rogue LLM test, a 1-line receipt appears immediately below the Ask bar showing the A2UI component count, governed `/cms` bindings, and a 1-click **`Inspect JSONL`** button to open the Glass Box.
- **Type a request or click a starter chip** (`Gift under $200 + note`, `1-tap subscriber refill`, `Compare roasts`) → reshapes the Fréscopa page live using governed catalog components and Commerce SKUs.
- **Click brew tabs** (`Espresso`, `Pour-Over`, `Drip`, `Cold Brew`), **drag the daily cups slider**, and **toggle cards** → recalculates 15% multi-item savings from `/cms` prices in real time.
- **Connect Live AI (Gemini / OpenAI / Cloudflare Worker):** Click **`Connect Live AI`** in the Top Presenter Bar → paste a **Gemini** or **OpenAI** API key (stored in browser `sessionStorage` only) or point to a deployed `workers/a2ui-agent` URL → type **any free-form request** (e.g. *"Show me only light roasts under \$25 and add a form asking what grinder I own"*) and watch live LLM-generated A2UI v1.0 JSONL render verbatim Fréscopa blocks alongside the Glass Box audit panel (`0 repaired · 0 blocked`).

![Live Gemini A2UI generation with Glass Box JSONL viewer](docs/screenshots/frescopa-live-glassbox.png)

- **Click `Add bundle to bag` (or `Bag (n)` in header)** → opens the Fréscopa mini-cart drawer with SKUs, quantities, 15% bundle savings, **Clear bag**, and **Checkout**.
- **Click bottom-right `A2UI · Optel` dock** (presenter tools): swap **Brand EDS ↔ Spectrum 2**, push a live **Governed Content Fragment price update**, or inspect live `viewblock` / `click` / `convert` events and AA/CJA XDM payloads.

---

### 2. SecurBank Mortgage Advisor (`/securbank`)

*Proves regulated FSI generative UI on AEM: visitors can ask complex mortgage questions to reshape the calculator on the fly while every APR, fee, and disclosure stays locked to governed AEM Content Fragments.*

![SecurBank Mortgage and Rate Advisor](docs/screenshots/securbank-demo.png)

- **Switch `Cohort` in the Top Presenter Bar** (`First-Time Buyer`, `Refinance Saver`, `Move-Up Buyer`) → watch the **hero photography and copy personalize live** (`hero.webp` → `mortgage.webp` / `online.webp` / `cards.webp`) AND **A2UI structurally morph the card** (`Refinance Saver` injects a **live Current Mortgage Rate slider** that recalculates monthly savings, break-even months, and 5-yr net savings against governed APRs in real time; `Move-Up Buyer` injects a Private Mortgage Banker Callback form) with a 1-line **Governance Receipt** (`Inspect JSONL`).
- **Click `Test rogue LLM` in the Top Presenter Bar:** Injects an unconstrained LLM payload attempting an unapproved `4.25%` promo modal + `javascript:` URL, automatically opens the Glass Box, proves AEM + A2UI blocking the rogue widget (`1 blocked`), preserves the governed Content Fragment APRs, and logs an Optel `error` checkpoint.
- **Bi-directional Step-2 Loop (Live AI):** Click **`Connect Live AI`** in the Top Presenter Bar, ask any free-form request, fill in any generated form/widget, and click its button — the runtime sends a structured `userAction` + captured form state back to the LLM to stream **Step 2** live.
- **Click `Buy a home` / `Refinance` tabs and drag Property Value & Down Payment sliders** → recalculates loan amount, monthly P&I, and estimated total interest live via A2UI data bindings.
- **Click `Get a mortgage offer`** → fires an A2UI `userAction` + AEM Optel `convert` checkpoint bound to the governed APR.
- **Click bottom-right `A2UI · Optel` dock** → switch cohorts, push a live **30-Yr APR (%)** Content Fragment update across any active layout, or toggle `Brand EDS` ↔ `Spectrum 2`.

---

### 3. Adobe Spectrum 2 Reference (`/spectrum`)

*Proves dual-catalog portability: the exact same A2UI JSONL stream and governed AEM Content Fragment bindings rendered natively in Adobe Spectrum 2 (`da.live/nx2`) for enterprise portals and Experience Workspace tools.*

![Adobe Spectrum 2 dual-catalog surface](docs/screenshots/spectrum-demo.png)

- Interact with the exact same `Buy a home` / `Refinance` tabs, sliders, and offer action rendered as native Adobe Spectrum 2 components—or open **A2UI Studio** to switch between Fréscopa and SecurBank on the fly.

---

### 4. Omnichannel Mobile Companion (`/mobile`)

*Proves the **Mobile A2UI win** alongside **Web + Mobile sync**: change native mobile screen structures through A2UI JSON with zero App Store release, while AEM Content Fragments keep prices, SKUs, and APRs governed across every layout.*

| Mobile App Focus (`Fréscopa Gift under $200`) | Web + Mobile Sync (`SecurBank Compare + Callback`) |
| --- | --- |
| ![Fréscopa Mobile Companion](docs/screenshots/mobile-frescopa.png) | ![SecurBank Mobile Companion](docs/screenshots/mobile-securbank.png) |

- **Mobile app view (default):** Pick **Fréscopa** or **SecurBank**, ask a customer request (e.g., `Gift under $200 + note` or `Compare rates + callback`), and watch the 396px native brand screen re-compose via A2UI JSONL with no App Store release.
- **Update governed AEM content:** Change **Midnight Espresso ($)** or **30-Year Fixed APR (%)** and click **Push to app** to see the AEM Content Fragment value propagate across every composed screen.
- **Web + mobile sync toggle:** Switch top-right to **Web + mobile sync** to watch the AEM Edge Delivery web surface and the 396px mobile app morph in exact lockstep from one shared A2UI stream. Expand **Cohort, A2UI JSONL stream, and Optel telemetry** when presenting technical details.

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
| **Hybrid EDS Block** | `blocks/a2ui-surface/` | Drop-in `A2UI Surface` block for inline generative UI islands inside static CDN-cached EDS pages, with Spectrum 2 Top Presenter Bar, dynamic Governance Receipt, and Optel dock |
| **Live AI Worker** | `workers/a2ui-agent/` | Zero-dependency Cloudflare Worker proxy (`GEMINI_API_KEY` / `OPENAI_API_KEY` secret) for shared live A2UI v1.0 JSONL streaming and Step-2 `userAction` loops |
| **Design System Spec** | `DESIGN.md` | Google Stitch-format visual language contract covering Spectrum 2 chrome, Fréscopa Atelier, SecurBank FSI, and the UI/UX Pro Max pre-delivery checklist |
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
