# Contributing to the B2B Sales Software Pricing Index

Thank you for helping keep the B2B sales & GTM software pricing landscape transparent and accurate!

This dataset is maintained by [bravabase.ai](https://bravabase.ai/) and licensed under [CC-BY-4.0](./LICENSE). Community PRs from RevOps leaders, founders, buyers, and vendors themselves are warmly welcome.

---

## Core Evidence Rules (Zero Estimates)

Every number in this repository must follow four strict rules:

1. **Primary sources only.** Prices, billing rules, and credit limits must come directly from the vendor's live pricing page, official help documentation, embedded pricing calculator, or published terms of service — never from third-party review sites or unverified blog posts.
2. **Standard list prices only.** Do not replace standard list rates in `data/vendors.json` with temporary promotions (Black Friday, Cyber Monday, limited-time new-customer coupons). Log temporary promos in `data/price-changes.json` and `CHANGELOG.md` instead.
3. **US-dollar baseline (note regional variance).** Extract US list rates in USD where published. If a vendor publishes EUR-only or geo-localized pricing (e.g., Waalaxy, n8n, RocketReach, Pipedrive), document it transparently in `summary_fact` and set USD numeric columns to `null` if no official USD rate exists.
4. **No fabricated prices.** If a vendor hides all paid pricing behind a sales form, set `quote_only: true` and all numeric price fields to `null`.

---

## How to Submit a Price Change or New Vendor

### Option A: Open a Pull Request (Fastest)

1. Fork this repository and create a branch (`git checkout -b update/<vendor-name>`).
2. Update `data/vendors.json` (and matching row in `data/vendors.csv`), plus add an entry to `data/price-changes.json` and `CHANGELOG.md` if an existing vendor changed prices or packaging.
3. If the change alters headline metrics (vendor count, quote-only count, or monthly-tax medians), update `data/summary.json`.
4. Run the automated validator locally (requires Node.js 20+, zero `npm install` needed):

   ```bash
   node scripts/validate.mjs
   ```

5. Open a PR with:
   - The **exact official pricing URL** you verified.
   - The **date checked** (`YYYY-MM-DD`) and your **geo/IP region** (e.g. US) if geo-pricing applies.
   - A screenshot or quote of the changed tier, credit weight, or term.

### Option B: Open a GitHub Issue

Don't want to edit JSON/CSV directly? Open a GitHub Issue with:
- Vendor name & official pricing page URL
- What changed (old value → new value)
- Date observed

We verify every submission against the live vendor page before merging.

---

## Automated Validation (CI)

Every pull request automatically runs [`.github/workflows/validate.yml`](./.github/workflows/validate.yml) executing `node scripts/validate.mjs`, which enforces:

- Valid JSON syntax and schema for `data/vendors.json`, `data/price-changes.json`, and `data/summary.json`
- 100% row-for-row and column-for-column RFC-4180 parity between `data/vendors.json` and `data/vendors.csv`
- Valid `https://` URLs and ISO `YYYY-MM-DD` dates
- Exact mathematical consistency for `monthly_tax_pct` and `summary.json` headline aggregates
- Zero `NaN` or `undefined` literals anywhere in `data/`
