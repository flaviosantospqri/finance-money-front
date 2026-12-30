import { useEffect, useMemo, useState } from 'react';
import './contract.css';

type Plan = { id: string; name: string; monthlyAmountCents: number; annualAmountCents: number; annualDiscountPercent: number; features: string[]; currency: 'BRL' };
type AccountData = { name: string; document: string; phone: string; email: string; usageProfile: string; password: string; postalCode: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string };
type StoredCheckout = { signupId: string; resumeToken: string; checkoutUrl: string };
const blankAccount: AccountData = { name: '', document: '', phone: '', email: '', usageProfile: 'empresa', password: '', postalCode: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '' };
const formatMoney = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const maskDocument = (value: string) => value.replace(/\D/g, '').slice(0, 14);
const maskPhone = (value: string) => value.replace(/\D/g, '').slice(0, 13);
const maskPostal = (value: string) => value.replace(/\D/g, '').slice(0, 8);
function initialAccount(user?: { email: string; name: string }): AccountData {
  let initial = { ...blankAccount, ...(user ? { name: user.name, email: user.email } : {}) };
  if (user) {
    try {
      const draft = sessionStorage.getItem('fllamoney-contract-draft');
      if (draft) {
        initial = { ...initial, ...(JSON.parse(draft) as Partial<AccountData>), email: user.email, password: '' };
        sessionStorage.removeItem('fllamoney-contract-draft');
      }
    } catch { /* A saved draft is optional. */ }
  }
  return initial;
}
function initialCheckout(): StoredCheckout | null {
  try {
    const value = sessionStorage.getItem('fllamoney-pending-checkout');
    if (!value) return null;
    const checkout = JSON.parse(value) as StoredCheckout;
    const url = new URL(checkout.checkoutUrl);
    if (!/^[0-9a-f-]{36}$/i.test(checkout.signupId) || !/^[a-f0-9]{64}$/i.test(checkout.resumeToken) || url.protocol !== 'https:' || !['mercadopago.com.br', 'www.mercadopago.com', 'mercadopago.com'].includes(url.hostname)) return null;
    return checkout;
  } catch { return null; }
}

export function ContractPage({ user }: { user?: { id: string; email: string; name: string; twoFactorEnabled?: boolean } }) {
  const params = new URLSearchParams(window.location.search);
  const returnSignupId = window.location.pathname === '/contract/return' ? params.get('signup') : null;
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState('pro');
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('annual');
  const [step, setStep] = useState(1);
  const [account, setAccount] = useState<AccountData>(() => initialAccount(user));
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [signupStatus, setSignupStatus] = useState('pending');
  const [statusBusy, setStatusBusy] = useState(false);
  const [resumeCheckout, setResumeCheckout] = useState<StoredCheckout | null>(initialCheckout);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/billing/plans', { credentials: 'include', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Não foi possível carregar os planos da contratação.');
        return await response.json() as Plan[];
      })
      .then(result => { if (result.length) { setPlans(result); setSelectedPlan(current => result.some(plan => plan.id === current) ? current : result[0].id); } })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Falha ao carregar planos.'); });
    return () => controller.abort();
  }, []);

  const plan = plans.find(item => item.id === selectedPlan) ?? plans[0];
  const totalCents = plan ? cycle === 'annual' ? plan.annualAmountCents : plan.monthlyAmountCents : 0;
  const recurringLabel = cycle === 'annual' ? 'cobrado por ano' : 'cobrado por mês';

  async function refreshSignupStatus() {
    if (!returnSignupId) return;
    setStatusBusy(true); setError('');
    try {
      const resumeToken = sessionStorage.getItem(`fllamoney-signup-${returnSignupId}`) ?? '';
      const response = await fetch(`/api/billing/signups/${encodeURIComponent(returnSignupId)}/status`, { credentials: 'include', headers: { 'X-Signup-Resume-Token': resumeToken } });
      const result = await response.json().catch(() => null) as { status?: string; tenantReady?: boolean; message?: string } | null;
      if (!response.ok) throw new Error(result?.message ?? 'Não foi possível confirmar o estado da adesão neste navegador.');
      setSignupStatus(result?.status ?? 'pending');
      if (result?.tenantReady) { sessionStorage.removeItem(`fllamoney-signup-${returnSignupId}`); sessionStorage.removeItem('fllamoney-pending-checkout'); setResumeCheckout(null); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível consultar o pagamento.'); }
    finally { setStatusBusy(false); }
  }

  useEffect(() => {
    if (!returnSignupId) return;
    const firstCheck = window.setTimeout(() => void refreshSignupStatus(), 0);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshSignupStatus(); }, 5000);
    return () => { window.clearTimeout(firstCheck); window.clearInterval(timer); };
  // The signup ID is the only changing input; the token is read from session storage.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnSignupId]);

  function update<K extends keyof AccountData>(key: K, value: AccountData[K]) { setAccount(current => ({ ...current, [key]: value })); }

  function validateAccount() {
    if (account.name.trim().length < 2) return 'Informe seu nome completo ou razão social.';
    if (![11, 14].includes(account.document.replace(/\D/g, '').length)) return 'Informe CPF ou CNPJ com 11 ou 14 dígitos.';
    if (account.phone.replace(/\D/g, '').length < 10) return 'Informe um WhatsApp com DDD.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email.trim())) return 'Informe um e-mail válido.';
    if (!user && (account.password.length < 8 || !/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(account.password) || !/\d/.test(account.password) || !/[^A-Za-zÀ-ÖØ-öø-ÿ\d\s]/.test(account.password))) return 'A senha precisa ter ao menos 8 caracteres, letras, números e símbolos.';
    if (account.postalCode.replace(/\D/g, '').length !== 8 || !account.street.trim() || !account.number.trim() || !account.neighborhood.trim() || !account.city.trim() || !/^[A-Za-z]{2}$/.test(account.state)) return 'Complete o endereço para correspondência.';
    return '';
  }

  async function startCheckout() {
    const validation = validateAccount();
    if (validation) { setError(validation); setStep(2); return; }
    if (!plan || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { password, postalCode, street, number, complement, neighborhood, city, state, ...publicData } = account;
      const response = await fetch('/api/billing/signups', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...publicData, password: user ? undefined : password, planId: plan.id, billingCycle: cycle, address: { postalCode, street, number, complement, neighborhood, city, state } }) });
      const result = await response.json().catch(() => null) as { signupId?: string; resumeToken?: string; checkoutUrl?: string; code?: string; message?: string } | null;
      if (!response.ok) {
        if (result?.code === 'identity_exists') {
          sessionStorage.setItem('fllamoney-contract-draft', JSON.stringify({ ...account, password: '' }));
          throw new Error('Este e-mail já possui uma conta. Entre com ela e volte para continuar a adesão.');
        }
        throw new Error(result?.message ?? 'Não foi possível iniciar a adesão.');
      }
      if (!result?.signupId || !result.resumeToken || !result.checkoutUrl) throw new Error('O checkout não retornou os dados necessários. Tente novamente.');
      sessionStorage.setItem(`fllamoney-signup-${result.signupId}`, result.resumeToken);
      const pending = { signupId: result.signupId, resumeToken: result.resumeToken, checkoutUrl: result.checkoutUrl };
      sessionStorage.setItem('fllamoney-pending-checkout', JSON.stringify(pending));
      setResumeCheckout(pending);
      window.location.assign(result.checkoutUrl);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível abrir o checkout do Mercado Pago.'); }
    finally { setBusy(false); }
  }

  const statusCopy = useMemo(() => {
    if (signupStatus === 'active') return { title: 'Adesão confirmada com sucesso', text: 'O pagamento foi confirmado pelo Mercado Pago e sua organização foi ativada. Entre com o e-mail e a senha cadastrados.' };
    if (signupStatus === 'rejected') return { title: 'Pagamento não aprovado', text: 'O Mercado Pago não confirmou a cobrança inicial. A organização continua sem acesso.' };
    if (signupStatus === 'cancelled') return { title: 'Adesão cancelada', text: 'A assinatura foi cancelada no Mercado Pago. Nenhuma organização foi ativada.' };
    return { title: 'Pagamento em confirmação', text: 'Estamos consultando a assinatura e a cobrança inicial no Mercado Pago. O retorno do checkout, sozinho, não ativa o acesso.' };
  }, [signupStatus]);

  if (returnSignupId) return <main className="contract-return"><section className="contract-status-card"><div className={`contract-status-icon ${signupStatus === 'active' ? 'success' : ''}`} aria-hidden="true">{signupStatus === 'active' ? '✓' : '…'}</div><span className="contract-eyebrow">FLLAMONEY · ADESÃO</span><h1>{statusCopy.title}</h1><p>{statusCopy.text}</p>{error && <p role="alert" className="contract-error">{error}</p>}<div className="contract-status-actions"><button type="button" className="contract-button primary" onClick={() => void refreshSignupStatus()} disabled={statusBusy}>{statusBusy ? 'Consultando…' : 'Atualizar confirmação'}</button><a className="contract-button secondary" href="/">Voltar ao login</a></div></section></main>;

  return <main className="contract-shell">
    <section className="contract-editorial">
      <a className="contract-brand" href="/" aria-label="FllaMoney, voltar ao login"><img className="contract-logo" src="/favicon.svg" alt="" /><span><strong>FllaMoney</strong><small>Gestão Financeira</small></span></a>
      <div className="contract-editorial-copy"><span className="contract-eyebrow">FLLAMONEY · GESTÃO FINANCEIRA</span><h1>Clareza financeira para decidir com precisão.</h1><p>Centralize lançamentos, fechamentos mensais e relatórios comparativos em um ambiente seguro e direto ao ponto.</p><div className="contract-preview"><span>Fechamento consolidado · sua empresa</span><strong>PDF · XLSX · CSV</strong><small>Conexão protegida · sessão criptografada</small></div></div>
      <small className="contract-editorial-footer">Fllatech · Inteligência em Tecnologia</small>
    </section>
    <section className="contract-content">
      <a href="/" className="contract-back">← Voltar para o login</a>
      <div className="contract-heading"><span className="contract-eyebrow">COMECE POR AQUI</span><h1>Adesão ao FllaMoney</h1><p>Escolha o plano e informe os dados para configurar sua assinatura.</p></div>
      {resumeCheckout && <section className="contract-resume"><span><strong>Você tem uma adesão pendente.</strong><small>Retome o checkout do Mercado Pago nesta sessão.</small></span><button type="button" className="contract-button primary" onClick={() => window.location.assign(resumeCheckout.checkoutUrl)}>Retomar pagamento →</button></section>}
      <div className="contract-layout">
        <div className="contract-main">
          <nav className="contract-steps" aria-label="Etapas da adesão">{['Escolha seu plano', 'Dados da conta', 'Pagamento'].map((label, index) => <button key={label} type="button" className={step === index + 1 ? 'active' : step > index + 1 ? 'done' : ''} onClick={() => { if (index === 0 || step > index + 1) { setError(''); setStep(index + 1); } }} aria-current={step === index + 1 ? 'step' : undefined}><span>{step > index + 1 ? '✓' : index + 1}</span><span>{label}</span></button>)}</nav>
          {step === 1 && <section className="contract-panel"><div className="contract-panel-heading"><div><h2>Escolha seu plano</h2><p>Selecione o plano ideal para sua operação financeira.</p></div><div className="contract-cycle"><button type="button" className={cycle === 'monthly' ? 'selected' : ''} onClick={() => setCycle('monthly')}>Mensal</button><button type="button" className={cycle === 'annual' ? 'selected' : ''} onClick={() => setCycle('annual')}>Anual <span>-20%</span></button></div></div>
            {plans.length === 0 ? <div className="contract-loading">Carregando planos oficiais…</div> : <div className="contract-plan-grid">{plans.map(item => <button type="button" key={item.id} className={`contract-plan ${selectedPlan === item.id ? 'selected' : ''}`} aria-pressed={selectedPlan === item.id} onClick={() => setSelectedPlan(item.id)}><span className="contract-plan-top"><strong>{item.name.replace('FllaMoney ', '')}</strong><span className="contract-radio">{selectedPlan === item.id ? '✓' : ''}</span></span><span className="contract-plan-price">{formatMoney(cycle === 'annual' ? Math.round(item.annualAmountCents / 12) : item.monthlyAmountCents)}<small>/mês</small></span>{cycle === 'annual' && <small className="contract-plan-billed">{formatMoney(item.annualAmountCents)} cobrados por ano</small>}<span className="contract-plan-features">{item.features.join(' · ')}</span></button>)}</div>}
            <div className="contract-actions"><span>Você poderá revisar os dados antes de abrir o checkout.</span><button type="button" className="contract-button primary" disabled={!plan} onClick={() => { setError(''); setStep(2); }}>Continuar para dados →</button></div>
          </section>}
          {step === 2 && <form className="contract-panel" onSubmit={event => { event.preventDefault(); const validation = validateAccount(); if (validation) setError(validation); else { setError(''); setStep(3); } }}><div><h2>Dados da conta</h2><p>Esses dados serão usados para configurar sua assinatura e liberar seu acesso após a confirmação.</p></div>
            <div className="contract-form-grid"><label className="wide">Nome completo ou razão social<input required autoComplete="organization" value={account.name} onChange={event => update('name', event.target.value)} /></label><label>CPF ou CNPJ<input required inputMode="numeric" value={account.document} onChange={event => update('document', maskDocument(event.target.value))} /></label><label>WhatsApp<input required type="tel" autoComplete="tel" value={account.phone} onChange={event => update('phone', maskPhone(event.target.value))} /></label><label className="wide">E-mail<input required type="email" autoComplete="email" value={account.email} onChange={event => update('email', event.target.value)} disabled={Boolean(user)} />{user && <small>Conta autenticada: {user.email}</small>}</label>{!user && <label className="wide">Senha da conta<div className="contract-password"><input required type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={account.password} onChange={event => update('password', event.target.value)} /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showPassword ? 'Ocultar' : 'Mostrar'}</button></div><small>Ao menos 8 caracteres com letras, números e símbolos.</small></label>}<label className="wide">Como pretende usar o FllaMoney?<select value={account.usageProfile} onChange={event => update('usageProfile', event.target.value)}><option value="empresa">Gestão da minha empresa</option><option value="pessoal">Finanças pessoais</option><option value="contador">Contabilidade e clientes</option></select></label>
              <div className="contract-address-title">Endereço para correspondência</div><label>CEP<input required inputMode="numeric" autoComplete="postal-code" value={account.postalCode} onChange={event => update('postalCode', maskPostal(event.target.value))} /></label><label>UF<input required maxLength={2} autoComplete="address-level1" value={account.state} onChange={event => update('state', event.target.value.toUpperCase())} /></label><label className="wide">Logradouro<input required autoComplete="street-address" value={account.street} onChange={event => update('street', event.target.value)} /></label><label>Número<input required value={account.number} onChange={event => update('number', event.target.value)} /></label><label>Complemento<input value={account.complement} onChange={event => update('complement', event.target.value)} /></label><label>Bairro<input required value={account.neighborhood} onChange={event => update('neighborhood', event.target.value)} /></label><label>Cidade<input required autoComplete="address-level2" value={account.city} onChange={event => update('city', event.target.value)} /></label></div>
            <div className="contract-actions"><button type="button" className="contract-button secondary" onClick={() => { setError(''); setStep(1); }}>← Voltar</button><button className="contract-button primary">Continuar para pagamento →</button></div>
          </form>}
          {step === 3 && <section className="contract-panel"><div><h2>Pagamento</h2><p>O pagamento e os dados do cartão são processados no ambiente seguro do Mercado Pago.</p></div><div className="contract-payment-option"><span className="contract-payment-mark">▣</span><span><strong>Cartão de crédito</strong><small>Checkout hospedado pelo Mercado Pago. Os dados do cartão não são enviados ao FllaMoney.</small></span><span className="contract-radio checked">✓</span></div><div className="contract-payment-option disabled" aria-disabled="true"><span className="contract-payment-mark">▧</span><span><strong>Pix <em>Em breve</em></strong><small>Pagamento por Pix ainda não está disponível.</small></span><span className="contract-unavailable">Indisponível</span></div><div className="contract-consent">Ao continuar, você será redirecionado ao Mercado Pago para revisar e autorizar a assinatura recorrente. O acesso só será liberado após confirmação da cobrança inicial.</div><div className="contract-actions"><button type="button" className="contract-button secondary" onClick={() => { setError(''); setStep(2); }}>← Voltar</button><button type="button" className="contract-button primary" disabled={busy || !plan} onClick={() => void startCheckout()}>{busy ? 'Preparando checkout…' : 'Continuar no Mercado Pago →'}</button></div></section>}
          {error && <p className="contract-error" role="alert">{error}{error.includes('Entre com ela') && <> <a href="/?next=%2Fcontract">Ir para login</a></>}</p>}
          {notice && <p className="contract-notice" role="status">{notice}</p>}
        </div>
        <aside className="contract-summary"><div className="contract-summary-head"><h2>Resumo da adesão</h2><span>{cycle === 'annual' ? 'Anual · −20%' : 'Mensal'}</span></div>{plan ? <><div className="contract-summary-plan"><small>Plano selecionado</small><strong>{plan.name}</strong></div><ul>{plan.features.map(feature => <li key={feature}><span aria-hidden="true">✓</span>{feature}</li>)}</ul><div className="contract-summary-values"><div><span>Preço mensal</span><strong>{formatMoney(plan.monthlyAmountCents)}</strong></div>{cycle === 'annual' && <div className="discount"><span>Desconto anual</span><strong>−20%</strong></div>}<div className="total"><span>Total {recurringLabel}</span><strong>{formatMoney(totalCents)}</strong></div></div><p className="contract-summary-foot">A adesão não ativa o tenant até a confirmação da primeira cobrança.</p></> : <div className="contract-loading">Carregando resumo…</div>}</aside>
      </div>
      <footer className="contract-footer"><a href="/">Já tem uma conta? Entrar</a><span>Conexão protegida · Fllatech</span></footer>
    </section>
  </main>;
}
