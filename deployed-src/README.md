# TenantFlow

A small-business invoicing SaaS starter. The source includes authenticated accounts, persistent workspaces, server-checked membership roles, tenant-scoped invoices and customers, plan limits, team invitations, and a scheduled due-date worker.

## Workflows

- Sign in with the hosted AppDeploy sign-in screen. On first use, create a workspace and select its default currency.
- Switch between workspaces in the top bar. Organizations, invoices, customers, people, and billing state are scoped to the active workspace and checked again by the backend.
- Add customers and create invoices. Invoice writes enforce per-plan limits and create a durable reminder job in the same tenant's workflow.
- Mark invoices paid or overdue and review revenue and outstanding balances on the overview.
- Invite a teammate as Admin or Member with an email-bound join link. Owners can remove team access; Members cannot manage workspace or billing settings.
- Select Free, Studio, or Atelier. The server checks owner permissions, seats, and invoice usage before updating the subscription state.
- A daily scheduled worker checks the queued invoice jobs and marks unpaid invoices overdue after their due date.

## Billing scope

Subscription state and plan entitlements are implemented. Plan changes run in demo billing mode and do not collect money. To take live subscription payments, add a payment-provider integration and signed, idempotent webhook handler before enabling paid plans for real businesses.

## Data and tenant boundary

AppDeploy's persistent database is used server-side. Each organization's data uses organization-specific tables. Every tenant API request requires a signed-in user and checks the user's membership before reading or writing records. Workspace role checks happen on the server; UI visibility is only a convenience. User-to-workspace indexes are partitioned by authenticated user ID. Invitation links are scoped to one workspace, role, and invited email address.

The backend is in `backend/index.ts`; the once-a-day job is configured in `cron.json`. AppDeploy injects its SDK at deploy time. This source is a starter and is not currently connected to a live AppDeploy deployment.

## Local prototype

The dependency-free dashboard in `../index.html` is a browser-only interactive demo. It stores sample records in the current browser. The AppDeploy source above requires a configured AppDeploy environment to run as a server-backed application.
