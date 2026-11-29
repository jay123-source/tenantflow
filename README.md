# TenantFlow

TenantFlow is a small-business invoicing workspace concept, presented as an interactive browser demo and a reviewable full-stack SaaS starter.

**Live preview:** [Open TenantFlow](https://jay123-source.github.io/jayy.github.io/tenantflow/)

## Browser demo

Open `index.html` directly or serve this folder with any static web server. The demo has no build step or third-party JavaScript runtime. Demo records are stored in the current browser with local storage.

The demo includes workspace switching, invoices, customers, team roles, plan states, activity notifications, CSV exports, and responsive layouts. It uses sample data and does not provide authentication, shared tenant data, payment collection, email delivery, or background workers.

## Full-stack starter

The `deployed-src/` directory contains an AppDeploy implementation with authenticated accounts, tenant-scoped workspaces, server-checked membership roles, invoice and customer records, subscription limits, invitations, and a scheduled due-date worker. AppDeploy injects its client and database SDK at deploy time, so this source is not a standalone local server.

`deployed-src.zip` is a convenient archive of that source. `db/schema.sql` shows a PostgreSQL foundation for tenant isolation, monetary amounts in minor units, subscriptions, and a durable jobs outbox.

Subscription state and plan entitlements are implemented in the starter; it does not collect real subscription payments. The AppDeploy backend is not currently deployed. A production rollout needs a configured AppDeploy deployment or equivalent API, payment-provider integration with verified idempotent webhooks, and a durable job worker.

## Repository layout

- `index.html`, `styles.css`, `app.js` — interactive browser demo.
- `deployed-src/` — AppDeploy full-stack source.
- `deployed-src.zip` — downloadable copy of the full-stack source.
- `db/schema.sql` — PostgreSQL schema foundation.
