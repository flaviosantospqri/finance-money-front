import { useState, type FormEvent, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { authClient } from './authClient'
import { passwordPolicyError } from './passwordPolicy'
import './auth.css'

type User = { id: string; name: string; email: string; role?: string; twoFactorEnabled?: boolean }

export function AuthGate({ children }: { children: (user: User) => ReactNode }) {
  const { data: session, isPending, refetch } = authClient.useSession()
  const [pendingSecondFactor, setPendingSecondFactor] = useState(false)

  if (window.location.pathname === '/reset-password') {
    return <PasswordReset token={new URLSearchParams(window.location.search).get('token') ?? ''} />
  }

  if (isPending) return <AuthFrame title="Verificando acesso"><p>Validando sua sessão…</p></AuthFrame>
  if (!session) {
    return pendingSecondFactor
      ? <SecondFactor onVerified={() => { setPendingSecondFactor(false); void refetch() }} onBack={() => setPendingSecondFactor(false)} />
      : <Login onSecondFactor={() => setPendingSecondFactor(true)} onLoggedIn={() => void refetch()} />
  }

  const user = session.user as User
  if (user.role !== 'admin') {
    return <AuthFrame title="Acesso indisponível"><p>Esta conta ainda não tem acesso aos dados financeiros.</p><button className="auth-secondary" onClick={() => void authClient.signOut()}>Sair</button></AuthFrame>
  }
  if (!user.twoFactorEnabled) return <EnrollSecondFactor onEnabled={() => void refetch()} />
  return <>{children(user)}</>
}

function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return <main className="auth-root"><div className="auth-card"><div className="auth-brand"><span className="auth-mark">R$</span><div><strong>FllaMoney</strong><small>Gestão Financeira</small></div></div><h1>{title}</h1>{children}</div></main>
}

function Login({ onSecondFactor, onLoggedIn }: { onSecondFactor: () => void; onLoggedIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [notice, setNotice] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password })
      if (result.error) { setError('E-mail ou senha inválidos.'); return }
      if ((result.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) onSecondFactor()
      else onLoggedIn()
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

  return <AuthFrame title="Acessar sua conta"><p>Entre com suas credenciais para continuar.</p><form onSubmit={forgot ? requestFirstAccess : submit} className="auth-form"><label>E-mail<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>{!forgot && <label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>}{error && <p className="auth-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}<button className="auth-primary" disabled={busy}>{busy ? 'Aguarde…' : forgot ? 'Enviar link de primeiro acesso' : 'Entrar'}</button><button type="button" className="auth-secondary" onClick={() => { setForgot(value => !value); setError(''); setNotice('') }}>{forgot ? 'Voltar ao login' : 'Primeiro acesso ou esqueci a senha'}</button></form></AuthFrame>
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
