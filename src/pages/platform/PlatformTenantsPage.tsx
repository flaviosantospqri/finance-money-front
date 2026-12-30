import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { authClient } from '../../auth/authClient';
import { Icon } from '../../components/ui/Icon';
import './platform-tenants.css';

type Tenant = { id: string; name: string; legalName: string | null; cnpj: string | null; status: 'active' | 'suspended'; createdAt: string; users: number; invitationStatus: string | null };
type Operator = { id: string; name: string; email: string };
type SupportState = { id: string; token: string; expiresAt: string; tenant: { id: string; name: string }; readOnly: true };
type ListResult = { items: Tenant[]; summary: { total: number; active: number; trial: number; suspended: number }; capabilities: { plans: boolean; trialStatus: boolean; mrr: boolean } };
type SupportOverview = { counts: { users: number; transactions: number; accounts: number; categories: number }; readOnly: true };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'include', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const body = await response.json().catch(() => null) as unknown;
  const message = body && typeof body === 'object' && 'message' in body ? (body as { message?: string }).message : undefined;
  if (!response.ok) throw new Error(message || 'A solicitação falhou. Tente novamente.');
  return body as T;
}

export function PlatformTenantsPage({ operator }: { operator: Operator }) {
  const [data, setData] = useState<ListResult | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<{ kind: 'provision' } | { kind: 'status'; tenant: Tenant } | { kind: 'support'; tenant: Tenant } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [support, setSupport] = useState<SupportState | null>(null);
  const [supportOverview, setSupportOverview] = useState<SupportOverview | null>(null);
  const [supportError, setSupportError] = useState('');

  async function load() {
    setLoading(true); setPageError('');
    try { setData(await api<ListResult>('/api/platform/tenants')); }
    catch (error) { setPageError(error instanceof Error ? error.message : 'Não foi possível carregar tenants.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem('fllatech-platform-support');
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as SupportState;
      setSupport(parsed);
      void (async () => {
        try {
          const current = await api<{ tenant: SupportState['tenant']; readOnly: true }>('/api/platform/support-session/current', { headers: { 'X-Support-Session': parsed.token } });
          const updated = { ...parsed, tenant: current.tenant };
          setSupport(updated);
          const result = await api<SupportOverview>('/api/platform/support-session/overview', { headers: { 'X-Support-Session': parsed.token } });
          setSupportOverview(result);
        } catch (error) {
          sessionStorage.removeItem('fllatech-platform-support'); setSupport(null);
          setSupportError(error instanceof Error ? error.message : 'A sessão de suporte não está mais disponível.');
        }
      })();
    } catch { sessionStorage.removeItem('fllatech-platform-support'); }
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('pt-BR').replace(/[.\-/]/g, '');
    return (data?.items ?? []).filter(tenant => {
      const searchable = [tenant.name, tenant.legalName ?? '', tenant.cnpj ?? '', tenant.id].join(' ').toLocaleLowerCase('pt-BR').replace(/[.\-/]/g, '');
      return (!q || searchable.includes(q)) && (status === 'all' || tenant.status === status);
    });
  }, [data, search, status]);

  function openDialog(value: NonNullable<typeof dialog>) { setActionError(''); setDialog(value); }
  async function submitProvision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setActionError('');
    try {
      const result = await api<{ provisioning: string; message?: string }>('/api/platform/tenants', { method: 'POST', body: JSON.stringify({ name: form.get('name'), legalName: form.get('legalName'), cnpj: form.get('cnpj'), ownerName: form.get('ownerName'), ownerEmail: form.get('ownerEmail') }) });
      setDialog(null); setNotice(result.message || 'Tenant e convite do primeiro administrador registrados.'); await load();
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível provisionar o tenant.'); }
    finally { setBusy(false); }
  }
  async function submitStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || dialog?.kind !== 'status') return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setActionError('');
    try {
      await api(`/api/platform/tenants/${dialog.tenant.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: dialog.tenant.status === 'active' ? 'suspended' : 'active', reason: form.get('reason') }) });
      setDialog(null); await load();
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível alterar o status.'); }
    finally { setBusy(false); }
  }
  async function submitSupport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || dialog?.kind !== 'support') return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setActionError('');
    try {
      const next = await api<SupportState>(`/api/platform/tenants/${dialog.tenant.id}/support-sessions`, { method: 'POST', body: JSON.stringify({ reason: form.get('reason') }) });
      sessionStorage.setItem('fllatech-platform-support', JSON.stringify(next));
      sessionStorage.setItem('fllatech-platform-support-token', next.token);
      sessionStorage.setItem('fllatech-platform-support-id', next.id);
      setSupport(next); setDialog(null);
      const overview = await api<SupportOverview>('/api/platform/support-session/overview', { headers: { 'X-Support-Session': next.token } });
      setSupportOverview(overview);
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível iniciar o acesso de suporte.'); }
    finally { setBusy(false); }
  }
  async function endSupport() {
    if (!support || busy) return;
    setBusy(true);
    try { await api(`/api/platform/support-sessions/${support.id}/end`, { method: 'POST' }); sessionStorage.removeItem('fllatech-platform-support'); sessionStorage.removeItem('fllatech-platform-support-token'); sessionStorage.removeItem('fllatech-platform-support-id'); setSupport(null); setSupportOverview(null); }
    catch (error) { setSupportError(error instanceof Error ? error.message : 'Não foi possível encerrar a sessão.'); }
    finally { setBusy(false); }
  }
  async function resendOwnerInvitation(tenant: Tenant) {
    if (busy) return;
    setBusy(true); setNotice('');
    try { await api(`/api/platform/tenants/${tenant.id}/resend-owner-invitation`, { method: 'POST' }); setNotice(`Convite de primeiro acesso reenviado para ${tenant.name}.`); await load(); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível reenviar o convite.'); }
    finally { setBusy(false); }
  }
  async function logout() { if (support) await endSupport(); await authClient.signOut(); window.location.assign('/'); }

  return <div className="platform-shell">
    <aside className="platform-sidebar">
      <div className="platform-brand"><span><Icon name="lock" size={18} /></span><div><strong>Fllatech</strong><small>Backoffice Interno</small></div></div>
      <div className="platform-secure"><i /> ACESSO BLINDADO</div>
      <nav aria-label="Navegação do backoffice"><a className="is-active" href="/platform/tenants"><Icon name="bank" size={18} /> Gestão de Tenants</a><a href="/platform/subscriptions"><Icon name="wallet" size={18} /> Assinaturas &amp; Planos</a><span><Icon name="file-report" size={18} /> Logs de Auditoria <small>Indisponível</small></span><span><Icon name="lock" size={18} /> Segurança &amp; IP <small>Indisponível</small></span></nav>
      <footer><i>{operator.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase()}</i><div><strong>{operator.name}</strong><small>{operator.email}</small></div><button onClick={() => void logout()} aria-label="Sair"><Icon name="logout" size={16} /></button></footer>
    </aside>
    <main className="platform-main">
      <div className="platform-assurance"><Icon name="lock" size={17} /><span>Ambiente exclusivo Fllatech · MFA validada · ações administrativas auditadas no servidor.</span></div>
      <header className="platform-heading"><div><span className="users-eyebrow">BACKOFFICE FLLATECH</span><h1>Gestão de Tenants</h1><p>Consulte e administre organizações com acesso de plataforma autorizado.</p></div><button className="primary-button" onClick={() => openDialog({ kind: 'provision' })}><Icon name="plus" size={16} /> Provisionar tenant</button></header>
      {supportError && <div className="platform-alert is-error" role="alert">{supportError}</div>}
      {notice && <div className="platform-alert" role="status">{notice}</div>}
      {support && <section className="platform-support-active"><div><span className="platform-status-dot" /><div><strong>Sessão de suporte ativa · somente leitura</strong><small>{support.tenant.name} · expira {new Date(support.expiresAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></div></div><div className="platform-actions"><button className="primary-button" onClick={() => window.location.assign('/')}>Abrir ambiente do tenant</button><button className="secondary-button" disabled={busy} onClick={() => void endSupport()}>{busy ? 'Encerrando…' : 'Encerrar sessão'}</button></div><div className="platform-support-metrics">{[['Usuários ativos', supportOverview?.counts.users], ['Lançamentos', supportOverview?.counts.transactions], ['Contas financeiras', supportOverview?.counts.accounts], ['Categorias', supportOverview?.counts.categories]].map(([label, value]) => <article key={String(label)}><span>{label}</span><strong>{value ?? '…'}</strong></article>)}</div><p>Os dados exibidos são somente leitura. A expiração é aplicada pelo servidor.</p></section>}
      <section className="platform-kpis" aria-label="Indicadores de tenants"><article><span>Tenants cadastrados</span><strong>{loading ? '—' : data?.summary.total ?? 0}</strong></article><article className="is-positive"><span>Ativos</span><strong>{loading ? '—' : data?.summary.active ?? 0}</strong></article><article className="is-info"><span>Em avaliação (Trial)</span><strong>{loading ? '—' : data?.summary.trial ?? 0}</strong><small>Trial ainda não faz parte do modelo de tenancy</small></article><article className="is-negative"><span>Suspensos</span><strong>{loading ? '—' : data?.summary.suspended ?? 0}</strong></article></section>
      <section className="platform-filters"><label className="platform-search"><span>Buscar tenant</span><div><Icon name="search" size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Razão social, CNPJ ou Tenant ID" /></div></label><label><span>Plano</span><select disabled title="Planos ainda não existem no modelo de dados"><option>Planos não cadastrados</option></select></label><label><span>Status</span><select value={status} onChange={event => setStatus(event.target.value)}><option value="all">Todos os status</option><option value="active">Ativo</option><option value="suspended">Suspenso</option></select></label></section>
      <section className="platform-list"><header><strong>{loading ? 'Carregando tenants…' : `${filtered.length} ${filtered.length === 1 ? 'tenant encontrado' : 'tenants encontrados'}`}</strong><small>O acesso de suporte exige justificativa e expira em 15 minutos.</small></header>
        {pageError ? <div className="platform-state is-error" role="alert"><strong>Falha ao carregar tenants</strong><p>{pageError}</p><button className="secondary-button" onClick={() => void load()}>Tentar novamente</button></div> : loading ? <div className="platform-state" role="status">Consultando dados reais do backoffice…</div> : !filtered.length ? <div className="platform-state"><strong>Nenhum tenant encontrado</strong><p>Ajuste a busca ou os filtros para consultar os tenants cadastrados.</p><button className="secondary-button" onClick={() => { setSearch(''); setStatus('all'); }}>Limpar filtros</button></div> : <>
        <div className="platform-table-wrap"><table><thead><tr><th>Tenant / Empresa</th><th>Plano</th><th>Usuários</th><th>Status</th><th>Ações</th></tr></thead><tbody>{filtered.map(tenant => <tr key={tenant.id}><td><strong>{tenant.legalName || tenant.name}</strong><small>{tenant.name}{tenant.cnpj ? ` · CNPJ ${tenant.cnpj}` : ''}</small><code>{tenant.id}</code></td><td><span className="platform-unavailable">Sem plano cadastrado</span></td><td>{tenant.users}</td><td><span className={`platform-badge ${tenant.status}`}>{tenant.status === 'active' ? 'Ativo' : 'Suspenso'}</span></td><td><div className="platform-actions"><button className="secondary-button" onClick={() => openDialog({ kind: 'support', tenant })}><Icon name="eye" size={14} /> Acessar</button>{tenant.invitationStatus && tenant.users === 0 && <button className="secondary-button" disabled={busy} onClick={() => void resendOwnerInvitation(tenant)}>Reenviar convite</button>}<button className={tenant.status === 'active' ? 'danger-button' : 'secondary-button'} onClick={() => openDialog({ kind: 'status', tenant })}>{tenant.status === 'active' ? 'Suspender' : 'Reativar'}</button></div></td></tr>)}</tbody></table></div>
          <div className="platform-mobile-list">{filtered.map(tenant => <article key={tenant.id}><div className="platform-mobile-top"><div><strong>{tenant.legalName || tenant.name}</strong><small>{tenant.name}</small></div><span className={`platform-badge ${tenant.status}`}>{tenant.status === 'active' ? 'Ativo' : 'Suspenso'}</span></div><code>{tenant.id}</code>{tenant.cnpj && <small>CNPJ {tenant.cnpj}</small>}<div className="platform-mobile-meta"><span>{tenant.users} usuários ativos</span><span>Sem plano cadastrado</span></div><div className="platform-actions"><button className="secondary-button" onClick={() => openDialog({ kind: 'support', tenant })}><Icon name="eye" size={14} /> Acessar</button>{tenant.invitationStatus && tenant.users === 0 && <button className="secondary-button" disabled={busy} onClick={() => void resendOwnerInvitation(tenant)}>Reenviar convite</button>}<button className={tenant.status === 'active' ? 'danger-button' : 'secondary-button'} onClick={() => openDialog({ kind: 'status', tenant })}>{tenant.status === 'active' ? 'Suspender' : 'Reativar'}</button></div></article>)}</div>
        </>}
      </section>
    </main>
    {dialog && <div className="platform-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setDialog(null); }}><section className="platform-modal" role="dialog" aria-modal="true" aria-labelledby="platform-modal-title"><header><div><span className="users-eyebrow">ACESSO E SEGURANÇA</span><h2 id="platform-modal-title">{dialog.kind === 'provision' ? 'Provisionar tenant' : dialog.kind === 'status' ? (dialog.tenant.status === 'active' ? 'Suspender tenant' : 'Reativar tenant') : 'Acesso de suporte auditado'}</h2></div><button aria-label="Fechar" disabled={busy} onClick={() => setDialog(null)}><Icon name="close" size={17} /></button></header>
      {dialog.kind === 'provision' ? <form onSubmit={event => void submitProvision(event)}><label>Nome do tenant<input name="name" minLength={2} maxLength={160} required placeholder="Nome usado no sistema" /></label><label>Razão social (opcional)<input name="legalName" maxLength={200} placeholder="Razão social" /></label><label>CNPJ (opcional)<input name="cnpj" inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" /></label><div className="platform-modal-grid"><label>Nome do primeiro administrador<input name="ownerName" minLength={2} maxLength={100} required placeholder="Nome completo" /></label><label>E-mail para convite<input name="ownerEmail" type="email" required placeholder="admin@empresa.com.br" /></label></div><div className="platform-alert">O administrador receberá um convite de primeiro acesso. Plano e cobrança não existem no modelo atual.</div>{actionError && <p className="platform-form-error" role="alert">{actionError}</p>}<ModalActions busy={busy} onCancel={() => setDialog(null)} label="Provisionar tenant" /></form> : dialog.kind === 'status' ? <form onSubmit={event => void submitStatus(event)}><div className="platform-modal-tenant"><strong>{dialog.tenant.legalName || dialog.tenant.name}</strong><code>{dialog.tenant.id}</code></div><p>{dialog.tenant.status === 'active' ? 'A suspensão bloqueia novos acessos dos membros. Os dados e o histórico financeiro permanecem preservados.' : 'A reativação permite que os membros autorizados voltem a acessar o tenant.'}</p><label>Justificativa obrigatória<textarea name="reason" required minLength={4} maxLength={500} placeholder="Descreva o motivo da alteração" /></label>{actionError && <p className="platform-form-error" role="alert">{actionError}</p>}<ModalActions busy={busy} onCancel={() => setDialog(null)} label={dialog.tenant.status === 'active' ? 'Confirmar suspensão' : 'Confirmar reativação'} danger={dialog.tenant.status === 'active'} /></form> : <form onSubmit={event => void submitSupport(event)}><div className="platform-modal-tenant"><strong>{dialog.tenant.legalName || dialog.tenant.name}</strong><code>{dialog.tenant.id}</code></div><div className="platform-alert">A sessão ficará limitada a este tenant, em modo somente leitura, e expira no servidor após 15 minutos. O início e o encerramento são auditados.</div><label>Justificativa obrigatória<textarea name="reason" required minLength={8} maxLength={500} placeholder="Ex.: chamado de suporte e escopo da análise" /></label>{actionError && <p className="platform-form-error" role="alert">{actionError}</p>}<ModalActions busy={busy} onCancel={() => setDialog(null)} label="Iniciar sessão auditada" /></form>}
    </section></div>}
  </div>;
}

function ModalActions({ busy, onCancel, label, danger = false }: { busy: boolean; onCancel: () => void; label: string; danger?: boolean }) {
  return <footer><button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>Cancelar</button><button className={danger ? 'danger-button' : 'primary-button'} disabled={busy}>{busy ? 'Processando…' : label}</button></footer>;
}
