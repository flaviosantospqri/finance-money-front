import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Icon } from '../../components/ui/Icon'
import './rbac.css'

type Permission = { id: string; module: string; moduleLabel: string; action: string; label: string; description: string; sensitive?: boolean }
type Role = { id: string; name: string; description: string; isSystem: boolean; permissionIds: string[]; userCount: number }

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'include', ...init, headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } })
  const result = await response.json().catch(() => null) as { message?: string | string[] } | null
  if (!response.ok) throw new Error(Array.isArray(result?.message) ? result.message.join(' ') : result?.message || 'Não foi possível concluir a operação.')
  return result as T
}

export function RbacPage({ canManage }: { canManage: boolean }) {
  const [catalog, setCatalog] = useState<Permission[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [activeId, setActiveId] = useState('admin')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [expanded, setExpanded] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const active = roles.find(role => role.id === activeId)
  const groups = useMemo(() => catalog.reduce<Record<string, Permission[]>>((acc, permission) => { (acc[permission.moduleLabel] ??= []).push(permission); return acc }, {}), [catalog])

  async function load(selectId = activeId) {
    setLoading(true); setError('')
    try {
      const [nextCatalog, nextRoles] = await Promise.all([request<Permission[]>('/api/rbac/permissions'), request<Role[]>('/api/rbac/roles')])
      setCatalog(nextCatalog); setRoles(nextRoles)
      const role = nextRoles.find(item => item.id === selectId) ?? nextRoles[0]
      if (role) { setActiveId(role.id); setName(role.name); setDescription(role.description); setSelected(role.permissionIds) }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Falha ao carregar perfis.') }
    finally { setLoading(false) }
  }
  // Loading is an external synchronization; the async response owns the state transition.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { void load() }, [])

  function selectRole(role: Role) { setActiveId(role.id); setName(role.name); setDescription(role.description); setSelected(role.permissionIds) }
  function startNew() { setActiveId(''); setName(''); setDescription(''); setSelected([]) }
  function toggle(id: string) { setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]) }
  function toggleGroup(group: Permission[]) {
    const ids = group.map(permission => permission.id)
    setSelected(current => ids.every(id => current.includes(id)) ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])])
  }
  async function save() {
    if (!name.trim()) { setError('Informe o nome do perfil.'); return }
    setSaving(true); setError('')
    try {
      const payload = JSON.stringify({ name: name.trim(), description: description.trim(), permissions: selected })
      let selectedId = activeId
      if (activeId) await request(`/api/rbac/roles/${encodeURIComponent(activeId)}`, { method: 'PUT', body: payload })
      else { const created = await request<{ id: string }>('/api/rbac/roles', { method: 'POST', body: payload }); selectedId = created.id; setActiveId(created.id) }
      await load(selectedId); toast.success('Perfil salvo com sucesso.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o perfil.') }
    finally { setSaving(false) }
  }
  async function remove() {
    if (!active || active.isSystem || active.userCount > 0 || !window.confirm(`Excluir o perfil “${active.name}”?`)) return
    setSaving(true)
    try { await request(`/api/rbac/roles/${encodeURIComponent(active.id)}`, { method: 'DELETE' }); toast.success('Perfil excluído.'); await load() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível excluir o perfil.') }
    finally { setSaving(false) }
  }

  return <main className="page-content rbac-page">
    <header className="rbac-heading"><div><span className="rbac-eyebrow">ACESSO E SEGURANÇA</span><h1>Perfis de acesso</h1><p>Configure o que cada perfil pode consultar e executar no sistema.</p></div>{canManage && <button className="primary-button" onClick={startNew} disabled={loading}><Icon name="plus" size={16}/>Novo perfil</button>}</header>
    {error && <p className="rbac-error" role="alert">{error}</p>}
    {loading ? <section className="panel rbac-loading" role="status">Carregando perfis e permissões…</section> : <div className="rbac-layout">
      <aside className="panel rbac-role-panel"><div className="rbac-panel-heading"><div><h2>Perfis</h2><p>{roles.length} perfis disponíveis</p></div></div><div className="rbac-role-list">
        {roles.map(role => <button key={role.id} className={`rbac-role-card ${activeId === role.id ? 'is-active' : ''}`} onClick={() => selectRole(role)}><span className="rbac-role-card-icon"><Icon name={role.isSystem ? 'lock' : 'users'} size={17}/></span><span className="rbac-role-card-copy"><strong>{role.name}</strong><small>{role.isSystem ? 'Perfil padrão' : 'Perfil personalizado'}</small><small>{role.permissionIds.length} permissões · {role.userCount} usuários</small></span><Icon name="chevron-right" size={15}/></button>)}
        {activeId === '' && <div className="rbac-new-note">Novo perfil em edição</div>}
      </div></aside>
      <section className="panel rbac-editor"><header className="rbac-editor-heading"><div><span className="rbac-eyebrow">{active?.isSystem ? 'PERFIL PADRÃO' : activeId ? 'PERFIL PERSONALIZADO' : 'NOVO PERFIL'}</span><h2>{activeId && active ? active.name : 'Configurar perfil'}</h2><p>As alterações passam a valer nas próximas operações protegidas.</p></div><div className="rbac-editor-stats"><strong>{selected.length}</strong><small>permissões selecionadas</small></div></header>
        <div className="rbac-meta-fields"><label>Nome do perfil<input value={name} onChange={event => setName(event.target.value)} maxLength={80} disabled={active?.isSystem}/></label><label>Descrição<input value={description} onChange={event => setDescription(event.target.value)} maxLength={240} disabled={active?.isSystem}/></label></div>
        {active?.id === 'admin' && <div className="rbac-system-note"><Icon name="lock" size={16}/> O perfil Administrador é protegido e mantém o acesso administrativo completo.</div>}
        <div className="rbac-permission-heading"><div><h3>Permissões por módulo</h3><p>Marque apenas as operações necessárias para este perfil.</p></div><span>{Object.keys(groups).length} módulos</span></div>
        <div className="rbac-module-list">{Object.entries(groups).map(([module, permissions]) => {
          const open = expanded.includes(module)
          const count = permissions.filter(permission => selected.includes(permission.id)).length
          const locked = active?.id === 'admin' || !canManage
          return <section className="rbac-module" key={module}><header><button type="button" className="rbac-module-toggle" aria-expanded={open} onClick={() => setExpanded(current => open ? current.filter(item => item !== module) : [...current, module])}><Icon name={open ? 'chevron' : 'chevron-right'} size={15}/><span><strong>{module}</strong><small>{count} de {permissions.length} permissões</small></span></button><button type="button" className="rbac-module-select" disabled={locked} onClick={() => toggleGroup(permissions)}>{count === permissions.length ? 'Desmarcar módulo' : 'Selecionar módulo'}</button></header>
            {open && <div className="rbac-permission-grid">{permissions.map(permission => <label className={`rbac-permission ${permission.sensitive ? 'is-sensitive' : ''}`} key={permission.id}><input type="checkbox" checked={selected.includes(permission.id)} disabled={locked} onChange={() => toggle(permission.id)}/><span><strong>{permission.label}{permission.sensitive && <em>Administrativa</em>}</strong><small>{permission.description}</small></span></label>)}</div>}
          </section>
        })}</div>
        {canManage && <footer className="rbac-editor-footer"><div>{active && !active.isSystem && <button className="users-danger-link" disabled={saving || active.userCount > 0} title={active.userCount ? 'Remova os usuários deste perfil antes de excluí-lo.' : undefined} onClick={() => void remove()}><Icon name="trash" size={15}/>Excluir perfil</button>}</div><div><button className="secondary-button" disabled={saving} onClick={() => active ? selectRole(active) : startNew()}>Descartar</button><button className="primary-button" disabled={saving || active?.isSystem} onClick={() => void save()}><Icon name="check" size={15}/>{saving ? 'Salvando…' : 'Salvar perfil'}</button></div></footer>}
      </section>
    </div>}
  </main>
}
