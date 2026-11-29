-- TenantFlow's PostgreSQL foundation.
-- Set app.user_id and app.organization_id per request inside a transaction.
-- Use a non-owner application role; FORCE ROW LEVEL SECURITY is bypassed by superusers.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'NGN',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX memberships_by_user ON memberships(user_id, organization_id);

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id)
);
CREATE INDEX customers_by_org ON customers(organization_id, created_at DESC);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  number text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL DEFAULT 'NGN',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'overdue', 'void')),
  due_at date,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, number),
  FOREIGN KEY (organization_id, customer_id) REFERENCES customers(organization_id, id)
);
CREATE INDEX invoices_by_org_created ON invoices(organization_id, created_at DESC);
CREATE INDEX invoices_due_for_reminders ON invoices(organization_id, due_at) WHERE status = 'sent';

CREATE TABLE subscriptions (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_customer_id text,
  provider_subscription_id text UNIQUE,
  plan text NOT NULL DEFAULT 'free',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'incomplete')),
  period_ends_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Durable outbox: insert a job in the same transaction that changes its invoice.
-- A worker claims rows with FOR UPDATE SKIP LOCKED and retries by available_at.
CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  dedupe_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, dedupe_key)
);
CREATE INDEX jobs_ready ON jobs(available_at, created_at) WHERE status IN ('queued', 'failed');

-- Provider webhook retries are expected; provider event IDs are idempotency keys.
CREATE TABLE billing_events (
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  PRIMARY KEY (provider, provider_event_id)
);

CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;
CREATE FUNCTION app_organization_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.organization_id', true), '')::uuid
$$;
CREATE FUNCTION app_is_member(target_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id = target_org AND m.user_id = app_user_id())
$$;
CREATE FUNCTION app_has_role(target_org uuid, allowed text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id = target_org AND m.user_id = app_user_id() AND m.role = ANY(allowed))
$$;

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_member_read ON organizations FOR SELECT USING (app_is_member(id));
CREATE POLICY organization_admin_update ON organizations FOR UPDATE USING (app_has_role(id, ARRAY['owner','admin'])) WITH CHECK (app_has_role(id, ARRAY['owner','admin']));

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_read ON memberships FOR SELECT USING (user_id = app_user_id() OR app_is_member(organization_id));
CREATE POLICY membership_admin_manage ON memberships FOR ALL USING (app_has_role(organization_id, ARRAY['owner','admin'])) WITH CHECK (app_has_role(organization_id, ARRAY['owner','admin']));

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
CREATE POLICY customer_tenant_access ON customers FOR ALL USING (organization_id = app_organization_id() AND app_is_member(organization_id)) WITH CHECK (organization_id = app_organization_id() AND app_is_member(organization_id));

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY invoice_tenant_access ON invoices FOR ALL USING (organization_id = app_organization_id() AND app_is_member(organization_id)) WITH CHECK (organization_id = app_organization_id() AND app_is_member(organization_id));

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY subscription_member_read ON subscriptions FOR SELECT USING (organization_id = app_organization_id() AND app_is_member(organization_id));
CREATE POLICY subscription_owner_manage ON subscriptions FOR ALL USING (organization_id = app_organization_id() AND app_has_role(organization_id, ARRAY['owner'])) WITH CHECK (organization_id = app_organization_id() AND app_has_role(organization_id, ARRAY['owner']));

ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY job_tenant_access ON jobs FOR ALL USING (organization_id = app_organization_id() AND app_is_member(organization_id)) WITH CHECK (organization_id = app_organization_id() AND app_is_member(organization_id));

-- billing_events are written only by the trusted webhook service; grant that service
-- role explicit access and do not expose this table through user-facing API routes.
