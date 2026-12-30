import { useCallback, useEffect, useMemo, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { toast } from 'sonner'
import { Icon } from '../../components/ui/Icon'

type UserRole = string
type RoleOption = { id: string; name: string; isSystem: boolean }
type UserStatus = 'Ativo' | 'Inativo' | 'Convite pendente' | 'Convite expirado' | 'Convite não enviado'
type ManagedUser = { id: string; name: string; email: string; role: string; roleId: string; status: UserStatus; lastAccess: string | null }
type InviteValues = { name: string; email: string; role: UserRole }
type EditValues = { name: string; email: string; role: UserRole }
type StatusChange = { user: ManagedUser; active: boolean }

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
  const result = await response.json().catch(() => null) as { users?: ManagedUser[]; message?: string | string[]; pending?: boolean } | null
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

export function UsersPage({ currentUserId, canManage }: { currentUserId: string; canManage: boolean }) {
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [roles, setRoles] = useState<RoleOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [inviteValues, setInviteValues] = useState<InviteValues | null>(null)
  const [editTarget, setEditTarget] = useState<ManagedUser | null>(null)
  const [statusTarget, setStatusTarget] = useState<StatusChange | null>(null)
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
    if (canManage) fetch('/api/users/roles', { credentials: 'include', signal: controller.signal }).then(response => { if (!response.ok) throw new Error('Não foi possível carregar perfis.'); return response.json() as Promise<RoleOption[]> }).then(setRoles).catch(() => undefined)
    fetchUsers(controller.signal)
      .then(data => { setUsers(data); setError('') })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Falha ao carregar usuários.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [canManage])

  const filtered = useMemo(() => users.filter(user => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    return (!query || user.name.toLocaleLowerCase('pt-BR').includes(query) || user.email.toLocaleLowerCase('pt-BR').includes(query))
      && (role === 'all' || user.roleId === role)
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
        method: 'POST', body: JSON.stringify(values),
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

  async function saveProfile(values: EditValues) {
    if (!editTarget) return
    setBusyAction(`profile:${editTarget.id}`)
    try {
      await apiRequest(`/api/users/${encodeURIComponent(editTarget.id)}/profile`, {
        method: 'PATCH', body: JSON.stringify({ name: values.name, role: values.role }),
      })
      const emailChanged = values.email.trim().toLowerCase() !== editTarget.email.toLowerCase()
      let emailChangePending = false
      if (emailChanged) {
        const result = await apiRequest(`/api/users/${encodeURIComponent(editTarget.id)}/email-change`, {
          method: 'POST', body: JSON.stringify({ email: values.email.trim() }),
        })
        emailChangePending = result?.pending === true
      }
      await loadUsers()
      setEditTarget(null)
      toast.success(emailChangePending
        ? 'Alterações salvas. Enviamos uma confirmação para o novo e-mail; ele só muda depois da verificação.'
        : 'Dados do usuário atualizados.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Não foi possível salvar os dados do usuário.')
    } finally {
      setBusyAction('')
    }
  }

  async function changeStatus() {
    if (!statusTarget) return
    const { user, active } = statusTarget
    setBusyAction(`status:${user.id}`)
    try {
      await apiRequest(`/api/users/${encodeURIComponent(user.id)}/status`, {
        method: 'PATCH', body: JSON.stringify({ active }),
      })
      await loadUsers()
      setStatusTarget(null)
      setEditTarget(null)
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
        <button className="users-row-action" onClick={() => setEditTarget(user)}>Editar</button>
      </div>
    }
    if (user.status === 'Convite expirado' || user.status === 'Convite não enviado') {
      return <div className="users-row-actions">
        <button className="users-row-action" onClick={() => setInviteValues({ name: user.name, email: user.email, role: user.roleId })}>Enviar novo convite</button>
        <button className="users-row-action" onClick={() => setEditTarget(user)}>Editar</button>
      </div>
    }
    return <div className="users-row-actions">
      <button className="users-row-action" onClick={() => setEditTarget(user)}>Editar</button>
      <button className={`users-row-action ${user.status === 'Inativo' ? 'is-positive' : 'is-muted'}`} onClick={() => setStatusTarget({ user, active: user.status === 'Inativo' })}>
        {user.status === 'Inativo' ? 'Ativar' : 'Desativar'}
      </button>
    </div>
  }

  return <main className="users-page">
    {canManage && <div className="users-toolbar"><button className="primary-button" onClick={() => setInviteValues({ name: '', email: '', role: roles.find(item => item.id !== 'admin')?.id ?? 'user' })}><Icon name="plus" size={16} />Novo usuário</button></div>}
    <section className="users-summary" aria-label="Resumo de usuários">
      <SummaryCard label="Total de usuários" count={counts.total} />
      <SummaryCard label="Ativos" count={counts.active} kind="active" />
      <SummaryCard label="Convites pendentes" count={counts.pending} kind="pending" />
      <SummaryCard label="Inativos" count={counts.inactive} kind="inactive" />
    </section>
    <section className="users-panel">
      <div className="users-filter-bar">
        <label className="users-search"><span>Buscar usuário</span><div><Icon name="search" size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar por nome ou e-mail" /></div></label>
        <label>Perfil<select value={role} onChange={event => setRole(event.target.value)}><option value="all">Todos os perfis</option>{roles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="all">Todos os status</option><option>Ativo</option><option>Convite pendente</option><option>Convite expirado</option><option>Convite não enviado</option><option>Inativo</option></select></label>
      </div>
      <div className="users-results-count">Exibindo {filtered.length} {filtered.length === 1 ? 'usuário' : 'usuários'}</div>
      {loading ? <div className="users-state" role="status">Carregando usuários…</div> : error ? <div className="users-state users-state-error" role="alert">{error}<button className="secondary-button" onClick={() => { setLoading(true); setError(''); void loadUsers() }}>Tentar novamente</button></div> : filtered.length === 0 ? <div className="users-state"><strong>Nenhum usuário encontrado</strong><span>Revise os filtros ou limpe a busca.</span><button className="secondary-button" onClick={clearFilters}>Limpar filtros</button></div> : <>
        <div className="users-table-wrap"><table className="users-table"><thead><tr><th>Usuário</th><th>Perfil</th><th>Status</th><th>Último acesso</th>{canManage && <th>Ações</th>}</tr></thead><tbody>{filtered.map(user => <tr key={user.id}><td><UserIdentity user={user} /></td><td><RoleBadge role={user.role} /></td><td><StatusBadge status={user.status} /></td><td>{formatLastAccess(user.lastAccess)}</td>{canManage && <td>{actions(user)}</td>}</tr>)}</tbody></table></div>
        <div className="users-mobile-list">{filtered.map(user => <article className="users-mobile-card" key={user.id}><div className="users-mobile-top"><UserIdentity user={user} /><StatusBadge status={user.status} /></div><div className="users-mobile-meta"><RoleBadge role={user.role} /><span>Último acesso: {formatLastAccess(user.lastAccess)}</span></div>{canManage && actions(user)}</article>)}</div>
      </>}
    </section>
    {inviteValues && <InviteUserDialog initial={inviteValues} roles={roles} busy={busyAction === 'invite'} onClose={() => setInviteValues(null)} onSubmit={submitInvite} />}
    {editTarget && <EditUserDialog user={editTarget} roles={roles} busy={busyAction === `profile:${editTarget.id}`} onClose={() => setEditTarget(null)} onSave={saveProfile} onStatusChange={active => setStatusTarget({ user: editTarget, active })} />}
    {statusTarget && <ConfirmStatusDialog user={statusTarget.user} active={statusTarget.active} busy={busyAction === `status:${statusTarget.user.id}`} onClose={() => setStatusTarget(null)} onConfirm={() => void changeStatus()} />}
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

function useDismissDialog(onClose: () => void, blocked = false) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !blocked) onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [blocked, onClose])
}

function trapDialogTab(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') return
  const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'))
    .filter(element => element.offsetParent !== null)
  if (focusable.length === 0) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

function InviteUserDialog({ initial, roles, busy, onClose, onSubmit }: { initial: InviteValues; roles: RoleOption[]; busy: boolean; onClose: () => void; onSubmit: (values: InviteValues) => void }) {
  const isReinvite = Boolean(initial.email)
  const [name, setName] = useState(initial.name)
  const [email, setEmail] = useState(initial.email)
  const [role, setRole] = useState<UserRole>(initial.role)
  const [error, setError] = useState('')
  useDismissDialog(onClose, busy)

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
    <section className="users-invite-modal" role="dialog" aria-modal="true" aria-labelledby="users-invite-title" onKeyDown={trapDialogTab}>
      <header><div><p className="users-eyebrow">ACESSO E SEGURANÇA</p><h2 id="users-invite-title">{isReinvite ? 'Gerar novo convite' : 'Novo usuário'}</h2></div><button className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}>×</button></header>
      <p>{isReinvite ? 'O link anterior deixa de valer. Um novo link de uso único será enviado para este endereço.' : 'O destinatário receberá um link de uso único para criar a senha e concluir o primeiro acesso com MFA.'}</p>
      <form onSubmit={submit}>
        <label>Nome completo<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={100} autoComplete="name" autoFocus disabled={busy} /></label>
        <label>E-mail corporativo<input type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} autoComplete="email" disabled={busy} /></label>
        <label>Perfil de acesso<select value={role} onChange={event => setRole(event.target.value)} disabled={busy}>{roles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {error && <p className="users-form-error" role="alert">{error}</p>}
        <footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}><Icon name="share" size={15} />{busy ? 'Enviando…' : 'Enviar convite'}</button></footer>
      </form>
    </section>
  </div>
}

function EditUserDialog({ user, roles, busy, onClose, onSave, onStatusChange }: { user: ManagedUser; roles: RoleOption[]; busy: boolean; onClose: () => void; onSave: (values: EditValues) => void; onStatusChange: (active: boolean) => void }) {
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [role, setRole] = useState<UserRole>(user.roleId)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(user.status === 'Inativo' ? 'inactive' : user.status === 'Ativo' ? 'active' : 'pending')
  useDismissDialog(onClose, busy)
  const initials = name.trim().split(/\s+/).filter(Boolean).length > 1
    ? name.trim().split(/\s+/).filter(Boolean).map(part => part[0]).filter((_, index, parts) => index === 0 || index === parts.length - 1).join('').toLocaleUpperCase('pt-BR')
    : name.trim().slice(0, 2).toLocaleUpperCase('pt-BR') || 'US'
  const editableStatus = user.status === 'Ativo' || user.status === 'Inativo'
  const normalizedEmail = email.trim().toLowerCase()
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  const changed = name.trim() !== user.name || role !== user.roleId || normalizedEmail !== user.email.toLowerCase()
  return <div className="users-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="users-invite-modal" role="dialog" aria-modal="true" aria-labelledby="users-edit-title" onKeyDown={trapDialogTab}>
      <header>
        <div className="users-edit-heading"><span className="users-avatar">{initials}</span><div><p className="users-eyebrow">ACESSO E SEGURANÇA</p><h2 id="users-edit-title">Editar usuário</h2><p className="users-dialog-subtitle">Último acesso: {formatLastAccess(user.lastAccess)}</p></div></div>
        <button className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}>×</button>
      </header>
      <form onSubmit={event => { event.preventDefault(); if (name.trim().length < 2) { setError('Informe o nome completo do usuário.'); return } if (!emailValid) { setError('Informe um e-mail válido.'); return } setError(''); onSave({ name: name.trim(), email: normalizedEmail, role }) }}>
        <label>Nome completo<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={100} autoComplete="name" autoFocus disabled={busy} /></label>
        <label>E-mail corporativo<input type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} autoComplete="email" disabled={busy} aria-describedby="users-email-help" /><small id="users-email-help">O novo endereço só será usado para login depois da confirmação enviada para ele.</small></label>
        <div className="users-edit-grid">
          <div className="users-edit-field">
            <label htmlFor="users-edit-role">Perfil de acesso</label>
            <select id="users-edit-role" value={role} onChange={event => setRole(event.target.value)} disabled={busy}>{roles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          </div>
          <div className="users-edit-field">
            <div className="users-field-label-row"><label htmlFor="users-edit-status">Status da conta</label>{!editableStatus && <span className="users-tooltip-host"><button className="users-tooltip-trigger" type="button" aria-label="Por que este status não pode ser alterado?" aria-describedby="users-status-tooltip">i</button><span className="users-tooltip" id="users-status-tooltip" role="tooltip">Convites ainda não concluídos não podem ser ativados ou desativados por aqui.</span></span>}</div>
            <select id="users-edit-status" value={status} disabled={!editableStatus || busy} onChange={event => { const next = event.target.value; setStatus(next); onStatusChange(next === 'active') }}><option value="active">Ativo</option><option value="inactive">Inativo</option>{!editableStatus && <option value="pending">{user.status}</option>}</select>
          </div>
        </div>
        {error && <p className="users-form-error" role="alert">{error}</p>}
        <footer><button type="button" className="users-danger-link" disabled={busy || !editableStatus || user.status === 'Inativo'} onClick={() => onStatusChange(false)}><Icon name="lock-x" size={16} />Desativar usuário</button><div><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary-button" disabled={busy || !changed}><Icon name="check" size={15} />{busy ? 'Salvando…' : 'Salvar alterações'}</button></div></footer>
      </form>
    </section>
  </div>
}

function ConfirmStatusDialog({ user, active, busy, onClose, onConfirm }: { user: ManagedUser; active: boolean; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  useDismissDialog(onClose, busy)
  return <div className="users-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}><section className="users-invite-modal users-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="users-status-title" onKeyDown={trapDialogTab}><header><div className="users-edit-heading"><span className={`users-confirm-icon ${active ? 'is-positive' : ''}`}><Icon name={active ? 'check' : 'lock-x'} size={20} /></span><div><h2 id="users-status-title">{active ? 'Reativar usuário?' : 'Desativar usuário?'}</h2><p className="users-dialog-subtitle">{active ? 'Confirme a reativação desta conta.' : 'Confirme a suspensão de acesso desta conta.'}</p></div></div><button className="icon-button" aria-label="Fechar modal" disabled={busy} onClick={onClose}>×</button></header><div className="users-confirm-user"><span className="users-avatar">{user.name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('pt-BR')}</span><span><strong>{user.name}</strong><small>{user.email}</small></span><span className="users-role-badge">{user.role}</span></div><p>{active ? 'O usuário poderá entrar novamente, conforme o perfil de acesso e os requisitos de MFA.' : 'O usuário perderá o acesso imediato ao Fllatech Finance. Lançamentos, fechamentos e relatórios serão preservados, e a conta poderá ser reativada depois.'}</p><footer><button type="button" className="secondary-button" autoFocus disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className={active ? 'primary-button' : 'users-danger-button'} disabled={busy} onClick={onConfirm}><Icon name={active ? 'check' : 'lock-x'} size={16} />{busy ? 'Processando…' : active ? 'Reativar usuário' : 'Desativar usuário'}</button></footer></section></div>
}
