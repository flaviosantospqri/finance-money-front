import { useState, type FormEvent, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { authClient } from './authClient'
import './auth.css'

type User = { id: string; name: string; email: string; role?: string; twoFactorEnabled?: boolean }

export function AuthGate({ children }: { children: (user: User) => ReactNode }) {
  const { data: session, isPending, refetch } = authClient.useSession()
  const [pendingSecondFactor, setPendingSecondFactor] = useState(false)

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

  return <AuthFrame title="Acessar sua conta"><p>Entre com suas credenciais para continuar.</p><form onSubmit={submit} className="auth-form"><label>E-mail<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label><label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button></form></AuthFrame>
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
