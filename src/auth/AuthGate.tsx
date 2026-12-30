import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { authClient } from './authClient'
import { passwordPolicyError } from './passwordPolicy'
import './auth.css'
import { ContractPage } from '../pages/contract/ContractPage'

type User = { id: string; name: string; email: string; role?: string; twoFactorEnabled?: boolean; permissions: string[]; supportReadOnly?: boolean }
type Tenant = { tenantId: string; tenantName: string; tenantStatus: 'active' | 'suspended'; membershipId: string; roleId: string; roleName: string }

export function AuthGate({ children }: { children: (user: User) => ReactNode }) {
  const { data: session, isPending, refetch } = authClient.useSession()
  const [pendingSecondFactor, setPendingSecondFactor] = useState(false)
  const [access, setAccess] = useState<{ id: string; permissions: string[] } | null>(null)
  const [accessError, setAccessError] = useState('')
  const [tenantState, setTenantState] = useState<{ userId: string; items: Tenant[]; selectedId: string | null; pendingBilling: { status: string; reconciliationAvailable: boolean } | null } | null>(null)
  const [tenantRetry, setTenantRetry] = useState(0)
  const [platformState, setPlatformState] = useState<{ userId: string; operator: { id: string; name: string; email: string } } | null>(null)
  const [platformError, setPlatformError] = useState('')
  const isPlatformRoute = window.location.pathname.startsWith('/platform/')

  useEffect(() => {
    const id = session?.user?.id
    if (!id || isPlatformRoute) return
    const controller = new AbortController()
    const supportToken = sessionStorage.getItem('fllatech-platform-support-token')
    if (supportToken) {
      fetch('/api/platform/support-session/current', { credentials: 'include', signal: controller.signal, headers: { 'X-Support-Session': supportToken } })
        .then(async response => { if (!response.ok) throw new Error('A sessão de suporte expirou ou foi encerrada.'); return response.json() as Promise<{ tenant: { id: string; name: string; status: 'active' | 'suspended' } }> })
        .then(result => {
          localStorage.setItem('fllatech-money-active-tenant', result.tenant.id)
          setTenantState({ userId: id, items: [{ tenantId: result.tenant.id, tenantName: result.tenant.name, tenantStatus: 'active', membershipId: 'support-read-only', roleId: 'support-read-only', roleName: 'Suporte · somente leitura' }], selectedId: result.tenant.id, pendingBilling: null })
        })
        .catch(error => { if (!controller.signal.aborted) { sessionStorage.removeItem('fllatech-platform-support-token'); sessionStorage.removeItem('fllatech-platform-support-id'); setAccessError(error instanceof Error ? error.message : 'A sessão de suporte não está mais disponível.') } })
      return () => controller.abort()
    }
    setAccessError('')
    void (async () => {
      try {
        const readTenants = async () => {
          const response = await fetch('/api/tenants/mine', { credentials: 'include', signal: controller.signal })
          const body = await response.json().catch(() => null) as Tenant[] | { message?: string } | null
          if (!response.ok) throw new Error(body && !Array.isArray(body) && typeof body.message === 'string' ? body.message : `Não foi possível carregar as organizações (HTTP ${response.status}).`)
          return Array.isArray(body) ? body : []
        }
        let items = await readTenants()
        let pendingBilling: { status: string; reconciliationAvailable: boolean } | null = null
        if (!items.some(item => item.tenantStatus === 'active')) {
          const billingResponse = await fetch('/api/billing/me/status', { credentials: 'include', signal: controller.signal })
          if (billingResponse.ok) {
            const billing = await billingResponse.json() as { status?: string; tenantReady?: boolean; reconciliationAvailable?: boolean }
            if (billing.tenantReady) items = await readTenants()
            else if (billing.status && billing.status !== 'none') pendingBilling = { status: billing.status, reconciliationAvailable: billing.reconciliationAvailable !== false }
          }
        }
        const valid = items.filter(item => item.tenantStatus === 'active')
        const selectedId = valid.length === 1 ? valid[0].tenantId : null
        if (selectedId) localStorage.setItem('fllatech-money-active-tenant', selectedId)
        else localStorage.removeItem('fllatech-money-active-tenant')
        setTenantState({ userId: id, items: valid, selectedId, pendingBilling })
      } catch (error) {
        if (!controller.signal.aborted) setAccessError(error instanceof Error ? error.message : 'Não foi possível carregar as organizações.')
      }
    })()
    return () => controller.abort()
  }, [session?.user?.id, isPlatformRoute, tenantRetry])

  useEffect(() => {
    const id = session?.user?.id
    if (!id || !isPlatformRoute) return
    const controller = new AbortController()
    fetch('/api/platform/access/me', { credentials: 'include', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error(response.status === 403 ? 'Esta área é exclusiva a operadores autorizados da plataforma Fllatech.' : 'Não foi possível validar o acesso ao backoffice.'); return response.json() as Promise<{ id: string; name: string; email: string }> })
      .then(operator => { if (!controller.signal.aborted) { setPlatformState({ userId: id, operator }); setPlatformError('') } })
      .catch(error => { if (!controller.signal.aborted) setPlatformError(error instanceof Error ? error.message : 'Não foi possível validar o acesso ao backoffice.') })
    return () => controller.abort()
  }, [session?.user?.id, isPlatformRoute])

  useEffect(() => {
    const id = session?.user?.id
    if (!id) return
    if (tenantState?.userId !== id || !tenantState.selectedId) return
    const controller = new AbortController()
    fetch('/api/access/me', { credentials: 'include', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Não foi possível carregar suas permissões.'); return response.json() as Promise<{ permissions: string[] }> })
      .then(result => { setAccess({ id, permissions: result.permissions }); setAccessError('') })
      .catch(error => { if (!controller.signal.aborted) setAccessError(error instanceof Error ? error.message : 'Não foi possível carregar suas permissões.') })
    return () => controller.abort()
  }, [session?.user?.id, tenantState?.userId, tenantState?.selectedId])

  if (window.location.pathname === '/reset-password') {
    return <PasswordReset token={new URLSearchParams(window.location.search).get('token') ?? ''} />
  }
  if (window.location.pathname === '/accept-invitation') {
    return <AcceptInvitation />
  }
  if (window.location.pathname === '/verify-email-change') {
    return <VerifyEmailChange />
  }
  if (window.location.pathname === '/contract' || window.location.pathname === '/contract/return') {
    const account = session?.user as (User | undefined)
    if (account && !account.twoFactorEnabled) return <EnrollSecondFactor onEnabled={() => void refetch()} />
    return <ContractPage key={account?.id ?? 'anonymous'} user={account ? { id: account.id, name: account.name, email: account.email, twoFactorEnabled: account.twoFactorEnabled } : undefined} />
  }

  if (isPending) return <AuthFrame title="Verificando acesso"><p>Validando sua sessão…</p></AuthFrame>
  if (!session) {
    return pendingSecondFactor
      ? <SecondFactor onVerified={() => { const next = new URLSearchParams(window.location.search).get('next'); if (next?.startsWith('/') && !next.startsWith('//')) window.history.replaceState({}, '', next); setPendingSecondFactor(false); void refetch() }} onBack={() => setPendingSecondFactor(false)} />
      : <Login onSecondFactor={() => setPendingSecondFactor(true)} onLoggedIn={() => void refetch()} />
  }

  const user = session.user as Omit<User, 'permissions'>
  if (!user.twoFactorEnabled) return <EnrollSecondFactor onEnabled={() => void refetch()} />
  if (isPlatformRoute) {
    if (platformError) return <AuthFrame title="Acesso ao backoffice negado"><p className="auth-error" role="alert">{platformError}</p><a className="auth-primary auth-link" href="/">Voltar ao FllaMoney</a></AuthFrame>
    if (platformState?.userId !== user.id) return <AuthFrame title="Validando acesso de plataforma"><p>Confirmando a autorização administrativa no servidor…</p></AuthFrame>
    return <>{children({ ...user, name: platformState.operator.name, email: platformState.operator.email, permissions: ['platform.tenants.manage'] })}</>
  }
  if (tenantState?.userId !== user.id) return <AuthFrame title="Carregando organizações"><p>Validando seus vínculos ativos…</p></AuthFrame>
  if (!tenantState.items.length && tenantState.pendingBilling) {
    const pending = ['pending', 'pending_payment'].includes(tenantState.pendingBilling.status)
    const confirmationText = !tenantState.pendingBilling.reconciliationAvailable
      ? 'Não foi possível consultar o Mercado Pago agora. A adesão foi preservada; não faça um novo pagamento. Tente verificar novamente em instantes.'
      : pending
        ? 'O Mercado Pago ainda não confirmou a cobrança inicial. O acesso será liberado após a confirmação; não é necessário criar outra conta.'
        : `A adesão está com status “${tenantState.pendingBilling.status}”. Consulte o Mercado Pago ou retome a contratação antes de tentar novamente.`
    return <AuthFrame title={pending ? 'Pagamento em confirmação' : 'Adesão não concluída'}><p>{confirmationText}</p><button className="auth-primary" onClick={() => { setTenantState(null); setTenantRetry(value => value + 1) }}>Verificar novamente</button><a className="auth-secondary auth-link" href="/contract">Voltar à contratação</a><button className="auth-secondary" onClick={() => void authClient.signOut().then(() => refetch())}>Sair</button></AuthFrame>
  }
  if (!tenantState.items.length) return <AuthFrame title="Nenhuma organização disponível"><p>Esta conta não possui vínculo ativo com uma organização. Solicite acesso ao administrador.</p>{user.role === 'admin' && <a className="auth-primary auth-link" href="/platform/tenants">Acessar Backoffice Fllatech</a>}<button className="auth-secondary" onClick={() => void authClient.signOut().then(() => refetch())}>Sair</button></AuthFrame>
  if (!tenantState.selectedId) return <AuthFrame title="Escolha uma organização"><p>Selecione em qual organização deseja trabalhar. Os dados ficam isolados por organização.</p><div className="auth-form">{tenantState.items.map(tenant => <button key={tenant.tenantId} className="auth-secondary" onClick={() => { localStorage.setItem('fllatech-money-active-tenant', tenant.tenantId); setTenantState(current => current ? { ...current, selectedId: tenant.tenantId } : current) }}>{tenant.tenantName}<small> · {tenant.roleName}</small></button>)}</div><button className="auth-secondary" onClick={() => void authClient.signOut().then(() => refetch())}>Sair</button></AuthFrame>
  if (accessError) return <AuthFrame title="Falha ao verificar permissões"><p>{accessError}</p><button className="auth-secondary" onClick={() => window.location.reload()}>Tentar novamente</button></AuthFrame>
  if (!access || access.id !== user.id) return <AuthFrame title="Verificando permissões"><p>Carregando os acessos desta conta…</p></AuthFrame>
  const platformPermission = user.role === 'admin' ? ['platform.tenants.manage'] : []
  return <>{children({ ...user, permissions: [...access.permissions, ...platformPermission], supportReadOnly: tenantState.items.some(item => item.roleId === 'support-read-only') })}</>
}

function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return <main className="auth-root"><div className="auth-card"><div className="auth-brand"><span className="auth-mark">R$</span><div><strong>FllaMoney</strong><small>Gestão Financeira</small></div></div><h1>{title}</h1>{children}</div></main>
}

function AuthLoginFrame({ children }: { children: ReactNode }) {
  return <main className="auth-login-shell"><section className="auth-login-editorial"><a className="auth-login-brand" href="/" aria-label="FllaMoney"><span className="auth-mark">₣</span><span><strong>Fllatech</strong><small>Financeiro</small></span></a><div className="auth-login-message"><h2>Clareza financeira para decidir com precisão.</h2><p>Centralize lançamentos, fechamentos mensais e relatórios comparativos em um ambiente seguro e direto ao ponto.</p><div className="auth-login-preview"><strong>Fechamento consolidado · sua empresa</strong><span>Relatórios e comparações em um único lugar</span><small>PDF · XLSX · CSV</small></div></div><footer>◈ Conexão protegida · Sessão criptografada</footer></section><section className="auth-login-content"><div className="auth-login-card"><div className="auth-brand auth-login-mobile-brand"><span className="auth-mark">₣</span><div><strong>Fllatech</strong><small>Financeiro</small></div></div>{children}</div></section></main>
}

function Login({ onSecondFactor, onLoggedIn }: { onSecondFactor: () => void; onLoggedIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [notice, setNotice] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password, rememberMe })
      if (result.error) { setError('E-mail ou senha inválidos.'); return }
      if ((result.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) onSecondFactor()
      else {
        const next = new URLSearchParams(window.location.search).get('next')
        if (next?.startsWith('/') && !next.startsWith('//')) window.history.replaceState({}, '', next)
        onLoggedIn()
      }
    } catch { setError('Não foi possível acessar. Tente novamente.') }
    finally { setBusy(false) }
  }

  async function requestFirstAccess(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const result = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${window.location.origin}/reset-password` })
      if (result.error) setError('Não foi possível enviar o link. Confira o endereço e tente novamente.')
      else setNotice('Se este endereço estiver cadastrado, enviaremos um link para definir sua senha.')
    } catch { setError('Não foi possível enviar o link. Tente novamente.') }
    finally { setBusy(false) }
  }

  return <AuthLoginFrame><span className="auth-login-eyebrow">FLLAMONEY · GESTÃO FINANCEIRA</span><h1>{forgot ? 'Recuperar acesso' : 'Entrar na sua conta'}</h1><p>{forgot ? 'Informe seu e-mail para receber o link de acesso.' : 'Acesse sua gestão financeira, fechamentos e relatórios.'}</p><form onSubmit={forgot ? requestFirstAccess : submit} className="auth-form"><label>E-mail<input type="email" autoComplete="username" placeholder="voce@empresa.com.br" value={email} onChange={e => setEmail(e.target.value)} required /></label>{!forgot && <><label>Senha<div className="auth-password-field"><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showPassword ? 'Ocultar' : 'Mostrar'}</button></div></label><label className="auth-remember"><input type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} /> Manter sessão conectada</label></>}{error && <p className="auth-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}<button className="auth-primary" disabled={busy}>{busy ? 'Aguarde…' : forgot ? 'Enviar link de primeiro acesso' : 'Entrar'}</button><button type="button" className="auth-secondary" onClick={() => { setForgot(value => !value); setError(''); setNotice('') }}>{forgot ? 'Voltar ao login' : 'Primeiro acesso ou esqueci a senha'}</button></form><div className="auth-login-contract"><span>Precisa de uma conta?</span><a href="/contract">Contrate FllaMoney →</a></div></AuthLoginFrame>
}

function PasswordReset({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('')
    if (!token) { setError('Este link está incompleto. Solicite outro link de primeiro acesso.'); return }
    const policyError = passwordPolicyError(password)
    if (policyError) { setError(policyError); return }
    if (password !== confirmation) { setError('A confirmação da senha não confere.'); return }
    setBusy(true)
    try {
      const result = await authClient.resetPassword({ token, newPassword: password })
      if (result.error) setError('Este link expirou ou já foi usado. Solicite outro link.')
      else setDone(true)
    } catch { setError('Não foi possível atualizar a senha. Solicite outro link.') }
    finally { setBusy(false) }
  }
  return <AuthFrame title={done ? 'Senha definida' : 'Defina sua senha'}><p>{done ? 'Sua senha foi atualizada. Agora entre e configure o MFA.' : 'Use ao menos 8 caracteres com letras, números e símbolos.'}</p>{done ? <a className="auth-primary auth-link" href="/">Ir para o login</a> : <form className="auth-form" onSubmit={submit}><label>Nova senha<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required /></label><label>Confirme a senha<input type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={e => setConfirmation(e.target.value)} required /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-primary" disabled={busy}>{busy ? 'Salvando…' : 'Definir senha'}</button></form>}</AuthFrame>
}

function AcceptInvitation() {
  const params = new URLSearchParams(window.location.search)
  const invitationToken = params.get('invitation') ?? ''
  const resetToken = params.get('token') ?? ''
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState(() => !invitationToken || !resetToken
    ? 'Este convite está incompleto. Solicite um novo link ao administrador.'
    : '')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let active = true
    if (!invitationToken || !resetToken) return () => { active = false }
    fetch(`/api/users/invitations/validate?token=${encodeURIComponent(invitationToken)}`, { credentials: 'include' })
      .then(async response => {
        if (!response.ok) throw new Error('Este convite é inválido ou expirou. Solicite um novo link ao administrador.')
        return await response.json() as { name: string; email: string }
      })
      .then(result => { if (active) { setName(result.name); setEmail(result.email) } })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível validar o convite.') })
    return () => { active = false }
  }, [invitationToken, resetToken])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    const policyError = passwordPolicyError(password)
    if (policyError) { setError(policyError); return }
    if (password !== confirmation) { setError('A confirmação da senha não confere.'); return }
    setBusy(true)
    try {
      const response = await fetch('/api/users/invitations/accept', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitationToken, resetToken, password }),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string } | null
        throw new Error(body?.message || 'Não foi possível concluir o primeiro acesso.')
      }
      setDone(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível concluir o primeiro acesso.')
    } finally {
      setBusy(false)
    }
  }

  return <AuthFrame title={done ? 'Acesso ativado' : 'Conclua seu primeiro acesso'}>
    <p>{done ? 'Sua senha foi definida. Entre com suas credenciais; a configuração de MFA será solicitada conforme as regras de acesso.' : name && email ? `Olá, ${name}. Convite enviado para ${email}. Defina sua senha para ativar a conta.` : 'Validando o convite…'}</p>
    {done ? <a className="auth-primary auth-link" href="/">Ir para o login</a> : <form className="auth-form" onSubmit={submit}>
      <label>Nova senha<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} required disabled={!name || busy} /></label>
      <label>Confirme a senha<input type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={event => setConfirmation(event.target.value)} required disabled={!name || busy} /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-primary" disabled={!name || busy}>{busy ? 'Ativando conta…' : 'Definir senha e aceitar convite'}</button>
    </form>}
  </AuthFrame>
}

function VerifyEmailChange() {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [busy, setBusy] = useState(Boolean(token))
  const [error, setError] = useState(() => token ? '' : 'Este link está incompleto. Solicite uma nova confirmação ao administrador.')
  const [deliveryFailed, setDeliveryFailed] = useState(false)

  useEffect(() => {
    let active = true
    if (!token) return () => { active = false }
    fetch('/api/users/email-change/verify', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }).then(async response => {
      const result = await response.json().catch(() => null) as { message?: string; invitationDelivery?: string | null } | null
      if (!response.ok) throw new Error(result?.message || 'Não foi possível confirmar o novo e-mail.')
      if (active) setDeliveryFailed(result?.invitationDelivery === 'failed')
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível confirmar o novo e-mail.')
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [token])

  return <AuthFrame title={busy ? 'Confirmando novo e-mail' : error ? 'Não foi possível confirmar' : 'Novo e-mail confirmado'}>
    {busy ? <p>Validando o link de confirmação…</p> : error ? <><p className="auth-error" role="alert">{error}</p><a className="auth-primary auth-link" href="/">Voltar ao login</a></> : <><p>{deliveryFailed ? 'O novo e-mail foi confirmado. O convite de primeiro acesso não pôde ser enviado; peça ao administrador para reenviá-lo.' : 'O novo e-mail foi confirmado e já pode ser usado para entrar no FllaMoney.'}</p><a className="auth-primary auth-link" href="/">Ir para o login</a></>}
  </AuthFrame>
}

function SecondFactor({ onVerified, onBack }: { onVerified: () => void; onBack: () => void }) {
  const [code, setCode] = useState('')
  const [useBackup, setUseBackup] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const result = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code })
        : await authClient.twoFactor.verifyTotp({ code })
      if (result.error) setError('Código inválido ou expirado.')
      else onVerified()
    } catch { setError('Não foi possível validar o código.') }
    finally { setBusy(false) }
  }
  return <AuthFrame title="Verificação em duas etapas"><p>{useBackup ? 'Digite um dos códigos de recuperação guardados na configuração.' : 'Digite o código do aplicativo autenticador.'}</p><form className="auth-form" onSubmit={submit}><label>{useBackup ? 'Código de recuperação' : 'Código de 6 dígitos'}<input inputMode={useBackup ? 'text' : 'numeric'} autoComplete="one-time-code" pattern={useBackup ? undefined : '[0-9]{6}'} maxLength={useBackup ? 40 : 6} value={code} onChange={e => setCode(useBackup ? e.target.value.trim() : e.target.value.replace(/\D/g, ''))} required /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-primary" disabled={busy || (!useBackup && code.length !== 6)}>{busy ? 'Validando…' : 'Verificar código'}</button><button type="button" className="auth-secondary" onClick={() => { setUseBackup(value => !value); setCode(''); setError('') }}>{useBackup ? 'Usar aplicativo autenticador' : 'Usar código de recuperação'}</button><button type="button" className="auth-secondary" onClick={onBack}>Voltar ao login</button></form></AuthFrame>
}

function EnrollSecondFactor({ onEnabled }: { onEnabled: () => void }) {
  const [password, setPassword] = useState('')
  const [uri, setUri] = useState('')
  const [code, setCode] = useState('')
  const [backupCodes, setBackupCodes] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function start(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const result = await authClient.twoFactor.enable({ password, method: 'totp' })
      if (result.error || result.data?.method !== 'totp') setError('Não foi possível iniciar a configuração. Confira sua senha.')
      else { setUri(result.data.totpURI); setBackupCodes(result.data.backupCodes ?? []); setPassword('') }
    } catch { setError('Não foi possível iniciar a configuração.') }
    finally { setBusy(false) }
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const result = await authClient.twoFactor.verifyTotp({ code })
      if (result.error) setError('Código inválido ou expirado.')
      else setConfirmed(true)
    } catch { setError('Não foi possível verificar o código.') }
    finally { setBusy(false) }
  }
  return <AuthFrame title="Proteja sua conta"><p>Configure um aplicativo autenticador para acessar os dados financeiros.</p>{!uri ? <form className="auth-form" onSubmit={start}><label>Confirme sua senha<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-primary" disabled={busy}>{busy ? 'Preparando…' : 'Configurar MFA'}</button></form> : <><div className="auth-qr"><QRCodeSVG value={uri} size={172} marginSize={2} /></div>{!confirmed ? <form className="auth-form" onSubmit={verify}><p>Escaneie o código e informe os 6 dígitos exibidos no aplicativo.</p><label>Código<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-primary" disabled={busy || code.length !== 6}>{busy ? 'Validando…' : 'Ativar MFA'}</button></form> : <div className="auth-form"><p>Guarde estes códigos de recuperação em local seguro. Eles serão exibidos apenas agora.</p><div className="auth-backups">{backupCodes.map(value => <code key={value}>{value}</code>)}</div><button className="auth-primary" onClick={onEnabled}>Guardei os códigos e continuar</button></div>}</>}</AuthFrame>
}
