import { db, error, increment, isAppDatabaseError, json, requireAuth, router } from '@appdeploy/sdk';
import { randomUUID } from 'node:crypto';

type User = { userId: string; email?: string; name?: string };
type Org = { id: string; name: string; currency: string; createdAt: number };
type Membership = { id: string; userId: string; email: string; name: string; role: 'owner' | 'admin' | 'member'; joinedAt: number };
type Invoice = { id: string; number: string; customerId: string; customerName: string; amount: number; currency: string; status: 'sent' | 'paid' | 'overdue'; issuedAt: number; dueAt: number; createdBy: string; reminderJobId?: string; reminderSentAt?: number };
type Customer = { id: string; name: string; email: string; createdAt: number };
type Plan = 'free' | 'studio' | 'atelier';

const plans: Record<Plan, { label: string; monthly: number; invoiceLimit: number; seatLimit: number }> = {
  free: { label: 'Free', monthly: 0, invoiceLimit: 25, seatLimit: 3 },
  studio: { label: 'Studio', monthly: 4900, invoiceLimit: 50, seatLimit: 8 },
  atelier: { label: 'Atelier', monthly: 12900, invoiceLimit: 100, seatLimit: 25 },
};

const key = (value: string) => value.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 48);
const userOrgs = (userId: string) => `users_${key(userId)}_orgs`;
const members = (orgId: string) => `org_${key(orgId)}_members`;
const invoices = (orgId: string) => `org_${key(orgId)}_invoices`;
const customers = (orgId: string) => `org_${key(orgId)}_customers`;
const subscription = (orgId: string) => `org_${key(orgId)}_billing`;
const invitations = (orgId: string) => `org_${key(orgId)}_invites`;
const currencies = ['NGN', 'USD', 'GBP', 'EUR'];

async function add(table: string, record: Record<string, unknown>) {
  const [id] = await db.tx.add(table, [record]);
  if (!id) throw new Error('This record already exists. Refresh and try again.');
  return id;
}

async function update(table: string, record: Record<string, unknown>) {
  const [ok] = await db.tx.update(table, [{ id: String(record.id), record }]);
  if (!ok) throw new Error('The record could not be updated. Refresh and try again.');
}

async function userMembership(user: User, orgId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(orgId)) return null;
  const [membership] = await db.get<Membership>(members(orgId), [user.userId]);
  return membership;
}

async function authorizedOrg(user: User, orgId: string, roles: string[] = []) {
  const membership = await userMembership(user, orgId);
  if (!membership) return { failure: error('You do not have access to this workspace.', 403) };
  if (roles.length && !roles.includes(membership.role)) return { failure: error('Your workspace role does not allow this action.', 403) };
  const [org] = await db.get<Org>('organizations', [orgId]);
  if (!org) return { failure: error('Workspace not found.', 404) };
  return { membership, org };
}

async function listRecords<T>(table: string, limit = 100): Promise<T[]> {
  const page = await db.list<T>(table, { limit });
  return page.items;
}

async function warmTenantTables(orgId: string) {
  for (const table of [customers(orgId), invoices(orgId), invitations(orgId), 'reminder_jobs', 'pending_invites']) {
    const [marker] = await db.tx.add(table, [{ id: '_tenantflow_catalog', internal: true }]);
    if (marker) await db.delete(table, [marker]);
  }
}

function input(body: unknown) {
  return (body || {}) as Record<string, unknown>;
}

function messageOf(err: unknown) {
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

async function safe(work: () => Promise<ReturnType<typeof json>>) {
  try { return await work(); }
  catch (err: unknown) { return error(messageOf(err), 400); }
}

export const handler = router({
  'GET /api/session': [requireAuth(), async ({ user }) => safe(async () => {
    const actor = user!;
    const refs = await listRecords<{ id: string; role: string }>(userOrgs(actor.userId), 50);
    const ids = refs.map(ref => ref.id).filter(id => /^[0-9a-f-]{36}$/i.test(id));
    const orgs = ids.length ? await db.get<Org>('organizations', ids) : [];
    return json({ user: { id: actor.userId, email: actor.email || '', name: actor.name || actor.email?.split('@')[0] || 'Teammate' }, organizations: orgs.filter((org): org is Org => Boolean(org)).map(org => ({ ...org, role: refs.find(ref => ref.id === org.id)?.role || 'member' })) });
  })],

  'POST /api/orgs': [requireAuth(), async ({ user, body }) => safe(async () => {
    const actor = user!;
    const name = String(input(body).name || '').trim().slice(0, 80);
    if (name.length < 2) return error('Workspace name must be at least 2 characters.', 400);
    const orgId = randomUUID();
    const currency = String(input(body).currency || 'NGN');
    if (!currencies.includes(currency)) return error('Choose a supported currency.', 400);
    const org: Org = { id: orgId, name, currency, createdAt: Date.now() };
    await add('organizations', org as unknown as Record<string, unknown>);
    await warmTenantTables(orgId);
    const owner: Membership = { id: actor.userId, userId: actor.userId, email: actor.email || '', name: actor.name || actor.email?.split('@')[0] || 'Owner', role: 'owner', joinedAt: Date.now() };
    await add(members(orgId), owner as unknown as Record<string, unknown>);
    await add(userOrgs(actor.userId), { id: orgId, role: 'owner', joinedAt: Date.now() });
    await add(subscription(orgId), { id: 'current', plan: 'free', status: 'active', monthly: 0, invoiceCount: 0, seatCount: 1, renewalAt: Date.now() + 30 * 86400000, updatedAt: Date.now() });
    return json({ organization: { ...org, role: 'owner' } }, 201);
  })],

  'GET /api/orgs/:orgId': [requireAuth(), async ({ user, params }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId);
    if (access.failure) return access.failure;
    const [membersList, [billing], customerList, invoiceList] = await Promise.all([
      listRecords<Membership>(members(params.orgId), 100),
      db.get<{ id: string; plan: Plan; status: string; renewalAt: number }>(subscription(params.orgId), ['current']),
      listRecords<Customer>(customers(params.orgId), 100),
      listRecords<Invoice>(invoices(params.orgId), 100),
    ]);
    const paid = invoiceList.filter(item => item.status === 'paid');
    const outstanding = invoiceList.filter(item => item.status !== 'paid');
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    return json({
      organization: access.org, membership: access.membership,
      members: membersList.map(({ userId, name, email, role, joinedAt }) => ({ userId, name, email, role, joinedAt })),
      customers: customerList.sort((a, b) => b.createdAt - a.createdAt),
      invoices: invoiceList.sort((a, b) => b.issuedAt - a.issuedAt),
      billing: billing || { plan: 'free', status: 'active', renewalAt: Date.now() + 30 * 86400000 },
      metrics: {
        revenue: paid.reduce((sum, item) => sum + item.amount, 0),
        outstanding: outstanding.reduce((sum, item) => sum + item.amount, 0),
        paidCount: paid.length, outstandingCount: outstanding.length,
        invoiceCount: invoiceList.length, customerCount: customerList.length,
        monthRevenue: paid.filter(item => item.issuedAt >= monthStart.getTime()).reduce((sum, item) => sum + item.amount, 0),
      }, plans,
    });
  })],

  'PUT /api/orgs/:orgId': [requireAuth(), async ({ user, params, body }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner', 'admin']);
    if (access.failure) return access.failure;
    const name = String(input(body).name || '').trim().slice(0, 80);
    if (name.length < 2) return error('Workspace name must be at least 2 characters.', 400);
    const currency = String(input(body).currency || access.org.currency);
    if (!currencies.includes(currency)) return error('Choose a supported currency.', 400);
    const org = { ...access.org, name, currency };
    await update('organizations', org as unknown as Record<string, unknown>);
    return json({ organization: org });
  })],

  'POST /api/orgs/:orgId/customers': [requireAuth(), async ({ user, params, body }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner', 'admin', 'member']);
    if (access.failure) return access.failure;
    const fields = input(body), name = String(fields.name || '').trim().slice(0, 100), email = String(fields.email || '').trim().toLowerCase().slice(0, 160);
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error('Enter a customer name and valid email address.', 400);
    const customer: Customer = { id: randomUUID(), name, email, createdAt: Date.now() };
    await add(customers(params.orgId), customer as unknown as Record<string, unknown>);
    return json({ customer }, 201);
  })],

  'POST /api/orgs/:orgId/invoices': [requireAuth(), async ({ user, params, body }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner', 'admin', 'member']);
    if (access.failure) return access.failure;
    const fields = input(body), rawAmount = Number(fields.amount), amount = Math.round(rawAmount * 100) / 100, customerId = String(fields.customerId || '');
    const [customer, [bill]] = await Promise.all([
      db.get<Customer>(customers(params.orgId), [customerId]),
      db.get<{ plan: Plan; status: string; invoiceCount?: number }>(subscription(params.orgId), ['current']),
    ]);
    const plan = plans[bill?.plan || 'free'];
    if (!bill || bill.status !== 'active') return error('This workspace subscription is not active.', 409);
    if ((bill.invoiceCount || 0) >= plan.invoiceLimit) return error(`Your ${plan.label} plan includes ${plan.invoiceLimit} invoices. Choose a larger plan to add another.`, 409);
    if (!customer) return error('Choose a customer in this workspace.', 400);
    if (!Number.isFinite(rawAmount) || Math.abs(rawAmount * 100 - Math.round(rawAmount * 100)) > 1e-6 || amount < 100) return error(`Enter an amount of at least 100 ${access.org.currency} with no more than two decimal places.`, 400);
    const now = Date.now(), dueAt = Number(fields.dueAt) || now + 7 * 86400000;
    const id = randomUUID(), number = `TF-${new Date().getFullYear()}-${id.slice(0, 6).toUpperCase()}`;
    const invoice: Invoice = { id, number, customerId, customerName: customer.name, amount, currency: access.org.currency, status: 'sent', issuedAt: now, dueAt, createdBy: user!.userId };
    const jobId = randomUUID();
    invoice.reminderJobId = jobId;
    try {
      await db.transact([
        db.tx.update(subscription(params.orgId), [{ id: 'current', record: { invoiceCount: increment(1), updatedAt: now }, if: { invoiceCount: bill.invoiceCount } }], { patch: true }),
        db.tx.add(invoices(params.orgId), [invoice as unknown as Record<string, unknown>]),
        db.tx.add('reminder_jobs', [{ id: jobId, orgId: params.orgId, invoiceId: id, type: 'invoice-reminder', dueAt, status: 'queued', createdAt: now }]),
      ]);
    } catch (err: unknown) {
      if (isAppDatabaseError(err) && (err.code === 'AppDatabaseConditionFailed' || err.code === 'AppDatabaseConflict')) return error('This workspace changed while you were saving. Refresh the page and try again.', 409);
      throw err;
    }
    return json({ invoice, queued: true }, 201);
  })],

  'PUT /api/orgs/:orgId/invoices/:invoiceId': [requireAuth(), async ({ user, params, body }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner', 'admin', 'member']);
    if (access.failure) return access.failure;
    const [invoice] = await db.get<Invoice>(invoices(params.orgId), [params.invoiceId]);
    if (!invoice) return error('Invoice not found in this workspace.', 404);
    const status = String(input(body).status || '');
    if (!['sent', 'paid', 'overdue'].includes(status)) return error('Choose a valid invoice status.', 400);
    const updatedInvoice = { ...invoice, status, paidAt: status === 'paid' ? Date.now() : undefined };
    await update(invoices(params.orgId), updatedInvoice as unknown as Record<string, unknown>);
    return json({ invoice: updatedInvoice });
  })],

  'PUT /api/orgs/:orgId/billing': [requireAuth(), async ({ user, params, body }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner']);
    if (access.failure) return access.failure;
    const plan = String(input(body).plan || '') as Plan;
    if (!Object.prototype.hasOwnProperty.call(plans, plan)) return error('Choose an available plan.', 400);
    const [activeInvoices, activeMembers, pending, current] = await Promise.all([
      listRecords<Invoice>(invoices(params.orgId), 100),
      listRecords<Membership>(members(params.orgId), 100),
      listRecords<{ id: string; status?: string }>(invitations(params.orgId), 100),
      db.get<{ id: string; plan: Plan; status: string; renewalAt: number }>(subscription(params.orgId), ['current']).then(([record]) => record),
    ]);
    if (activeInvoices.length > plans[plan].invoiceLimit) return error(`This workspace already has ${activeInvoices.length} invoices. Archive some before moving to ${plans[plan].label}.`, 409);
    const reservedSeats = activeMembers.length + pending.filter((invite) => invite.status !== 'accepted').length;
    if (reservedSeats > plans[plan].seatLimit) return error(`This workspace already has ${reservedSeats} members or pending invitations. Remove one before moving to ${plans[plan].label}.`, 409);
    const billing = { ...current, id: 'current', plan, status: 'active', monthly: plans[plan].monthly, invoiceCount: activeInvoices.length, seatCount: reservedSeats, renewalAt: current?.renewalAt || Date.now() + 30 * 86400000, updatedAt: Date.now(), billingMode: 'demo' };
    await update(subscription(params.orgId), billing);
    return json({ billing, plan: plans[plan], message: 'Plan updated in demo mode. No payment was collected.' });
  })],

  'GET /api/orgs/:orgId/team': [requireAuth(), async ({ user, params }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId);
    if (access.failure) return access.failure;
    const team = await listRecords<Membership>(members(params.orgId), 100);
    const invites = await listRecords<{ id: string; email: string; role: string; createdAt: number }>(invitations(params.orgId), 100);
    return json({ members: team, invitations: invites });
  })],

  'POST /api/orgs/:orgId/team/invites': [requireAuth(), async ({ user, params, body }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner', 'admin']);
    if (access.failure) return access.failure;
    const fields = input(body), email = String(fields.email || '').trim().toLowerCase().slice(0, 160), role = String(fields.role || 'member');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error('Enter a valid email address.', 400);
    if (!['admin', 'member'].includes(role)) return error('Choose Admin or Member access.', 400);
    const [billing, team, pending] = await Promise.all([
      db.get<{ plan: Plan }>(subscription(params.orgId), ['current']),
      listRecords<Membership>(members(params.orgId), 100),
      listRecords<{ id: string; status?: string }>(invitations(params.orgId), 100),
    ]);
    const plan = plans[billing[0]?.plan || 'free'];
    if (team.length + pending.filter((invite) => invite.status !== 'accepted').length >= plan.seatLimit) return error(`Your ${plan.label} plan includes ${plan.seatLimit} seats. Update your plan to invite another person.`, 409);
    const existing = team.find(person => person.email.toLowerCase() === email);
    if (existing) return error('That person already belongs to this workspace.', 409);
    const id = randomUUID(), createdAt = Date.now(), invite = { id, email, role, createdAt, expiresAt: createdAt + 14 * 86400000, invitedBy: user!.userId, orgId: params.orgId };
    await add(invitations(params.orgId), invite);
    await add('pending_invites', { ...invite, status: 'pending' });
    return json({ invitation: { ...invite, joinUrl: `/#/join/${id}` } }, 201);
  })],

  'POST /api/invites/:inviteId/accept': [requireAuth(), async ({ user, params }) => safe(async () => {
    const actor = user!, inviteId = params.inviteId;
    if (!/^[0-9a-f-]{36}$/i.test(inviteId)) return error('This invitation link is invalid.', 400);
    // Invite records are indexed in a small pending-invitations table so links can be accepted after sign-in.
    const [invite] = await db.get<{ id: string; orgId: string; email: string; role: 'admin' | 'member'; status?: string; expiresAt: number }>('pending_invites', [inviteId]);
    if (!invite || invite.status === 'accepted' || invite.expiresAt < Date.now()) return error('This invitation has expired or was already used.', 404);
    if ((actor.email || '').toLowerCase() !== invite.email) return error(`Sign in with ${invite.email} to accept this invitation.`, 403);
    const [existing] = await db.get<Membership>(members(invite.orgId), [actor.userId]);
    if (existing) return error('You already belong to this workspace.', 409);
    const membership: Membership = { id: actor.userId, userId: actor.userId, email: actor.email || '', name: actor.name || actor.email?.split('@')[0] || 'Teammate', role: invite.role, joinedAt: Date.now() };
    await add(members(invite.orgId), membership as unknown as Record<string, unknown>);
    await add(userOrgs(actor.userId), { id: invite.orgId, role: invite.role, joinedAt: Date.now() });
    const [org] = await db.get<Org>('organizations', [invite.orgId]);
    await update('pending_invites', { ...invite, status: 'accepted', acceptedBy: actor.userId, acceptedAt: Date.now() });
    const [orgInvite] = await db.get<Record<string, unknown>>(invitations(invite.orgId), [inviteId]);
    if (orgInvite) await update(invitations(invite.orgId), { ...orgInvite, status: 'accepted', acceptedAt: Date.now() });
    return json({ organization: org, role: invite.role });
  })],

  'DELETE /api/orgs/:orgId/team/:userId': [requireAuth(), async ({ user, params }) => safe(async () => {
    const access = await authorizedOrg(user!, params.orgId, ['owner']);
    if (access.failure) return access.failure;
    if (params.userId === user!.userId) return error('Owners cannot remove themselves. Transfer ownership first.', 409);
    const [member] = await db.get<Membership>(members(params.orgId), [params.userId]);
    if (!member) return error('Member not found.', 404);
    if (member.role === 'owner') return error('The workspace owner cannot be removed.', 409);
    await db.delete(members(params.orgId), [params.userId]);
    await db.delete(userOrgs(params.userId), [params.orgId]);
    return json({ removed: true });
  })],
});

// AppDeploy invokes this top-level export from cron.json. The keyset is checkpointed so each run
// resumes the bounded queue page instead of rescanning from the beginning.
export async function reminderSweepHandler(event: { type: 'cron'; name: string; invocationId: string; payload: Record<string, never>; scheduledTime: string; invokedTime: string }) {
  const [checkpoint] = await db.get<{ id: string; nextToken?: string }>('system_checkpoints', ['reminder-sweep']);
  const page = await db.list<{ id: string; orgId: string; invoiceId: string; dueAt: number; status: string }>('reminder_jobs', { limit: 40, nextToken: checkpoint?.nextToken, appdeploy_system_id: true });
  const now = Date.now();
  for (const job of page.items) {
    if (job.status !== 'queued' || job.dueAt > now) continue;
    const [invoice] = await db.get<Invoice>(invoices(job.orgId), [job.invoiceId]);
    if (invoice && invoice.status !== 'paid') {
      await update(invoices(job.orgId), { ...invoice, status: 'overdue', reminderSentAt: now });
    }
    await update('reminder_jobs', { id: job.__appdeploy_ddb_id, orgId: job.orgId, invoiceId: job.invoiceId, type: 'invoice-reminder', dueAt: job.dueAt, status: 'done', processedAt: now });
  }
  const nextToken = page.nextToken;
  if (checkpoint) await update('system_checkpoints', { id: 'reminder-sweep', nextToken });
  else await add('system_checkpoints', { id: 'reminder-sweep', nextToken });
  return { statusCode: 200, body: JSON.stringify({ checked: page.items.length, resumed: Boolean(checkpoint?.nextToken), hasMore: Boolean(nextToken), invocationId: event.invocationId }) };
}
