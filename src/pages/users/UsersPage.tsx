import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Icon } from '../../components/ui/Icon'

type UserRole = 'Administrador' | 'Usuário'
type UserStatus = 'Ativo' | 'Inativo' | 'Convite pendente' | 'Convite expirado' | 'Convite não enviado'
type ManagedUser = { id: string; name: string; email: string; role: UserRole; status: UserStatus; lastAccess: string | null }
type InviteValues = { name: string; email: string; role: UserRole }

function formatLastAccess(value: string | null) {
  if (!value) return 'Ainda não acessou'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

async function apiRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
  })
  const result = await response.json().catch(() => null) as { users?: ManagedUser[]; message?: string | string[] } | null
  if (!response.ok) {
    const message = Array.isArray(result?.message) ? result.message.join(' ') : result?.message
    throw new Error(message || 'Não foi possível concluir a operação.')
  }
  return result
}

async function fetchUsers(signal?: AbortSignal): Promise<ManagedUser[]> {
  const result = await apiRequest('/api/users', { signal })
  const data = Array.isArray(result) ? result : result?.users
  if (!Array.isArray(data)) throw new Error('A resposta da lista de usuários é inválida.')
  return data
}

export function UsersPage({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [inviteValues, setInviteValues] = useState<InviteValues | null>(null)
  const [roleTarget, setRoleTarget] = useState<ManagedUser | null>(null)
  const [statusTarget, setStatusTarget] = useState<ManagedUser | null>(null)
  const [busyAction, setBusyAction] = useState('')

  const loadUsers = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await fetchUsers(signal)
      setError('')
      setUsers(data)
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : 'Falha ao carregar usuários.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchUsers(controller.signal)
      .then(data => { setUsers(data); setError('') })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Falha ao carregar usuários.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  const filtered = useMemo(() => users.filter(user => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    return (!query || user.name.toLocaleLowerCase('pt-BR').includes(query) || user.email.toLocaleLowerCase('pt-BR').includes(query))
      && (role === 'all' || user.role === role)
      && (status === 'all' || user.status === status)
  }), [users, search, role, status])

  const counts = useMemo(() => ({
    total: users.length,
    active: users.filter(user => user.status === 'Ativo').length,
    pending: users.filter(user => user.status === 'Convite pendente').length,
    inactive: users.filter(user => ['Inativo', 'Convite expirado', 'Convite não enviado'].includes(user.status)).length,
  }), [users])

  function clearFilters() {
    setSearch('')
    setRole('all')
    setStatus('all')
  }

  async function submitInvite(values: InviteValues) {
    setBusyAction('invite')
    try {
      await apiRequest('/api/users/invitations', {
        method: 'POST', body: JSON.stringify({ ...values, role: values.role === 'Administrador' ? 'admin' : 'user' }),
      })
      await loadUsers()
      setInviteValues(null)
      toast.success('Convite enviado por e-mail.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Não foi possível enviar o convite.')
    } finally {
      setBusyAction('')
    }
  }

  async function resendInvite(user: ManagedUser) {
    setBusyAction(`resend:${user.id}`)
    try {
      await apiRequest(`/api/users/${encodeURIComponent(user.id)}/resend-invitation`, { method: 'POST' })
      await loadUsers()
      toast.success('Novo link de primeiro acesso enviado.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Não foi possível reenviar o convite.')
    } finally {
      setBusyAction('')
    }
  }

  async function saveRole(nextRole: UserRole) {
    if (!roleTarget) return
    setBusyAction(`role:${roleTarget.id}`)
    try {
      await apiRequest(`/api/users/${encodeURIComponent(roleTarget.id)}/role`, {
        method: 'PATCH', body: JSON.stringify({ role: nextRole === 'Administrador' ? 'admin' : 'user' }),
      })
      await loadUsers()
      setRoleTarget(null)
      toast.success('Perfil de acesso atualizado.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Não foi possível atualizar o perfil.')
    } finally {
      setBusyAction('')
    }
  }

  async function changeStatus() {
    if (!statusTarget) return
    const active = statusTarget.status === 'Inativo'
    setBusyAction(`status:${statusTarget.id}`)
    try {
      await apiRequest(`/api/users/${encodeURIComponent(statusTarget.id)}/status`, {
        method: 'PATCH', body: JSON.stringify({ active }),
      })
      await loadUsers()
      setStatusTarget(null)
      toast.success(active ? 'Usuário reativado.' : 'Usuário desativado e sessões encerradas.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Não foi possível alterar o status.')
    } finally {
      setBusyAction('')
    }
  }

  function actions(user: ManagedUser) {
    if (user.id === currentUserId) return <span className="users-action-placeholder">Sua conta</span>
    if (user.status === 'Convite pendente') {
      return <div className="users-row-actions">
        <button className="users-row-action" disabled={busyAction === `resend:${user.id}`} onClick={() => void resendInvite(user)}>{busyAction === `resend:${user.id}` ? 'Enviando…' : 'Reenviar convite'}</button>
        <button className="users-row-action" onClick={() => setRoleTarget(user)}>Editar perfil</button>
      </div>
    }
    if (user.status === 'Convite expirado' || user.status === 'Convite não enviado') {
      return <div className="users-row-actions">
        <button className="users-row-action" onClick={() => setInviteValues({ name: user.name, email: user.email, role: user.role })}>Enviar novo convite</button>
        <button className="users-row-action" onClick={() => setRoleTarget(user)}>Editar perfil</button>
      </div>
    }
    return <div className="users-row-actions">
      <button className="users-row-action" onClick={() => setRoleTarget(user)}>Editar perfil</button>
      <button className={`users-row-action ${user.status === 'Inativo' ? 'is-positive' : 'is-muted'}`} onClick={() => setStatusTarget(user)}>
        {user.status === 'Inativo' ? 'Ativar' : 'Desativar'}
      </button>
    </div>
  }

  return <main className="users-page">
    <div className="users-toolbar"><button className="primary-button" onClick={() => setInviteValues({ name: '', email: '', role: 'Usuário' })}><Icon name="plus" size={16} />Novo usuário</button></div>
    <section className="users-summary" aria-label="Resumo de usuários">
      <SummaryCard label="Total de usuários" count={counts.total} />
      <SummaryCard label="Ativos" count={counts.active} kind="active" />
      <SummaryCard label="Convites pendentes" count={counts.pending} kind="pending" />
      <SummaryCard label="Inativos" count={counts.inactive} kind="inactive" />
    </section>
    <section className="users-panel">
      <div className="users-filter-bar">
        <label className="users-search"><span>Buscar usuário</span><div><Icon name="search" size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar por nome ou e-mail" /></div></label>
        <label>Perfil<select value={role} onChange={event => setRole(event.target.value)}><option value="all">Todos os perfis</option><option>Administrador</option><option>Usuário</option></select></label>
        <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="all">Todos os status</option><option>Ativo</option><option>Convite pendente</option><option>Convite expirado</option><option>Convite não enviado</option><option>Inativo</option></select></label>
      </div>
      <div className="users-results-count">Exibindo {filtered.length} {filtered.length === 1 ? 'usuário' : 'usuários'}</div>
      {loading ? <div className="users-state" role="status">Carregando usuários…</div> : error ? <div className="users-state users-state-error" role="alert">{error}<button className="secondary-button" onClick={() => { setLoading(true); setError(''); void loadUsers() }}>Tentar novamente</button></div> : filtered.length === 0 ? <div className="users-state"><strong>Nenhum usuário encontrado</strong><span>Revise os filtros ou limpe a busca.</span><button className="secondary-button" onClick={clearFilters}>Limpar filtros</button></div> : <>
        <div className="users-table-wrap"><table className="users-table"><thead><tr><th>Usuário</th><th>Perfil</th><th>Status</th><th>Último acesso</th><th>Ações</th></tr></thead><tbody>{filtered.map(user => <tr key={user.id}><td><UserIdentity user={user} /></td><td><RoleBadge role={user.role} /></td><td><StatusBadge status={user.status} /></td><td>{formatLastAccess(user.lastAccess)}</td><td>{actions(user)}</td></tr>)}</tbody></table></div>
        <div className="users-mobile-list">{filtered.map(user => <article className="users-mobile-card" key={user.id}><div className="users-mobile-top"><UserIdentity user={user} /><StatusBadge status={user.status} /></div><div className="users-mobile-meta"><RoleBadge role={user.role} /><span>Último acesso: {formatLastAccess(user.lastAccess)}</span></div>{actions(user)}</article>)}</div>
      </>}
    </section>
    {inviteValues && <InviteUserDialog initial={inviteValues} busy={busyAction === 'invite'} onClose={() => setInviteValues(null)} onSubmit={submitInvite} />}
    {roleTarget && <EditRoleDialog user={roleTarget} busy={busyAction === `role:${roleTarget.id}`} onClose={() => setRoleTarget(null)} onSave={saveRole} />}
    {statusTarget && <ConfirmStatusDialog user={statusTarget} busy={busyAction === `status:${statusTarget.id}`} onClose={() => setStatusTarget(null)} onConfirm={() => void changeStatus()} />}
  </main>
}

function SummaryCard({ label, count, kind = '' }: { label: string; count: number; kind?: string }) {
  return <article className={`users-summary-card ${kind}`}><span>{label}</span><strong>{count}</strong></article>
}

function UserIdentity({ user }: { user: ManagedUser }) {
  const words = user.name.trim().split(/\s+/)
  const initials = `${words[0]?.[0] ?? ''}${words.length > 1 ? words.at(-1)?.[0] ?? '' : words[0]?.[1] ?? ''}`.toLocaleUpperCase('pt-BR')
  return <div className="users-identity"><span className="users-avatar">{initials}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div>
}

function RoleBadge({ role }: { role: UserRole }) {
  return <span className="users-role-badge">{role}</span>
}

function StatusBadge({ status }: { status: UserStatus }) {
  const className = status === 'Ativo' ? 'is-active' : status === 'Convite pendente' ? 'is-pending' : 'is-inactive'
  return <span className={`users-status-badge ${className}`}><i />{status}</span>
}

function useDismissDialog(onClose: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])
}

function InviteUserDialog({ initial, busy, onClose, onSubmit }: { initial: InviteValues; busy: boolean; onClose: () => void; onSubmit: (values: InviteValues) => void }) {
  const isReinvite = Boolean(initial.email)
  const [name, setName] = useState(initial.name)
  const [email, setEmail] = useState(initial.email)
  const [role, setRole] = useState<UserRole>(initial.role)
  const [error, setError] = useState('')
  useDismissDialog(onClose)

  function submit(event: FormEvent) {
    event.preventDefault()
    const normalizedName = name.trim()
    const normalizedEmail = email.trim()
    if (normalizedName.length < 2) { setError('Informe o nome completo.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) { setError('Informe um e-mail válido.'); return }
    setError('')
    onSubmit({ name: normalizedName, email: normalizedEmail, role })
  }

  return <div className="users-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="users-invite-modal" role="dialog" aria-modal="true" aria-labelledby="users-invite-title">
      <header><div><p className="users-eyebrow">ACESSO E SEGURANÇA</p><h2 id="users-invite-title">{isReinvite ? 'Gerar novo convite' : 'Novo usuário'}</h2></div><button className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}>×</button></header>
      <p>{isReinvite ? 'O link anterior deixa de valer. Um novo link de uso único será enviado para este endereço.' : 'O destinatário receberá um link de uso único para criar a senha e concluir o primeiro acesso com MFA.'}</p>
      <form onSubmit={submit}>
        <label>Nome completo<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={100} autoComplete="name" autoFocus disabled={busy} /></label>
        <label>E-mail corporativo<input type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} autoComplete="email" disabled={busy} /></label>
        <label>Perfil de acesso<select value={role} onChange={event => setRole(event.target.value as UserRole)} disabled={busy}><option>Usuário</option><option>Administrador</option></select></label>
        {role === 'Usuário' && <p className="users-role-note">O papel Usuário existe no RBAC atual, mas ainda não recebe acesso às áreas financeiras da aplicação.</p>}
        {error && <p className="users-form-error" role="alert">{error}</p>}
        <footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}><Icon name="share" size={15} />{busy ? 'Enviando…' : 'Enviar convite'}</button></footer>
      </form>
    </section>
  </div>
}

function EditRoleDialog({ user, busy, onClose, onSave }: { user: ManagedUser; busy: boolean; onClose: () => void; onSave: (role: UserRole) => void }) {
  const [role, setRole] = useState<UserRole>(user.role)
  useDismissDialog(onClose)
  return <div className="users-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}><section className="users-invite-modal" role="dialog" aria-modal="true" aria-labelledby="users-role-title"><header><div><p className="users-eyebrow">ACESSO E SEGURANÇA</p><h2 id="users-role-title">Editar perfil</h2></div><button className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}>×</button></header><p>{user.name} · {user.email}</p><form onSubmit={event => { event.preventDefault(); onSave(role) }}><label>Perfil de acesso<select value={role} onChange={event => setRole(event.target.value as UserRole)} disabled={busy}><option>Usuário</option><option>Administrador</option></select></label>{role === 'Usuário' && <p className="users-role-note">O papel Usuário existe no RBAC atual, mas ainda não recebe acesso às áreas financeiras da aplicação.</p>}<footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary-button" disabled={busy || role === user.role}>{busy ? 'Salvando…' : 'Salvar perfil'}</button></footer></form></section></div>
}

function ConfirmStatusDialog({ user, busy, onClose, onConfirm }: { user: ManagedUser; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const active = user.status === 'Inativo'
  useDismissDialog(onClose)
  return <div className="users-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}><section className="users-invite-modal" role="alertdialog" aria-modal="true" aria-labelledby="users-status-title"><header><div><p className="users-eyebrow">CONFIRMAR ALTERAÇÃO</p><h2 id="users-status-title">{active ? 'Ativar usuário' : 'Desativar usuário'}</h2></div><button className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}>×</button></header><p>{active ? `A conta de ${user.name} voltará a poder acessar o sistema, conforme o papel e as exigências de MFA.` : `A conta de ${user.name} perderá o acesso e as sessões ativas serão encerradas.`}</p><footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="primary-button" disabled={busy} onClick={onConfirm}>{busy ? 'Salvando…' : active ? 'Confirmar ativação' : 'Confirmar desativação'}</button></footer></section></div>
}
