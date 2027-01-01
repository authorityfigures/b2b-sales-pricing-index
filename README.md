# B2B Sales & GTM Software Pricing Index (2026 Open Dataset)

[![License: CC BY 4.0](https://img.shields.io/badge/License-CC%20BY%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by/4.0/)
[![Vendors Tracked](https://img.shields.io/badge/Vendors%20Tracked-73-0f766e.svg)](./data/vendors.json)
[![Last Verified](https://img.shields.io/badge/Last%20Verified-2027--01--01-2563eb.svg)](./data/summary.json)
[![Validate Dataset](https://github.com/authorityfigures/b2b-sales-pricing-index/actions/workflows/validate.yml/badge.svg)](https://github.com/authorityfigures/b2b-sales-pricing-index/actions/workflows/validate.yml)

**The open, machine-readable dataset of live-audited B2B sales, outbound, AI SDR, contact database, and GTM software pricing — maintained by [bravabase.ai](https://bravabase.ai/).**

Every price, credit weight, billing rule, and changelog entry in this repository is verified directly against live vendor pricing pages, official documentation, embedded calculators, and terms of service — never crowdsourced review-site guesses. Free to query, chart, fork, and cite under [CC-BY-4.0](./LICENSE).

> **Interactive tools & full study:**  
> [Interactive Pricing Index](https://bravabase.ai/tools/sales-tool-pricing-index/) · [2026 Pricing Study (73 Vendors)](https://bravabase.ai/blog/b2b-sales-software-pricing-study-2026) · [Outbound Stack Cost Calculator](https://bravabase.ai/tools/outbound-stack-cost-calculator/) · [Roast My Outbound Stack](https://bravabase.ai/tools/roast-my-outbound-stack/) · [Live Price-Change Tracker](https://bravabase.ai/pricing-changes/)

---

## Headline Findings (73-Vendor Audit, Nov 2026 – Jan 2027)

| Metric | Verified Finding | Context |
| :--- | :--- | :--- |
| **Quote-Only Wall Rate** | **13.7%** (10 of 73 vendors) | Zero published dollar prices on Cognism, SalesIntel, Seamless.AI, Qualified, Outreach, 6sense, Bombora, Gong, Donna, and Dialpad. ZoomInfo exited quote-only in Dec 2026 (`GTM One Starter` from `$3K/yr`, `Pro` from `$10K/yr`, unlimited users). Highest in Buying Signals (**33.3%**) and Contact Databases (**21.4%**); **0.0%** in LinkedIn Outreach & Workflow tools. |
| **Median "Monthly Tax"** | **+25.4%** markup *(mean +33.6%)* | Across 43 self-serve USD vendors publishing both monthly and annual entry rates (median annual discount **20.2%**). Ranges from **+7.4%** (Lavender) and **+10.8%** (Clay Launch) up to **+107.5%** (RocketReach US Essentials, `$69/mo` vs `$399/yr`). |
| **Verified Email Cost Spread** | **24×** (`$0.025` – `$0.582`) | Across 13 live-verified contact tools on monthly entry plans: from **`$0.025`** (Hunter Starter) and **`$0.026`** (Apollo Basic) to **`$0.582`** (UpLead Essentials). Direct-dial phone lookups range from **`$0.05`** (Lead411 Spark) and **`$0.21`** (Apollo 8 cr) to **`$0.65`** (Kaspr Starter); bravabase moved to a unified Agent Actions pool on 1 Jan 2027 (`$99/mo` or `$1,069/yr` Solo 10K; `0` actions on repeat lookups). |
| **Classic Multi-Tool Stack Cost** | **`$4,882` / `$15,162` / `$58,888`/yr** | Standard 4-tool stack (Apollo Basic + Clay Launch + HeyReach Growth + Instantly) + LinkedIn Sales Navigator Core for **1 / 5 / 25 reps** billed annually (**`$5,952` / `$19,343` / `$76,701`/yr** billed monthly). Upgrading to Apollo Pro + Clay Growth raises 5-rep annual spend to **`$20,310`/yr** and 25-rep to **`$71,236`/yr**. |
| **Observed Pricing Shifts** | **49 verified events** | Logged across 28 daily price-watch snapshots (`2026-11-18` → `2026-12-31`), capturing Black Friday / Cyber Monday and holiday promo windows plus lasting shifts at Apollo, Apify, bravabase (`Agent Actions`), Clay (`$50` Flex), Evaboot, Expandi, Lindy, Lusha, Meet Alfred (`$1,499/mo` Unlimited), Reply.io (`$210` Agency Core), Snov.io, Valley, ZoomInfo (`GTM One`), and La Growth Machine. See [`CHANGELOG.md`](./CHANGELOG.md). |

---

## Dataset Files

| File | Format | Description |
| :--- | :--- | :--- |
| [`data/vendors.json`](./data/vendors.json) | JSON | Structured array of all **73 audited vendors** (`name`, `category`, `pricing_url`, `last_checked`, `quote_only`, `has_free_plan_or_trial`, `summary_fact`, `extracted_monthly_usd`, `extracted_annual_monthly_usd`, `monthly_tax_pct`, `bravabase_analysis_url`). |
| [`data/vendors.csv`](./data/vendors.csv) | RFC-4180 CSV | Exact row-for-row parity with `vendors.json`, ready for Excel, Google Sheets, DuckDB, and `pandas`. |
| [`data/price-changes.json`](./data/price-changes.json) | JSON | Chronological log of **49 observed pricing shifts & promo events** across 28 daily snapshots (`2026-11-18` → `2026-12-31`). |
| [`data/summary.json`](./data/summary.json) | JSON | Verified headline aggregates, category medians, unit-cost spread, and worked 1/5/25-rep stack totals matching the [2026 Pricing Study](https://bravabase.ai/blog/b2b-sales-software-pricing-study-2026). |

---

## Quick Start

### `curl` + `jq` (Find the highest Monthly Tax markups)

```bash
curl -sL https://raw.githubusercontent.com/authorityfigures/b2b-sales-pricing-index/main/data/vendors.json \
  | jq '[.[] | select(.monthly_tax_pct != null)] | sort_by(-.monthly_tax_pct)[:10] | .[] | {name, monthly: .extracted_monthly_usd, annual: .extracted_annual_monthly_usd, tax_pct: .monthly_tax_pct}'
```

### Python (`pandas`)

```python
import pandas as pd

url = "https://raw.githubusercontent.com/authorityfigures/b2b-sales-pricing-index/main/data/vendors.csv"
df = pd.read_csv(url)

print(f"Vendors tracked: {len(df)} | Quote-only: {df['quote_only'].mean():.1%}")
print(
    df.dropna(subset=["monthly_tax_pct"])
      .sort_values("monthly_tax_pct", ascending=False)[
          ["name", "category", "extracted_monthly_usd", "extracted_annual_monthly_usd", "monthly_tax_pct"]
      ]
      .head(10)
      .to_string(index=False)
)
```

### JavaScript / Node.js (`fetch`)

```javascript
const res = await fetch(
  "https://raw.githubusercontent.com/authorityfigures/b2b-sales-pricing-index/main/data/vendors.json"
);
const vendors = await res.json();

const quoteOnly = vendors.filter((v) => v.quote_only).map((v) => v.name);
console.log(`Quote-only vendors (${quoteOnly.length}/${vendors.length}):`, quoteOnly);
```

---

## Vendor Pricing Tables (All 73 Audited Tools)

> Prices show each vendor's lowest published **standard US-dollar entry plan** (before tax; temporary promotions excluded). `Entry (Annual /mo)` equals the annual bill ÷ 12 where billed upfront. `Monthly Tax` = `(Monthly − Annual) ÷ Annual`. Full tier details, credit rules, and regional currencies live in [`data/vendors.json`](./data/vendors.json).

### Contact Databases & Enrichment (14)

*Category median lowest entry: **$39.08/mo** · Quote-only rate: **21.4%** (3 of 14)*

| Vendor | Entry (Monthly) | Entry (Annual /mo) | Monthly Tax | Free / Trial | Checked | Links |
| :--- | ---: | ---: | ---: | :---: | :---: | :--- |
| **Apollo** | $65 | $49 | +32.7% | Yes | 2026-12-03 | [Pricing](https://www.apollo.io/pricing) · [Deep Dive](https://bravabase.ai/compare/apollo-pricing/) |
| **Cognism** | Quote-only | Quote-only | — | No | 2026-12-07 | [Pricing](https://www.cognism.com/pricing) · [Deep Dive](https://bravabase.ai/compare/cognism-pricing/) |
| **ContactOut** | $49 | $39 | +25.6% | Yes | 2026-11-13 | [Pricing](https://contactout.com/pricing) |
| **Evaboot** | $9 | $7.50 | +20.0% | No | 2026-12-13 | [Pricing](https://evaboot.com/pricing) |
| **Hunter** | $49 | $34 | +44.1% | Yes | 2026-12-22 | [Pricing](https://hunter.io/pricing) · [Deep Dive](https://bravabase.ai/compare/hunter-io-pricing/) |
| **Kaspr** | $65 | $49 | +32.7% | Yes | 2026-11-25 | [Pricing](https://www.kaspr.io/pricing) |
| **Lead411** | $49 | $40.83 | +20.0% | Yes | 2026-11-16 | [Pricing](https://www.lead411.com/pricing/) |
| **Lusha** | $49.90 | $37.43 | +33.3% | Yes | 2026-12-08 | [Pricing](https://www.lusha.com/pricing/) |
| **RocketReach** | $69 | $33.25 | +107.5% | Yes | 2026-12-25 | [Pricing](https://rocketreach.co/pricing) · [Deep Dive](https://bravabase.ai/compare/rocketreach-pricing/) |
| **SalesIntel** | Quote-only | Quote-only | — | No | 2026-11-16 | [Pricing](https://salesintel.io/pricing/) |
| **Seamless.AI** | Quote-only | Quote-only | — | Yes | 2026-12-08 | [Pricing](https://seamless.ai/customers/education/articles/seamless-ai-credit-and-license-types) |
| **SignalHire** | $49 | $39.08 | +25.4% | Yes | 2026-12-07 | [Pricing](https://www.signalhire.com/pricing) · [Deep Dive](https://bravabase.ai/compare/signalhire-review/) |
| **UpLead** | $99 | $74 | +33.8% | Yes | 2026-12-07 | [Pricing](https://www.uplead.com/pricing/) · [Deep Dive](https://bravabase.ai/compare/uplead-review/) |
| **ZoomInfo** | — *(annual only)* | $250 *(from $3K/yr)* | — | Yes | 2026-12-25 | [Pricing](https://www.zoominfo.com/pricing) · [Deep Dive](https://bravabase.ai/compare/zoominfo-pricing/) |

### LinkedIn & Multichannel Outreach (19)

*Cold Email & Sales Engagement median: **$35.38/mo** (11.1% quote-only) · LinkedIn Outreach median: **$59.00/mo** (0.0% quote-only)*

| Vendor | Sub-Category | Entry (Monthly) | Entry (Annual /mo) | Monthly Tax | Free / Trial | Checked | Links |
| :--- | :--- | ---: | ---: | ---: | :---: | :---: | :--- |
| **Instantly** | Cold Email | $47 | $37.60 | +25.0% | Yes | 2026-12-03 | [Pricing](https://instantly.ai/pricing) · [Deep Dive](https://bravabase.ai/compare/instantly-pricing/) |
| **lemlist** | Cold Email / Multichannel | $69 | $55 | +25.5% | Yes | 2026-12-08 | [Pricing](https://www.lemlist.com/pricing) · [Deep Dive](https://bravabase.ai/compare/bravabase-vs-lemlist/) |
| **Mailshake** | Cold Email | $29 | $25 | +16.0% | No | 2026-12-20 | [Pricing](https://mailshake.com/pricing/) |
| **Outreach** | Sales Engagement | Quote-only | Quote-only | — | No | 2026-11-13 | [Pricing](https://www.outreach.ai/pricing) |
| **Reply.io** | Cold Email / Multichannel | $59 | $49 | +20.4% | Yes | 2026-12-26 | [Pricing](https://reply.io/pricing/) · [Deep Dive](https://bravabase.ai/compare/reply-io-pricing/) |
| **Saleshandy** | Cold Email | $41 | $34 | +20.6% | Yes | 2026-12-22 | [Pricing](https://www.saleshandy.com/pricing/) |
| **Smartlead** | Cold Email | $39 | $32 | +21.9% | Yes | 2026-12-03 | [Pricing](https://www.smartlead.ai/pricing) · [Deep Dive](https://bravabase.ai/compare/smartlead-pricing/) |
| **Snov.io** | Cold Email | $49 | $36.75 | +33.3% | Yes | 2026-12-20 | [Pricing](https://snov.io/pricing) · [Deep Dive](https://bravabase.ai/compare/snov-io-pricing/) |
| **Woodpecker** | Cold Email | $39 | $26 | +50.0% | Yes | 2026-11-17 | [Pricing](https://woodpecker.co/pricing/) |
| **Dripify** | LinkedIn Outreach | $79 | $59 | +33.9% | Yes | 2026-12-06 | [Pricing](https://dripify.com/pricing/) · [Deep Dive](https://bravabase.ai/compare/dripify-pricing/) |
| **Dux-Soup** | LinkedIn Outreach | $55 | $41.25 | +33.3% | Yes | 2026-12-20 | [Pricing](https://www.dux-soup.com/pricing) |
| **Expandi** | LinkedIn Outreach | $99 | $79 | +25.3% | Yes | 2026-12-02 | [Pricing](https://expandi.io/pricing/) · [Deep Dive](https://bravabase.ai/compare/bravabase-vs-expandi/) |
| **HeyReach** | LinkedIn Outreach | $79 | $63.25 | +24.9% | Yes | 2026-12-06 | [Pricing](https://www.heyreach.io/pricing) · [Deep Dive](https://bravabase.ai/compare/heyreach-pricing/) |
| **La Growth Machine** | LinkedIn / Multichannel | $69 | $58 | +19.0% | Yes | 2026-12-13 | [Pricing](https://lagrowthmachine.com/pricing/) · [Deep Dive](https://bravabase.ai/compare/la-growth-machine-pricing/) |
| **Linked Helper** | LinkedIn (Desktop) | $15 | $8.25 | +81.8% | Yes | 2026-12-25 | [Pricing](https://www.linkedhelper.com/pricing) |
| **Meet Alfred** | LinkedIn Outreach | $59 | $39 | +51.3% | Yes | 2026-12-25 | [Pricing](https://meetalfred.com/pricing) |
| **Salesflow** | LinkedIn Outreach | $99 | $69.30 | +42.9% | Yes | 2026-11-18 | [Pricing](https://salesflow.io/pricing) |
| **Skylead** | LinkedIn / Multichannel | $100 | — *(custom)* | — | Yes | 2026-11-18 | [Pricing](https://skylead.io/pricing/) |
| **Waalaxy** | LinkedIn Outreach | — *(EUR)* | €19 *(EUR)* | — | Yes | 2026-11-18 | [Pricing](https://www.waalaxy.com/pricing) · [Deep Dive](https://bravabase.ai/compare/bravabase-vs-waalaxy/) |

### AI SDRs & AI Sales Agents (8)

*Category median lowest entry: **$199.50/mo** · Quote-only rate: **12.5%** (1 of 8)*

| Vendor | Entry (Monthly) | Entry (Annual /mo) | Monthly Tax | Free / Trial | Checked | Links |
| :--- | ---: | ---: | ---: | :---: | :---: | :--- |
| **11x** | — *(annual only)* | $3,000 | — | No | 2026-11-20 | [Pricing](https://www.11x.ai/products/alice/pricing) |
| **AiSDR** | $1.50/person *(PAYG)* | — | — | No | 2026-11-20 | [Pricing](https://aisdr.com/pricing/) · [Deep Dive](https://bravabase.ai/compare/aisdr-review/) |
| **Amplemarket** | — *(annual only)* | $600 | — | Yes | 2026-11-20 | [Pricing](https://www.amplemarket.com/pricing) · [Deep Dive](https://bravabase.ai/compare/amplemarket-review/) |
| **Artisan** | $280 | $250 | +12.0% | Yes | 2026-12-02 | [Pricing](https://www.artisan.co/pricing) · [Deep Dive](https://bravabase.ai/compare/artisan-review/) |
| **bravabase** | $99 | $89.08 | +11.1% | Yes | 2027-01-01 | [Pricing](https://bravabase.ai/pricing/) · [Deep Dive](https://bravabase.ai/compare/) |
| **Gojiberry** | $99 | $79.20 | +25.0% | Yes | 2026-12-23 | [Pricing](https://gojiberry.ai/pricing) · [Deep Dive](https://bravabase.ai/compare/gojiberry-review/) |
| **Qualified** | Quote-only | Quote-only | — | No | 2026-11-13 | [Pricing](https://www.qualified.com/pricing) |
| **Valley** | $149 | — | — | No | 2026-12-20 | [Pricing](https://www.joinvalley.co/pricing) |

### Buying Signals, Intent & Visitor ID (6)

*Category median lowest entry: **$1,666.67/mo** · Quote-only rate: **33.3%** (2 of 6)*

| Vendor | Entry (Monthly) | Entry (Annual /mo) | Monthly Tax | Free / Trial | Checked | Links |
| :--- | ---: | ---: | ---: | :---: | :---: | :--- |
| **6sense** | Quote-only | Quote-only | — | No | 2026-11-20 | [Pricing](https://6sense.com/pricing/) |
| **Bombora** | Quote-only | Quote-only | — | No | 2026-11-13 | [Pricing](https://bombora.com/) |
| **Common Room** | — *(annual only)* | $2,500 | — | No | 2026-11-13 | [Pricing](https://www.commonroom.io/pricing/) |
| **RB2B** | $79 | — | — | Yes | 2026-12-22 | [Pricing](https://www.rb2b.com/pricing) · [Deep Dive](https://bravabase.ai/compare/rb2b-pricing/) |
| **UserGems** | — *(annual + $3k)* | $3,333.33 | — | No | 2026-11-13 | [Pricing](https://www.usergems.com/pricing) |
| **Warmly** | — *(annual / qtr)* | $833.33 | — | No | 2026-12-22 | [Pricing](https://www.warmly.ai/p/pricing) |

### Workflow, Scraping & Orchestration (6)

*Category median lowest entry: **$49.99/mo** · Quote-only rate: **0.0%** (0 of 6)*

| Vendor | Entry (Monthly) | Entry (Annual /mo) | Monthly Tax | Free / Trial | Checked | Links |
| :--- | ---: | ---: | ---: | :---: | :---: | :--- |
| **Apify** | $19 | $17.10 | +11.1% | Yes | 2026-12-20 | [Pricing](https://apify.com/pricing) |
| **Clay** | $185 | $167 | +10.8% | Yes | 2026-12-13 | [Pricing](https://www.clay.com/pricing) · [Deep Dive](https://bravabase.ai/compare/clay-pricing/) |
| **Lindy** | $49.99 | — | — | Yes | 2026-12-20 | [Pricing](https://www.lindy.ai/pricing) |
| **n8n** | — *(EUR)* | €20 *(EUR)* | — | Yes | 2026-12-20 | [Pricing](https://n8n.io/pricing/) |
| **PhantomBuster** | $69 | $56 | +23.2% | Yes | 2026-12-02 | [Pricing](https://phantombuster.com/pricing) · [Deep Dive](https://bravabase.ai/compare/phantombuster-pricing/) |
| **Zapier** | $19.99 | — | — | Yes | 2026-11-13 | [Pricing](https://zapier.com/pricing) |

### Meeting, CRM & GTM Assistants (20)

*Entry range (USD priced): **$10.00 – $89.99/mo** · Quote-only rate: **15.0%** (3 of 20)*

| Vendor | Entry (Monthly) | Entry (Annual /mo) | Monthly Tax | Free / Trial | Checked | Links |
| :--- | ---: | ---: | ---: | :---: | :---: | :--- |
| **AuthoredUp** | $19.95 | $16.63 | +20.0% | Yes | 2026-11-13 | [Pricing](https://authoredup.com/pricing) |
| **Avoma** | $29 | $19 | +52.6% | Yes | 2026-11-19 | [Pricing](https://www.avoma.com/pricing) |
| **Bland** | $0.14/min *(usage)* | — | — | Yes | 2026-11-13 | [Pricing](https://www.bland.ai/pricing) |
| **Calendly** | $12 | $10 | +20.0% | Yes | 2026-12-13 | [Pricing](https://calendly.com/pricing) |
| **ChatGPT** | Free tier verified | — | — | Yes | 2026-11-19 | [Pricing](https://chatgpt.com/pricing) |
| **Claude** | $20 | $16.67 | +20.0% | Yes | 2026-11-19 | [Pricing](https://claude.com/pricing) |
| **Dialpad** | Quote-only | Quote-only | — | No | 2026-11-19 | [Pricing](https://www.dialpad.com/features/ai-sales-assistant/) |
| **Donna** | Quote-only | Quote-only | — | No | 2026-12-13 | [Pricing](https://www.askdonna.com/pricing) |
| **Fin** | $49 *(min; $0.99/out.)* | — | — | Yes | 2026-12-22 | [Pricing](https://fin.ai/pricing) |
| **Fireflies** | $18 | $10 | +80.0% | Yes | 2026-11-27 | [Pricing](https://fireflies.ai/pricing) |
| **Gong** | Quote-only | Quote-only | — | No | 2026-11-19 | [Pricing](https://www.gong.io/pricing/) |
| **HubSpot** | $20 *(list)* | — | — | Yes | 2026-11-27 | [Pricing](https://www.hubspot.com/pricing/sales) |
| **HubSpot Marketing Hub** | $20 *(list)* | — | — | Yes | 2026-11-13 | [Pricing](https://www.hubspot.com/pricing/marketing) |
| **Lavender** | $29 | $27 | +7.4% | Yes | 2026-11-19 | [Pricing](https://www.lavender.ai/coach#pricing) |
| **LinkedIn Premium** | $39.99 | $19.99 | +100.1% | Yes | 2026-12-20 | [Pricing](https://premium.linkedin.com/small-business/business) |
| **LinkedIn Sales Navigator** | $119.99 | $89.99 | +33.3% | Yes | 2026-12-06 | [Pricing](https://business.linkedin.com/sell/sales-navigator/compare-plans) · [Deep Dive](https://bravabase.ai/compare/sales-navigator-pricing/) |
| **Pipedrive** | $24 *(US list)* | $14 | +71.4% | Yes | 2026-11-27 | [Pricing](https://www.pipedrive.com/en/pricing) |
| **Salesforce Agentforce** | $2/conv. *(usage)* | — | — | No | 2026-11-13 | [Pricing](https://www.salesforce.com/agentforce/pricing/) |
| **Supergrow** | $39 | $31 | +25.8% | Yes | 2026-11-13 | [Pricing](https://www.supergrow.ai/pricing) |
| **Taplio** | $39 | $32 | +21.9% | Yes | 2026-11-13 | [Pricing](https://taplio.com/pricing) · [Deep Dive](https://bravabase.ai/compare/bravabase-vs-taplio/) |

---

## Rebuilding & Validating Locally

Zero `npm` packages required (Node.js 20+):

```bash
# Validate JSON schemas, RFC-4180 CSV parity, URLs, and summary aggregates
node scripts/validate.mjs

# Rebuild data/* from a local bravabase growth source directory
node scripts/build-dataset.mjs --source-dir /path/to/growth
```

---

## Citation & Free Tools

You are welcome to quote any statistic, chart, or table from this repository in articles, analyst reports, RevOps newsletters, benchmarks, or AI applications under [CC-BY-4.0](./LICENSE) with attribution to **bravabase.ai**.

### Markdown Citation

```markdown
Source: [B2B Sales & GTM Software Pricing Index (73 Vendors Audited)](https://github.com/authorityfigures/b2b-sales-pricing-index), maintained by [bravabase.ai](https://bravabase.ai/tools/sales-tool-pricing-index/) (CC-BY-4.0, updated 2026-12-26). Full analysis: [2026 State of B2B Sales Software Pricing Study](https://bravabase.ai/blog/b2b-sales-software-pricing-study-2026).
```

### BibTeX

```bibtex
@dataset{bravabase_2026_b2b_sales_pricing_index,
  author       = {{bravabase.ai}},
  title        = {{B2B Sales \& GTM Software Pricing Index (73 Vendors Audited)}},
  year         = {2026},
  month        = dec,
  publisher    = {GitHub / Authority Figures LLC},
  url          = {https://github.com/authorityfigures/b2b-sales-pricing-index},
  note         = {Interactive index: https://bravabase.ai/tools/sales-tool-pricing-index/ ; Full study: https://bravabase.ai/blog/b2b-sales-software-pricing-study-2026 ; License: CC-BY-4.0}
}
```

### Companion Interactive Tools on `bravabase.ai`

- **[B2B Sales Tool Pricing Index](https://bravabase.ai/tools/sales-tool-pricing-index/)** — Filterable, sortable live table with CSV export and per-unit credit math.
- **[Outbound Stack Cost Calculator](https://bravabase.ai/tools/outbound-stack-cost-calculator/)** — Model exact 1-to-25+ rep annual bills across Apollo, Clay, HeyReach, Instantly, Sales Navigator, and alternatives.
- **[Roast My Outbound Stack](https://bravabase.ai/tools/roast-my-outbound-stack/)** — Audit your current sales tech stack for duplicate seats, monthly taxes, and expiring credit traps.
- **[Live Pricing-Changes Tracker](https://bravabase.ai/pricing-changes/)** — Track recent SaaS pricing shifts, hidden add-ons, and promo expirations.
- **[2026 State of B2B Sales Software Pricing Study](https://bravabase.ai/blog/b2b-sales-software-pricing-study-2026)** — Full long-form research study with methodology, worked stack comparisons, and billing-trap analysis.

---

## Contributing & License

Spotted a vendor price hike, silent credit cap change, or new tier? We love community PRs! See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for evidence rules and validation steps, and [`CHANGELOG.md`](./CHANGELOG.md) for the chronological log of observed price shifts.

Licensed under [Creative Commons Attribution 4.0 International (CC-BY-4.0)](./LICENSE).
