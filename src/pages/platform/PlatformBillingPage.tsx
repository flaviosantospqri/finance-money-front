import { useEffect, useMemo, useState } from 'react';
import { authClient } from '../../auth/authClient';
import { Icon } from '../../components/ui/Icon';
import './platform-tenants.css';

type Operator = { id: string; name: string; email: string };
type Plan = { id: string; name: string; monthlyAmountCents: number; annualDiscountPercent: number; active: boolean; features: string[] };
type Signup = {
  id: string; customerName: string; email: string; planId: string; planName: string; billingCycle: 'monthly' | 'annual';
  status: string; subscriptionStatus: string | null; tenantId: string | null; createdAt: string; updatedAt: string;
  amountCents: number; paymentStatus: string | null; paymentAt: string | null;
};
type Overview = { summary: { active: number; pending: number; attention: number; cancelled: number; mrrCents: number }; plans: Plan[]; signups: Signup[] };
type ProviderHealth = { status: 'connected' | 'credentials_rejected' | 'provider_unavailable' | 'provider_request_rejected' | 'configuration_incomplete'; configuration: Record<string, boolean> };

const currency = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const date = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const labels: Record<string, string> = { active: 'Ativa', pending: 'Aguardando pagamento', pending_payment: 'Aguardando checkout', rejected: 'Pagamento recusado', cancelled: 'Cancelada', error: 'Falha na contratação' };

async function api<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  const body = await response.json().catch(() => null) as unknown;
  const message = body && typeof body === 'object' && 'message' in body ? (body as { message?: string }).message : undefined;
  if (!response.ok) throw new Error(message || 'Não foi possível consultar as assinaturas.');
  return body as T;
}

export function PlatformBillingPage({ operator }: { operator: Operator }) {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [providerHealth, setProviderHealth] = useState<ProviderHealth | null>(null);
  const [checkingProvider, setCheckingProvider] = useState(false);

  async function load() {
    setLoading(true); setError('');
    try { setData(await api<Overview>('/api/platform/billing/overview')); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Falha ao carregar dados de cobrança.'); }
    finally { setLoading(false); }
  }
  async function checkProvider() {
    setCheckingProvider(true); setProviderHealth(null);
    try { setProviderHealth(await api<ProviderHealth>('/api/platform/billing/provider-health')); }
    catch { setProviderHealth({ status: 'provider_unavailable', configuration: {} }); }
    finally { setCheckingProvider(false); }
  }
  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => (data?.signups ?? []).filter(item => {
    const text = `${item.customerName} ${item.email} ${item.planName}`.toLocaleLowerCase('pt-BR');
    return text.includes(query.trim().toLocaleLowerCase('pt-BR')) && (status === 'all' || item.status === status);
  }), [data, query, status]);
  const initials = operator.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  async function logout() { await authClient.signOut(); window.location.assign('/'); }

  return <div className="platform-shell">
    <aside className="platform-sidebar">
      <div className="platform-brand"><span><Icon name="lock" size={18} /></span><div><strong>Fllatech</strong><small>Backoffice Interno</small></div></div>
      <div className="platform-secure"><i /> ACESSO BLINDADO</div>
      <nav aria-label="Navegação do backoffice"><a href="/platform/tenants"><Icon name="bank" size={18} /> Gestão de Tenants</a><a className="is-active" href="/platform/subscriptions"><Icon name="wallet" size={18} /> Assinaturas &amp; Planos</a><span><Icon name="file-report" size={18} /> Logs de Auditoria <small>Indisponível</small></span><span><Icon name="lock" size={18} /> Segurança &amp; IP <small>Indisponível</small></span></nav>
      <footer><i>{initials}</i><div><strong>{operator.name}</strong><small>{operator.email}</small></div><button onClick={() => void logout()} aria-label="Sair"><Icon name="logout" size={16} /></button></footer>
    </aside>
    <main className="platform-main billing-main">
      <div className="platform-assurance"><Icon name="lock" size={17} /><span>Ambiente exclusivo Fllatech · MFA validada · dados de cobrança protegidos no servidor.</span></div>
      <header className="platform-heading billing-heading"><div><span className="users-eyebrow">BACKOFFICE FLLATECH</span><h1>Assinaturas &amp; Planos</h1><p>Acompanhe adesões, pagamentos e planos cadastrados. Tentativas incompletas aparecem aqui, sem criar um tenant ativo.</p></div></header>

      <section className="billing-provider-check panel-like" aria-label="Conexão com Mercado Pago">
        <div><h2>Conexão com Mercado Pago</h2><p>Verificação somente de leitura das variáveis do Render e da credencial da API.</p>
          {providerHealth && <div className={`billing-provider-result ${providerHealth.status === 'connected' ? 'is-ok' : 'is-error'}`} role="status">
            <strong>{providerHealth.status === 'connected' ? 'Credencial aceita' : providerHealth.status === 'credentials_rejected' ? 'Credencial recusada pelo Mercado Pago' : providerHealth.status === 'configuration_incomplete' ? 'Configuração incompleta no Render' : providerHealth.status === 'provider_request_rejected' ? 'Mercado Pago recusou a verificação' : 'Mercado Pago indisponível para verificação'}</strong>
            {Object.keys(providerHealth.configuration).length > 0 && <small>Access Token: {providerHealth.configuration.accessToken ? 'configurado' : 'ausente'} · Segredo do webhook: {providerHealth.configuration.webhookSecret ? 'configurado' : 'ausente'} · Comprador de teste: {providerHealth.configuration.testPayerEmail ? 'configurado' : 'ausente'}</small>}
          </div>}
        </div>
        <button className="secondary-button" disabled={checkingProvider} onClick={() => void checkProvider()}>{checkingProvider ? 'Verificando…' : 'Testar conexão'}</button>
      </section>

      {error ? <div className="platform-state is-error" role="alert"><strong>Falha ao carregar assinaturas</strong><p>{error}</p><button className="secondary-button" onClick={() => void load()}>Tentar novamente</button></div> : loading || !data ? <div className="platform-state" role="status">Consultando adesões e assinaturas…</div> : <>
        <section className="platform-kpis billing-kpis" aria-label="Resumo de assinaturas">
          <article><span>Assinaturas ativas</span><strong>{data.summary.active}</strong><small>Tenant provisionado após confirmação</small></article>
          <article><span>Adesões pendentes</span><strong className="is-info">{data.summary.pending}</strong><small>Checkout iniciado ou aguardando pagamento</small></article>
          <article><span>Precisam de atenção</span><strong className={data.summary.attention ? 'is-danger' : ''}>{data.summary.attention}</strong><small>Falha ou pagamento recusado</small></article>
          <article><span>Receita mensal recorrente</span><strong className="is-positive">{currency(data.summary.mrrCents)}</strong><small>Estimativa das assinaturas ativas</small></article>
        </section>

        <section className="billing-plans panel-like">
          <header><div><h2>Catálogo de planos</h2><p>Valores e recursos cadastrados no backend.</p></div><span className="platform-badge">{data.plans.length} planos</span></header>
          {data.plans.length ? <div className="billing-plan-grid">{data.plans.map(plan => <article key={plan.id}><div className="billing-plan-title"><span className="billing-plan-icon"><Icon name="wallet" size={18} /></span><span className={`platform-badge ${plan.active ? 'active' : 'suspended'}`}>{plan.active ? 'Disponível' : 'Inativo'}</span></div><h3>{plan.name}</h3><strong>{currency(plan.monthlyAmountCents)}<small> / mês</small></strong><p>Desconto anual cadastrado: {plan.annualDiscountPercent}%</p><ul>{plan.features.map(feature => <li key={feature}><Icon name="check" size={14} />{feature}</li>)}</ul></article>)}</div> : <div className="billing-empty">Nenhum plano está cadastrado.</div>}
          <p className="billing-readonly-note"><Icon name="lock" size={14} /> Edição de planos e regularização de cobrança ainda não são oferecidas pela API. Esta tela apresenta dados reais em modo de consulta.</p>
        </section>

        <section className="platform-list billing-list">
          <header><div><strong>Adesões e assinaturas</strong><small>{filtered.length} de {data.signups.length} registros · até 500 mais recentes</small></div><small>Adesões incompletas são preservadas para consulta</small></header>
          <div className="platform-filters billing-filters">
            <label className="platform-search"><span>Buscar adesão</span><div><Icon name="search" size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, e-mail ou plano" /></div></label>
            <label><span>Status da cobrança</span><select value={status} onChange={event => setStatus(event.target.value)}><option value="all">Todos os status</option><option value="pending_payment">Aguardando checkout</option><option value="pending">Aguardando pagamento</option><option value="active">Ativa</option><option value="rejected">Pagamento recusado</option><option value="error">Falha na contratação</option><option value="cancelled">Cancelada</option></select></label>
          </div>
          {!filtered.length ? <div className="platform-state billing-empty-state"><strong>{data.signups.length ? 'Nenhuma adesão encontrada' : 'Nenhuma adesão registrada'}</strong><p>{data.signups.length ? 'Ajuste a busca ou o filtro de status.' : 'As novas tentativas de contratação serão registradas aqui antes da confirmação do pagamento.'}</p></div> : <>
            <div className="platform-table-wrap"><table><thead><tr><th>Cliente</th><th>Plano / ciclo</th><th>Status</th><th>Último pagamento</th><th>Criada em</th></tr></thead><tbody>{filtered.map(item => <tr key={item.id}><td><strong>{item.customerName}</strong><small>{item.email}</small>{item.tenantId && <small className="billing-tenant-link">Tenant provisionado</small>}</td><td>{item.planName}<small>{item.billingCycle === 'annual' ? 'Cobrança anual' : 'Cobrança mensal'} · {currency(item.amountCents)}{item.billingCycle === 'annual' ? ' / ano' : ' / mês'}</small></td><td><span className={`platform-badge ${item.status === 'active' ? 'active' : item.status === 'rejected' || item.status === 'error' ? 'suspended' : ''}`}>{labels[item.status] ?? item.status}</span></td><td>{item.paymentStatus ? <><span>{paymentLabel(item.paymentStatus)}</span>{item.paymentAt && <small>{date(item.paymentAt)}</small>}</> : <span className="platform-unavailable">Nenhum pagamento confirmado</span>}</td><td>{date(item.createdAt)}</td></tr>)}</tbody></table></div>
            <div className="platform-mobile-list billing-mobile-list">{filtered.map(item => <article key={item.id}><div className="platform-mobile-top"><div><strong>{item.customerName}</strong><small>{item.email}</small></div><span className={`platform-badge ${item.status === 'active' ? 'active' : item.status === 'rejected' || item.status === 'error' ? 'suspended' : ''}`}>{labels[item.status] ?? item.status}</span></div><div className="platform-mobile-meta"><span>{item.planName}</span><span>{item.billingCycle === 'annual' ? 'Anual' : 'Mensal'}</span></div><div className="platform-mobile-meta"><span>{currency(item.amountCents)}{item.billingCycle === 'annual' ? ' / ano' : ' / mês'}</span><span>{date(item.createdAt)}</span></div><small>{item.paymentStatus ? `Pagamento: ${paymentLabel(item.paymentStatus)}` : 'Nenhum pagamento confirmado'}</small></article>)}</div>
          </>}
        </section>
      </>}
    </main>
  </div>;
}

function paymentLabel(status: string) {
  const normalized: Record<string, string> = { approved: 'Aprovado', pending: 'Pendente', in_process: 'Em análise', rejected: 'Recusado', cancelled: 'Cancelado', refunded: 'Estornado', charged_back: 'Contestação' };
  return normalized[status] ?? status;
}
