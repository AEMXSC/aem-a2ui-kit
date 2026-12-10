---
name: "AEM A2UI Starter Kit"
colors:
  primary: "#3B63FB"
  secondary: "#026169"
  background: "#F8F8F8"
  accent: "#B45B39"
---

# Design System: AEM A2UI Starter Kit

Semantic design specification following the **Google Stitch `DESIGN.md`** structure combined with **UI/UX Pro Max** pre-delivery craft and accessibility standards. Governs three distinct surfaces inside one repo without leaking chrome across them.

---

## 1. Atmosphere & Visual Direction

This kit houses **three intentionally distinct visual worlds** — never mix their tokens or chrome:

1. **Workspace & Kit Hub (Adobe Spectrum 2):** Calm, neutral light studio canvas built for Adobe authors, architects, and pre-sales presenters. Crisp 1px borders, clear typographic hierarchy, high information clarity, zero marketing fluff.
2. **Fréscopa Atelier (Retail & Commerce):** Warm, tactile specialty roastery inspired by artisanal packaging and café light. Paper-warm surfaces, deep charcoal espresso bars, burgundy display typography, terracotta actions. Must read as a genuine retail storefront — never a developer sandbox.
3. **SecurBank (Regulated Financial Services):** Trustworthy, crisp, uncluttered retail banking. Pure white elevated decision cards, deep maritime teal actions, generous negative space, legible tabular numerals, visible legal disclosures.

**Separation of Concerns Rule (Critical UX Principle):**
Never mix presenter/developer controls (cohort pickers, guardrail injectors, JSONL toggles, demo instructions) into the customer brand canvas. Presenter controls belong in a distinct Adobe Spectrum 2 ribbon or dock; the customer canvas stays pure brand UI with at most one native customer Ask bar.

---

## 2. Color Palette & Roles

### Adobe Spectrum 2 (Kit Hub, A2UI Studio, Mobile Frame Chrome, Presenter Ribbon)
- **Canvas Mist (`#F8F8F8`)** – Global workspace background so white panels lift cleanly without heavy drop shadows.
- **Pure Surface (`#FFFFFF`)** – Primary cards, inspector panels, Glass Box JSONL viewer.
- **Hairline Border (`#E1E1E1`)** – 1px structural boundaries separating panels and tables.
- **Obsidian Ink (`#131313`)** – Primary headings, active dark segment pills, high-contrast numerals.
- **Graphite Secondary (`#505050`)** – Supporting prose, labels, metadata (passes WCAG AA 4.5:1 on `#FFFFFF`).
- **Spectrum Accent Blue (`#3B63FB`)** – Single primary action color (`Compose`, `Connect`, `Push`), focus outlines.
- **Verified Green (`#126C3B` on `#E6F6EC`)** – Live AI connected badge, zero-hallucination guardrail pass.
- **Guardrail Amber (`#8C3800` on `#FFF2E6`)** – Blocked rogue LLM component fallback cards and warnings.

### Fréscopa Atelier (Verbatim from `AEMXSC/frescopa26`)
- **Warm Paper (`#F7F3EC` / `oklch(97% 0.010 82deg)`)** – Primary card surface and light page band.
- **Linen Paper (`#F0EAE0` / `oklch(94.8% 0.015 78deg)`)** – Finder section background behind product cards.
- **Roast Charcoal (`#231F1C` / `oklch(18.8% 0.017 48deg)`)** – Sticky header, mobile tab bar, bundle summary bar.
- **Burgundy Display (`#6B2424` / `oklch(34% 0.093 25deg)`)** – Product titles and section headings.
- **Terracotta Clay (`#B45B39` / `oklch(60.5% 0.116 44deg)`)** – Primary cart/checkout CTAs and active selection borders.
- **Warm Amber (`#D89C4E` / `oklch(76% 0.125 68deg)`)** – Subtle eyebrow accents on dark charcoal photography only.

### SecurBank (Verbatim from `aem-showcase/securbank`)
- **Bank White (`#FFFFFF`)** – Primary page canvas and elevated mortgage decision card.
- **Maritime Teal (`#026169`)** – Primary CTAs, slider tracks, active cohort/intent chips, brand mark accent.
- **Deep Teal Hover (`#024F55`)** – Interactive hover state for primary buttons.
- **Ice Tint (`#E1EFF0`)** – Highlighted APR column, rate badges, and confirmation callouts.
- **Slate Neutral (`#F3F2F6`)** – Segmented tab track background and subtle table headers.
- **Ink Charcoal (`#2C2C2C`)** – Body copy and tabular financial readouts.

---

## 3. Typography Hierarchy

- **Workspace / SecurBank:** `'Adobe Clean', adobe-clean, 'Source Sans Pro', -apple-system, sans-serif`
- **Fréscopa Display:** `'Schibsted Grotesk', system-ui, sans-serif` (weights `700`–`800`, tight tracking `-0.02em`)
- **Fréscopa Body:** `'Hanken Grotesk', system-ui, sans-serif` (weights `400`–`600`)
- **Code / JSONL Glass Box:** `ui-monospace, 'SFMono-Regular', Consolas, monospace` (`11.5px`–`12px`, `line-height: 1.45`)

**Typographic Rules:**
- **Sentence case everywhere** for UI labels, buttons, tabs, and helper copy. Reserve uppercase strictly for verbatim brand hero eyebrows (`AUTUMN HARVEST`, `SECURBANK HOME LENDING`) and small product badges (`COFFEE`, `MACHINE`).
- **Tabular numerals (`font-variant-numeric: tabular-nums`)** on all prices, APRs, monthly payments, savings, and Optel KPIs so numbers never jitter when sliders move.
- **Max prose measure:** `60–72ch` for explanations and demo descriptions.
- **Zero AI typographic tells:** No middle-dot metadata chains (`A · B · C`), no `WORD — fragment` labels, no trailing `→` on every button, no emoji icons.

---

## 4. Component Styling & States

- **Primary Action Buttons:** Full pill (`border-radius: 999px`), height `40px`–`44px` (`36px` in compact rails), active verb labels (`Tailor view`, `Add bundle to bag`, `Update CF`), `150ms` hover background transition.
- **Segmented Controls:** Pill container (`#ECECEC` or `#F3F2F6`, `padding: 4px`) with elevated white active pill (`box-shadow: 0 1px 3px rgba(0,0,0,0.1)`).
- **Inputs & Sliders:** Minimum `40px`–`44px` hit height, visible `2px` focus ring in the active brand accent (`#3B63FB` / `#B45B39` / `#026169`), instant live readout while dragging.
- **Glass Box JSONL Panel:** Calm white Spectrum 2 card (`1px solid #E1E1E1`, `border-radius: 16px`) showing provider status badge, guardrail audit counters (`approved`, `repaired`, `blocked`), active component type tags, and wrapped JSONL (`overflow-wrap: anywhere` — never causes horizontal page overflow).
- **Guardrail Fallback Card:** Amber-tinted audit block (`#FFF2E6` background, `#F7C59F` border) naming the blocked component and confirming governed Content Fragment data stayed intact.

---

## 5. Layout & Spacing Principles

- **Base Grid:** `8px` spacing rhythm (`8 / 12 / 16 / 20 / 24 / 32px`).
- **Progressive Disclosure:** At most **2 visible control rows** above any primary interactive surface. Secondary technical inspection (JSONL stream, Optel counters, BYOK credentials) reveals on demand via a clear 1-click receipt or top presenter ribbon.
- **Grid Safety:** Always set `min-width: 0` on CSS Grid children containing `<pre>`, tables, or flex bars so long JSONL lines never clip sibling KPI cards.
- **Breakpoints & Touch Targets:** Clean reflow at `375px`, `768px`, `1024px`, `1440px`; interactive buttons/tabs minimum `44px` height on touch/mobile surfaces.

---

## 6. UI/UX Pro Max Pre-Delivery Checklist

Before shipping any change to `/`, `/frescopa`, `/securbank`, `/mobile`, `/spectrum`, or `A2UI Studio`:

- [ ] **No emojis as UI icons** (use clean SVG or crisp typography)
- [ ] **`cursor: pointer`** on all clickable controls
- [ ] **Smooth, restrained transitions** (`150ms`–`240ms`, triggered only by user actions)
- [ ] **`prefers-reduced-motion` respected** for surface morph animations
- [ ] **WCAG AA contrast (>= 4.5:1)** on all text, pills, badges, and disclaimers
- [ ] **Visible `:focus-visible` keyboard focus rings** on every button, input, tab, and slider
- [ ] **Zero horizontal overflow / clipped KPIs** verified by real screenshot inspection at desktop and 390px mobile
- [ ] **Brand integrity:** Customer-facing brand pages never expose raw developer jargon unless Presenter / Glass Box mode is explicitly active
