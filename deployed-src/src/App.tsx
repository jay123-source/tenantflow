import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, auth } from '@appdeploy/client';
import './app.css';
import {
    ArrowDownLeft, ArrowRight, ArrowUpRight, Bell, Building2, Check,
    CheckCircle2, ChevronDown, CircleDollarSign, Clipboard, CreditCard, FilePlus2, FileText,
    LayoutDashboard, LoaderCircle, LogOut, Mail,
    Plus, Search, Settings2, ShieldCheck, Sparkles, Tag, Trash2, Users, X,
} from 'lucide-react';

type Role = 'owner' | 'admin' | 'member';
type Organization = { id: string; name: string; currency: string; createdAt: number; role: Role };
type Customer = { id: string; name: string; email: string; createdAt: number };
type Invoice = { id: string; number: string; customerId: string; customerName: string; amount: number; currency: string; status: 'sent' | 'paid' | 'overdue'; issuedAt: number; dueAt: number; createdBy: string };
type Member = { userId: string; name: string; email: string; role: Role; joinedAt: number };
type Plan = { label: string; monthly: number; invoiceLimit: number; seatLimit: number };
type WorkspaceData = {
    organization: Organization;
    membership: Member;
    members: Member[];
    customers: Customer[];
    invoices: Invoice[];
    billing: { plan: 'free' | 'studio' | 'atelier'; status: string; renewalAt: number };
    metrics: { revenue: number; outstanding: number; paidCount: number; outstandingCount: number; invoiceCount: number; customerCount: number; monthRevenue: number };
    plans: Record<'free' | 'studio' | 'atelier', Plan>;
};
type View = 'overview' | 'invoices' | 'customers' | 'team' | 'plan';

const money = (amount: number, currency = 'NGN') => new Intl.NumberFormat('en-NG', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
const date = (value: number) => new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(value);
const message = (error: unknown) => {
    if (typeof error === 'object' && error !== null && 'response' in error) {
        const response = (error as { response?: { data?: { message?: string; error?: string } } }).response;
        return response?.data?.message || response?.data?.error || 'That did not work. Please try again.';
    }
    return error instanceof Error ? error.message : 'That did not work. Please try again.';
};
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const avatarPalette = ['melon', 'lavender', 'butter', 'sky', 'rose'];
const colorFor = (name: string) => avatarPalette[name.length % avatarPalette.length];

function App() {
    const [user, setUser] = useState<{ id: string; email: string; name: string } | null>(null);
    const [organizations, setOrganizations] = useState<Organization[]>([]);
    const [activeId, setActiveId] = useState('');
    const [data, setData] = useState<WorkspaceData | null>(null);
    const [view, setView] = useState<View>('overview');
    const [busy, setBusy] = useState(true);
    const [actionBusy, setActionBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [dialog, setDialog] = useState<'invoice' | 'customer' | 'workspace' | 'invite' | 'plans' | 'edit' | null>(null);
    const [orgMenu, setOrgMenu] = useState(false);
    const [profileMenu, setProfileMenu] = useState(false);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [inviteLink, setInviteLink] = useState('');

    const activeOrg = organizations.find((org) => org.id === activeId) || data?.organization;
    const say = useCallback((text: string) => {
        setNotice(text);
        window.setTimeout(() => setNotice(''), 3500);
    }, []);

    const loadWorkspace = useCallback(async (orgId: string) => {
        const { data: payload } = await api.get(`/api/orgs/${orgId}`);
        setData(payload as WorkspaceData);
    }, []);

    const loadAccount = useCallback(async (userId: string, remembered = '') => {
        const { data: session } = await api.get('/api/session');
        const orgs = session.organizations as Organization[];
        setOrganizations(orgs);
        setUser(session.user as { id: string; email: string; name: string });
        if (!orgs.length) { setActiveId(''); setData(null); return; }
        const stored = remembered || localStorage.getItem(`tenantflow-org-${userId}`) || '';
        const chosen = orgs.some((org) => org.id === stored) ? stored : orgs[0].id;
        setActiveId(chosen);
        localStorage.setItem(`tenantflow-org-${userId}`, chosen);
        await loadWorkspace(chosen);
    }, [loadWorkspace]);

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const actor = await auth.getUser();
                if (!alive) return;
                if (!actor) { setBusy(false); return; }
                await loadAccount(actor.userId);
                if (!alive) return;
                const joinMatch = window.location.hash.match(/^#\/join\/([\w-]+)$/);
                if (joinMatch) {
                    const { data: joined } = await api.post(`/api/invites/${joinMatch[1]}/accept`, {});
                    await loadAccount(actor.userId, joined.organization?.id);
                    window.location.hash = '#overview';
                    say(`You joined ${joined.organization?.name || 'a workspace'}.`);
                }
            } catch (error) { if (alive) say(message(error)); }
            finally { if (alive) setBusy(false); }
        })();
        return () => { alive = false; };
    }, [loadAccount, say]);

    useEffect(() => {
        const next = window.location.hash.replace('#', '') as View;
        if (['overview', 'invoices', 'customers', 'team', 'plan'].includes(next)) setView(next);
    }, []);

    const changeOrg = async (org: Organization) => {
        setOrgMenu(false); setActiveId(org.id); setView('overview'); setBusy(true);
        if (user) localStorage.setItem(`tenantflow-org-${user.id}`, org.id);
        try { await loadWorkspace(org.id); window.location.hash = '#overview'; }
        catch (error) { say(message(error)); }
        finally { setBusy(false); }
    };

    const refresh = async () => { if (activeId) await loadWorkspace(activeId); };
    const navigate = (next: View) => { setView(next); window.location.hash = `#${next}`; };
    const signIn = async () => {
        try { await auth.signInWithRedirect(); }
        catch (error) { say(message(error)); }
    };

    const createWorkspace = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); setActionBusy(true);
        const form = new FormData(event.currentTarget);
        try {
            const { data: result } = await api.post('/api/orgs', { name: form.get('name'), currency: form.get('currency') });
            if (user) await loadAccount(user.id, result.organization.id);
            setDialog(null); say('Your new workspace is ready.');
        } catch (error) { say(message(error)); }
        finally { setActionBusy(false); }
    };

    const saveCustomer = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (!activeId) return; setActionBusy(true);
        const form = new FormData(event.currentTarget);
        try {
            await api.post(`/api/orgs/${activeId}/customers`, { name: form.get('name'), email: form.get('email') });
            await refresh(); setDialog(null); say('Customer added to this workspace.');
        } catch (error) { say(message(error)); }
        finally { setActionBusy(false); }
    };

    const saveInvoice = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (!activeId) return; setActionBusy(true);
        const form = new FormData(event.currentTarget);
        try {
            await api.post(`/api/orgs/${activeId}/invoices`, { customerId: form.get('customerId'), amount: Number(form.get('amount')), dueAt: new Date(String(form.get('dueAt'))).getTime() });
            await refresh(); setDialog(null); say('Invoice sent. A due-date check is in the background queue.');
        } catch (error) { say(message(error)); }
        finally { setActionBusy(false); }
    };

    const updateInvoice = async (invoice: Invoice, status: Invoice['status']) => {
        try { await api.put(`/api/orgs/${activeId}/invoices/${invoice.id}`, { status }); await refresh(); say(`${invoice.number} marked ${status}.`); }
        catch (error) { say(message(error)); }
    };

    const invite = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (!activeId) return; setActionBusy(true);
        const form = new FormData(event.currentTarget);
        try {
            const { data: result } = await api.post(`/api/orgs/${activeId}/team/invites`, { email: form.get('email'), role: form.get('role') });
            const url = `${window.location.origin}/#join/${result.invitation.id}`;
            setInviteLink(url); await refresh();
        } catch (error) { say(message(error)); }
        finally { setActionBusy(false); }
    };

    const changePlan = async (plan: 'free' | 'studio' | 'atelier') => {
        if (!activeId) return; setActionBusy(true);
        try { const { data: result } = await api.put(`/api/orgs/${activeId}/billing`, { plan }); await refresh(); setDialog(null); say(result.message); }
        catch (error) { say(message(error)); }
        finally { setActionBusy(false); }
    };

    const saveOrg = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (!activeId) return; setActionBusy(true);
        const form = new FormData(event.currentTarget);
        try {
            await api.put(`/api/orgs/${activeId}`, { name: form.get('name'), currency: form.get('currency') });
            await refresh();
            setOrganizations((items) => items.map((org) => org.id === activeId ? { ...org, name: String(form.get('name')), currency: String(form.get('currency')) } : org));
            setDialog(null); say('Workspace details saved.');
        } catch (error) { say(message(error)); }
        finally { setActionBusy(false); }
    };

    const removeMember = async (member: Member) => {
        if (!activeId || !window.confirm(`Remove ${member.name} from this workspace?`)) return;
        try { await api.delete(`/api/orgs/${activeId}/team/${member.userId}`); await refresh(); say(`${member.name} no longer has access.`); }
        catch (error) { say(message(error)); }
    };

    const copyInvite = async () => {
        await navigator.clipboard.writeText(inviteLink);
        say('Invite link copied.');
    };

    const filteredInvoices = useMemo(() => {
        const all = data?.invoices || [];
        return all.filter((invoice) => (filter === 'all' || invoice.status === filter) && `${invoice.number} ${invoice.customerName}`.toLowerCase().includes(query.toLowerCase()));
    }, [data?.invoices, filter, query]);
    const filteredCustomers = useMemo(() => (data?.customers || []).filter((customer) => `${customer.name} ${customer.email}`.toLowerCase().includes(query.toLowerCase())), [data?.customers, query]);

    if (busy) return <div className="boot-screen"><span className="stamp">TF</span><LoaderCircle className="spin" size={22} /><p>Setting your desk…</p></div>;
    if (!user) return <main className="login-page"><div className="login-art"><span className="art-caption">TENANTFLOW / SMALL BUSINESS OS</span><div className="sun-shape" /><div className="paper-shape paper-one" /><div className="paper-shape paper-two" /><div className="art-number">01—25</div><p>Make good work.<br /><em>Get paid for it.</em></p><small>INVOICES · CUSTOMERS · YOUR PEOPLE</small></div><div className="login-side"><a className="wordmark" href="#overview" aria-label="TenantFlow home"><span className="logo-stamp" aria-hidden="true"><span className="logo-monogram">TF</span><i /></span>tenantflow<span className="wordmark-dot">.</span></a><div className="login-copy"><span className="eyebrow">YOUR BUSINESS, IN GOOD ORDER</span><h1>Good work deserves<br />a good <em>flow.</em></h1><p>Invoices and the people behind them, all in one considered little workspace.</p><button className="button coral-button sign-in-button" onClick={signIn}>Sign in to your workspace <ArrowRight size={16} /></button><span className="login-hint"><ShieldCheck size={13} /> Secure sign-in · Your data stays with your workspace</span></div><div className="login-bottom"><span>MADE FOR INDEPENDENT BUSINESSES</span><span>© TENANTFLOW</span></div></div>{notice && <div className="toast" role="status">{notice}</div>}</main>;

    if (!organizations.length || !data) return <main className="setup-page"><a className="wordmark" href="#overview"><span className="logo-stamp" aria-hidden="true"><span className="logo-monogram">TF</span><i /></span>tenantflow<span className="wordmark-dot">.</span></a><div className="setup-card"><div className="eyebrow">A FRESH PAGE</div><div className="big-stamp"><Building2 size={25} /></div><h1>Let’s make this<br /><em>space yours.</em></h1><p>Give your business a workspace. You can invite your people and add customers next.</p><form onSubmit={createWorkspace}><label>Business or studio name<input name="name" required minLength={2} placeholder="e.g. Sunday Market" /></label><label>Default currency<select name="currency"><option value="NGN">Nigerian naira · NGN</option><option value="USD">US dollar · USD</option><option value="GBP">Pound sterling · GBP</option><option value="EUR">Euro · EUR</option></select></label><button className="button coral-button full-button" disabled={actionBusy}>{actionBusy ? 'Creating your space…' : 'Create my workspace'} <ArrowRight size={15} /></button></form><div className="setup-foot"><ShieldCheck size={13} /> Only people you invite can see this workspace.</div></div>{notice && <div className="toast" role="status">{notice}</div>}</main>;

    const metric = data.metrics;
    const currentPlan = data.plans[data.billing.plan] || data.plans.free;
    const chartMonths = Array.from({ length: 6 }, (_, index) => {
        const monthStart = new Date(); monthStart.setMonth(monthStart.getMonth() - (5 - index), 1); monthStart.setHours(0, 0, 0, 0);
        const monthEnd = new Date(monthStart); monthEnd.setMonth(monthEnd.getMonth() + 1);
        const amount = data.invoices.filter((invoice) => invoice.status === 'paid' && invoice.issuedAt >= monthStart.getTime() && invoice.issuedAt < monthEnd.getTime()).reduce((total, invoice) => total + invoice.amount, 0);
        return { label: new Intl.DateTimeFormat('en', { month: 'short' }).format(monthStart).toUpperCase(), amount };
    });
    const chartMax = Math.max(1, ...chartMonths.map((month) => month.amount));
    const tabs: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'invoices', label: 'Invoices', icon: FileText },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'team', label: 'People', icon: Users },
        { id: 'plan', label: 'Plan & billing', icon: CreditCard },
    ];

    return <div className="site-frame">
        <header className="top-header">
            <a className="wordmark" href="#overview"><span className="logo-stamp" aria-hidden="true"><span className="logo-monogram">TF</span><i /></span>tenantflow<span className="wordmark-dot">.</span></a>
            <nav className="primary-nav" aria-label="Workspace"><span className="nav-caption">YOUR DESK</span>{tabs.map((tab) => <button key={tab.id} className={`nav-tab ${view === tab.id ? 'active' : ''}`} onClick={() => navigate(tab.id)}><tab.icon size={15} strokeWidth={1.8} /><span>{tab.label}</span>{tab.id === 'invoices' && <i>{data.invoices.length}</i>}</button>)}</nav>
            <div className="header-tools">
                <div className="dropdown-wrap"><button className="org-select" onClick={() => { setOrgMenu(!orgMenu); setProfileMenu(false); }}><span className="org-seal">{initials(activeOrg?.name || 'TF')}</span><span className="org-select-copy"><strong>{activeOrg?.name}</strong><small>{data.membership.role} · {currentPlan.label} plan</small></span><ChevronDown size={14} /></button>{orgMenu && <div className="dropdown org-dropdown"><div className="dropdown-label">YOUR WORKSPACES</div>{organizations.map((org) => <button key={org.id} onClick={() => changeOrg(org)} className="dropdown-option"><span className="org-seal small-seal">{initials(org.name)}</span><span><strong>{org.name}</strong><small>{org.role}</small></span>{org.id === activeId && <Check size={14} />}</button>)}<button className="dropdown-add" onClick={() => { setOrgMenu(false); setDialog('workspace'); }}><Plus size={15} /> New workspace</button>{data.membership.role !== 'member' && <button className="dropdown-add" onClick={() => { setOrgMenu(false); setDialog('edit'); }}><Settings2 size={15} /> Workspace details</button>}</div>}</div>
                <span className="top-divider" /><button className="header-bell" aria-label="Notifications"><Bell size={17} /><i /></button>
                <div className="dropdown-wrap"><button className="user-chip" onClick={() => { setProfileMenu(!profileMenu); setOrgMenu(false); }}><span className="user-avatar">{initials(user.name)}</span><ChevronDown size={13} /></button>{profileMenu && <div className="dropdown profile-dropdown"><strong>{user.name}</strong><small>{user.email}</small><button className="dropdown-add signout" onClick={async () => { await auth.signOut(); setUser(null); setData(null); }}><LogOut size={14} /> Sign out</button></div>}</div>
            </div>
        </header>
        <main className="main-wrap">
            {view === 'overview' && <>
                <section className="dashboard-intro"><div><div className="eyebrow">{new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase()}</div><h1>A little more room<br /><em>to do your best work.</em></h1><p>Here’s the shape of things at <b>{activeOrg?.name}</b>.</p></div><div className="intro-orbit"><span className="orbit-ring ring-a" /><span className="orbit-ring ring-b" /><span className="orbit-dot" /><span className="orbit-spark">✳</span><span className="orbit-label">YOUR<br />WORKSPACE</span></div><button className="button coral-button intro-cta" onClick={() => setDialog('invoice')}><Plus size={17} /> New invoice</button></section>
                <section className="metric-grid"><article className="metric-card metric-coral"><div className="metric-top"><span>COLLECTED SO FAR</span><CircleDollarSign size={19} /></div><strong>{money(metric.revenue, activeOrg?.currency)}</strong><div className="metric-bottom"><span><ArrowUpRight size={13} /> {money(metric.monthRevenue, activeOrg?.currency)}</span><small>paid this month</small></div><div className="metric-doodle">✳</div></article><article className="metric-card metric-ink"><div className="metric-top"><span>STILL ON ITS WAY</span><ArrowDownLeft size={18} /></div><strong>{money(metric.outstanding, activeOrg?.currency)}</strong><div className="metric-bottom"><span>{metric.outstandingCount} open invoices</span><small>waiting to land</small></div><div className="metric-ruler"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></article><article className="metric-card metric-cream"><div className="metric-top"><span>PEOPLE YOU WORK WITH</span><Users size={19} /></div><strong>{metric.customerCount}<small> customers</small></strong><div className="metric-bottom"><span>{data.members.length} in your team</span><small>growing together</small></div><div className="stacked-people">{data.members.slice(0, 4).map((member) => <span key={member.userId} className={`mini-person ${colorFor(member.name)}`}>{initials(member.name)}</span>)}</div></article></section>
                <section className="work-grid"><article className="panel revenue-panel"><div className="section-head"><div><span className="eyebrow">A STEADY LITTLE CLIMB</span><h2>Revenue, over time</h2></div><span className="period-chip">Last 6 months</span></div><div className="revenue-numbers"><strong>{money(metric.revenue, activeOrg?.currency)}</strong><span>COLLECTED TOTAL</span></div><div className="bar-chart" aria-label="Paid invoice revenue for the last six months">{chartMonths.map((month, index) => <div className="chart-column" key={`${month.label}-${index}`}><i style={{ height: `${Math.max(7, (month.amount / chartMax) * 100)}%` }} /><span>{month.label}</span></div>)}</div><div className="chart-note"><span className="chart-note-mark" /> Paid invoices by issue month <span className="chart-period">All figures in {activeOrg?.currency}</span></div></article>
                    <article className="panel nudge-panel"><div className="nudge-top"><span className="nudge-sticker"><Sparkles size={18} /></span><span className="eyebrow">A FRIENDLY NUDGE</span></div><h2>Don’t let a good<br />invoice go quiet.</h2><p>We’ll check for invoices past their due date every morning. You stay focused on the work.</p><div className="nudge-status"><span className="status-dot" /> DAILY DUE-DATE CHECK <b>ON</b></div><button className="text-link" onClick={() => navigate('invoices')}>See what’s outstanding <ArrowRight size={14} /></button></article></section>
                <section className="panel recent-panel"><div className="section-head"><div><span className="eyebrow">JUST THE LATEST</span><h2>Recent invoices</h2></div><button className="text-link" onClick={() => navigate('invoices')}>All invoices <ArrowRight size={14} /></button></div><InvoiceTable invoices={data.invoices.slice(0, 5)} currency={activeOrg?.currency || 'NGN'} onStatus={updateInvoice} empty="No invoices yet. Create your first one to get started." /></section>
            </>}

            {view === 'invoices' && <section className="inner-view"><ViewHeading kicker="THE MONEY IN MOTION" title="Invoices" sub={`${data.invoices.length} created · ${currentPlan.invoiceLimit === 1000 ? 'unlimited' : currentPlan.invoiceLimit} included on ${currentPlan.label}`} action={<button className="button coral-button" onClick={() => setDialog('invoice')}><Plus size={16} /> New invoice</button>} /><section className="panel data-panel"><div className="table-toolbar"><div className="filter-tabs">{[['all', 'All'], ['sent', 'Awaiting'], ['paid', 'Paid'], ['overdue', 'Overdue']].map(([value, label]) => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{label}<span>{value === 'all' ? data.invoices.length : data.invoices.filter((invoice) => invoice.status === value).length}</span></button>)}</div><label className="search-box"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find an invoice" /></label></div><InvoiceTable invoices={filteredInvoices} currency={activeOrg?.currency || 'NGN'} onStatus={updateInvoice} empty="Nothing here yet. Try changing the filter or create an invoice." /></section><div className="quota-foot"><Tag size={14} /> {data.invoices.length} of {currentPlan.invoiceLimit} invoices used this cycle <button onClick={() => navigate('plan')}>See plans</button></div></section>}

            {view === 'customers' && <section className="inner-view"><ViewHeading kicker="THE PEOPLE BEHIND THE WORK" title="Customers" sub="Good relationships start with remembering the details." action={<button className="button coral-button" onClick={() => setDialog('customer')}><Plus size={16} /> Add customer</button>} /><section className="panel data-panel"><div className="table-toolbar"><span className="table-summary">{data.customers.length} customer{data.customers.length === 1 ? '' : 's'} in this workspace</span><label className="search-box"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a customer" /></label></div><div className="table-overflow"><table><thead><tr><th>CUSTOMER</th><th>EMAIL</th><th>INVOICES</th><th>LIFETIME BILLING</th><th>ADDED</th></tr></thead><tbody>{filteredCustomers.map((customer) => { const related = data.invoices.filter((invoice) => invoice.customerId === customer.id); return <tr key={customer.id}><td><Person customer={customer} /></td><td>{customer.email}</td><td>{related.length}</td><td>{money(related.filter((invoice) => invoice.status === 'paid').reduce((total, invoice) => total + invoice.amount, 0), activeOrg?.currency)}</td><td>{date(customer.createdAt)}</td></tr>; })}</tbody></table>{!filteredCustomers.length && <Empty label="No customers yet. Add a customer to start sending invoices." />}</div></section></section>}

            {view === 'team' && <section className="inner-view"><ViewHeading kicker="BETTER WORK, TOGETHER" title="Your people" sub="A small team that makes the good stuff happen." action={data.membership.role !== 'member' ? <button className="button coral-button" onClick={() => { setInviteLink(''); setDialog('invite'); }}><Mail size={15} /> Invite someone</button> : null} /><div className="team-masthead"><div className="team-masthead-mark"><Users size={22} /></div><div><strong>{data.members.length} <small>/ {currentPlan.seatLimit} seats</small></strong><p>Your workspace, with just the right people in it.</p></div><div className="seat-stamps">{Array.from({ length: Math.min(currentPlan.seatLimit, 12) }).map((_, index) => <i key={index} className={index < data.members.length ? 'filled' : ''} />)}</div></div><section className="panel data-panel"><div className="panel-inset-head"><div><span className="eyebrow">CURRENT MEMBERS</span><h2>Everyone has a place at the table.</h2></div><span className="access-chip"><ShieldCheck size={13} /> Role-scoped access</span></div><div className="team-list">{data.members.map((member) => <div className="team-row" key={member.userId}><span className={`member-avatar ${colorFor(member.name)}`}>{initials(member.name)}</span><span className="member-detail"><strong>{member.name}{member.userId === user?.id && <small className="you-mark">YOU</small>}</strong><small>{member.email}</small></span><span className={`role-pill role-${member.role}`}>{member.role}</span>{data.membership.role === 'owner' && member.role !== 'owner' && <button className="quiet-icon" onClick={() => removeMember(member)} aria-label={`Remove ${member.name}`}><Trash2 size={15} /></button>}</div>)}</div></section>{data.membership.role !== 'member' && <section className="panel pending-panel"><div className="section-head"><div><span className="eyebrow">NOT HERE YET</span><h2>Invitations</h2></div></div><InviteList orgId={activeId} /> </section>}</section>}

            {view === 'plan' && <section className="inner-view"><ViewHeading kicker="THE NEXT CHAPTER" title="A plan that fits." sub="More room for invoices, teammates, and the work ahead." /><div className="billing-notice"><span><CreditCard size={17} /></span><div><b>{currentPlan.label} plan · {data.billing.status}</b><small>Renews {date(data.billing.renewalAt)} · demo billing mode, no charge is collected</small></div><span className="sandbox-label">PAYMENT SANDBOX</span></div><div className="plan-grid">{(Object.entries(data.plans) as [keyof typeof data.plans, Plan][]).map(([key, plan]) => <article className={`plan-card ${key === data.billing.plan ? 'current-plan' : ''} ${key === 'studio' ? 'popular-plan' : ''}`} key={key}>{key === 'studio' && <span className="popular-ribbon">A GOOD FIT</span>}<span className="eyebrow">{plan.label.toUpperCase()}</span><h2>{plan.monthly === 0 ? 'A good start.' : key === 'studio' ? 'Room to grow.' : 'The full studio.'}</h2><p className="plan-price">{plan.monthly === 0 ? 'Free' : money(plan.monthly, activeOrg?.currency)}{plan.monthly > 0 && <small> / month</small>}</p><div className="plan-divider" /><ul><li><Check size={14} /> {plan.invoiceLimit === 1000 ? 'Unlimited' : plan.invoiceLimit} invoices / month</li><li><Check size={14} /> {plan.seatLimit} team seats</li><li><Check size={14} /> Due-date reminder jobs</li><li><Check size={14} /> Customer &amp; invoice history</li></ul><button className={`button ${key === data.billing.plan ? 'outline-button' : key === 'studio' ? 'coral-button' : 'ink-button'}`} disabled={actionBusy || key === data.billing.plan || data.membership.role !== 'owner'} onClick={() => changePlan(key)}>{key === data.billing.plan ? 'Current plan' : data.membership.role === 'owner' ? key === 'free' ? 'Switch to Free' : 'Choose this plan' : 'Ask an owner to change'}</button></article>)}</div><p className="billing-footnote"><ShieldCheck size={14} /> Plan changes take effect right away. This portfolio build demonstrates quota and subscription state logic; it does not collect real payments.</p></section>}
        </main>
        <footer className="site-footer"><a className="footer-mark" href="#overview"><span className="logo-stamp small-stamp" aria-hidden="true"><span className="logo-monogram">TF</span><i /></span> tenantflow</a><span>Made for independent businesses doing good work.</span><span><i className="live-dot" /> YOUR WORKSPACE IS SAVED</span></footer>

        {dialog && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setDialog(null); setInviteLink(''); } }}><section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button className="dialog-close" onClick={() => { setDialog(null); setInviteLink(''); }} aria-label="Close"><X size={17} /></button>
            {dialog === 'invoice' && <><span className="eyebrow">A LITTLE INVOICE, ON ITS WAY</span><h2 id="dialog-title">Let’s get you paid.</h2><p className="dialog-subtitle">We’ll create an invoice and queue its due-date check.</p>{data.customers.length ? <form onSubmit={saveInvoice}><label>Bill to<select required name="customerId" defaultValue=""><option value="" disabled>Choose a customer…</option>{data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label><label>Amount ({activeOrg?.currency})<input name="amount" type="number" min="100" step="0.01" required placeholder="250000.00" /><small>Enter the amount including kobo or cents, if needed.</small></label><label>Due date<input name="dueAt" type="date" min={new Date().toISOString().slice(0, 10)} required defaultValue={new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)} /></label><button className="button coral-button full-button" disabled={actionBusy}>{actionBusy ? 'Sending…' : 'Create invoice'} <ArrowRight size={15} /></button></form> : <div className="empty-hint">Add a customer before sending your first invoice.<button className="button outline-button" onClick={() => setDialog('customer')}>Add a customer</button></div>}</>}
            {dialog === 'customer' && <><span className="eyebrow">A NEW GOOD CONNECTION</span><h2 id="dialog-title">Who are we making this for?</h2><p className="dialog-subtitle">Customer details stay inside this workspace.</p><form onSubmit={saveCustomer}><label>Business or person<input name="name" minLength={2} required placeholder="e.g. Oluchi Studio" /></label><label>Email address<input name="email" type="email" required placeholder="hello@oluchistudio.com" /></label><button className="button coral-button full-button" disabled={actionBusy}>{actionBusy ? 'Saving…' : 'Add customer'} <ArrowRight size={15} /></button></form></>}
            {dialog === 'workspace' && <><span className="eyebrow">A NEW CREATIVE CORNER</span><h2 id="dialog-title">Start another workspace.</h2><p className="dialog-subtitle">Each business gets its own people, invoices, and plan.</p><form onSubmit={createWorkspace}><label>Workspace name<input name="name" minLength={2} required placeholder="e.g. Sunday Market" /></label><label>Default currency<select name="currency"><option value="NGN">Nigerian naira · NGN</option><option value="USD">US dollar · USD</option><option value="GBP">Pound sterling · GBP</option><option value="EUR">Euro · EUR</option></select></label><button className="button coral-button full-button" disabled={actionBusy}>{actionBusy ? 'Creating…' : 'Create workspace'} <ArrowRight size={15} /></button></form></>}
            {dialog === 'invite' && <><span className="eyebrow">MAKE ROOM AT THE TABLE</span><h2 id="dialog-title">Bring someone in.</h2>{inviteLink ? <><p className="dialog-subtitle">Share this link with the invited person. They should sign in using the email address you entered.</p><div className="invite-link-box"><span>{inviteLink}</span><button onClick={copyInvite} aria-label="Copy invite link"><Clipboard size={16} /></button></div><p className="invite-note"><ShieldCheck size={14} /> This link is tied to the invited email and this workspace.</p><button className="button coral-button full-button" onClick={() => { setDialog(null); setInviteLink(''); }}>Done</button></> : <><p className="dialog-subtitle">A link will be created for them to join this workspace.</p><form onSubmit={invite}><label>Work email<input name="email" type="email" required placeholder="teammate@studio.com" /></label><label>Workspace access<select name="role"><option value="member">Member · make invoices and add customers</option><option value="admin">Admin · manage people and workspace details</option></select></label><button className="button coral-button full-button" disabled={actionBusy}>{actionBusy ? 'Preparing invite…' : 'Create invite link'} <ArrowRight size={15} /></button></form></>}</>}
            {dialog === 'edit' && <><span className="eyebrow">THE DETAILS</span><h2 id="dialog-title">Your workspace, your way.</h2><form onSubmit={saveOrg}><label>Business name<input name="name" required minLength={2} defaultValue={activeOrg?.name} /></label><label>Currency<select name="currency" defaultValue={activeOrg?.currency}><option value="NGN">Nigerian naira · NGN</option><option value="USD">US dollar · USD</option><option value="GBP">Pound sterling · GBP</option><option value="EUR">Euro · EUR</option></select></label><button className="button coral-button full-button" disabled={actionBusy}>Save workspace details <Check size={15} /></button></form></>}
            {dialog === 'plans' && <><span className="eyebrow">MORE ROOM TO GROW</span><h2 id="dialog-title">Find your next gear.</h2><button className="text-link" onClick={() => { setDialog(null); navigate('plan'); }}>See the plans <ArrowRight size={14} /></button></>}
        </section></div>}
        {notice && <div className="toast" role="status" aria-live="polite"><CheckCircle2 size={16} />{notice}</div>}
    </div>;
}

function ViewHeading({ kicker, title, sub, action }: { kicker: string; title: string; sub: string; action?: ReactNode }) {
    return <div className="view-heading"><div><span className="eyebrow">{kicker}</span><h1>{title}</h1><p>{sub}</p></div>{action}</div>;
}

function Person({ customer }: { customer: Customer }) {
    return <span className="person-cell"><span className={`member-avatar ${colorFor(customer.name)}`}>{initials(customer.name)}</span><b>{customer.name}</b></span>;
}

function Empty({ label }: { label: string }) { return <div className="empty-row"><FilePlus2 size={20} /><span>{label}</span></div>; }

function InvoiceTable({ invoices, currency, onStatus, empty }: { invoices: Invoice[]; currency: string; onStatus: (invoice: Invoice, status: Invoice['status']) => void; empty: string }) {
    return <div className="table-overflow"><table><thead><tr><th>NUMBER</th><th>MADE FOR</th><th>DATE</th><th>DUE DATE</th><th>AMOUNT</th><th>STATUS</th><th aria-label="Actions" /></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id}><td><span className="invoice-code">{invoice.number}</span></td><td><span className="person-cell"><span className={`member-avatar ${colorFor(invoice.customerName)}`}>{initials(invoice.customerName)}</span><b>{invoice.customerName}</b></span></td><td>{date(invoice.issuedAt)}</td><td>{date(invoice.dueAt)}</td><td><b className="amount-cell">{money(invoice.amount, currency)}</b></td><td><Status invoice={invoice} /></td><td><InvoiceActions invoice={invoice} onStatus={onStatus} /></td></tr>)}</tbody></table>{!invoices.length && <Empty label={empty} />}</div>;
}

function Status({ invoice }: { invoice: Invoice }) {
    return <span className={`invoice-status status-${invoice.status}`}><i />{invoice.status === 'sent' ? 'Awaiting' : invoice.status}</span>;
}

function InvoiceActions({ invoice, onStatus }: { invoice: Invoice; onStatus: (invoice: Invoice, status: Invoice['status']) => void }) {
    return <select className="status-select" aria-label={`Update ${invoice.number}`} value={invoice.status} onChange={(event) => onStatus(invoice, event.target.value as Invoice['status'])}><option value="sent">•••</option><option value="paid">Mark paid</option><option value="overdue">Mark overdue</option><option value="sent">Mark awaiting</option></select>;
}

function InviteList({ orgId }: { orgId: string }) {
    const [invites, setInvites] = useState<{ id: string; email: string; role: Role; createdAt: number }[]>([]);
    useEffect(() => { api.get(`/api/orgs/${orgId}/team`).then(({ data }) => setInvites(data.invitations || [])).catch(() => setInvites([])); }, [orgId]);
    if (!invites.length) return <p className="no-invites">No invitations waiting. You’ve got the whole room to yourself.</p>;
    return <div className="invite-list">{invites.map((invite) => <div className="invite-row" key={invite.id}><Mail size={15} /><span><b>{invite.email}</b><small>Link created {date(invite.createdAt)} · {invite.role}</small></span><span className="role-pill">Pending</span></div>)}</div>;
}

export default App;
