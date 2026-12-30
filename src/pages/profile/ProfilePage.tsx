import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import type { UserProfile } from '../../types'
import { Icon } from '../../components/ui/Icon'
import { UserAvatar } from '../../components/ui/UserAvatar'
import { authClient } from '../../auth/authClient'
import { passwordPolicyError } from '../../auth/passwordPolicy'

type ProfilePageProps = {
  profile: UserProfile
  onSave: (profile: UserProfile) => void
  onLogout: () => Promise<void>
}

const maxPhotoSize = 2 * 1024 * 1024

export function ProfilePage({ profile, onSave, onLogout }: ProfilePageProps) {
  const [name, setName] = useState(profile.name)
  const [email, setEmail] = useState(profile.email)
  const [photo, setPhoto] = useState(profile.photo)
  const [error, setError] = useState('')
  const [passwordModal, setPasswordModal] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setError('Selecione um arquivo de imagem.')
      return
    }

    if (file.size > maxPhotoSize) {
      setError('A foto deve ter no máximo 2 MB.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhoto(reader.result)
        setError('')
      }
    }
    reader.onerror = () => setError('Não foi possível carregar a foto. Tente outro arquivo.')
    reader.readAsDataURL(file)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({ name: name.trim(), email: email.trim(), photo })
  }

  return (
    <main className="profile-page">
      <form className="profile-card" onSubmit={handleSubmit}>
        <div className="profile-card-heading">
          <div>
            <p className="profile-eyebrow">CONTA</p>
            <h2>Meu perfil</h2>
            <p>Atualize suas informações e a foto exibida na sua conta.</p>
          </div>
        </div>

        <section className="profile-photo-section" aria-labelledby="profile-photo-title">
          <UserAvatar name={name} photo={photo} className="profile-avatar" />
          <div className="profile-photo-copy">
            <h3 id="profile-photo-title">Foto de perfil</h3>
            <p>JPG, PNG ou WebP. Tamanho máximo de 2 MB.</p>
            <div className="profile-photo-actions">
              <button type="button" className="secondary-button" onClick={() => fileInputRef.current?.click()}>
                <Icon name="edit" size={15} />
                Alterar foto
              </button>
              {photo && <button type="button" className="profile-remove-photo" onClick={() => { setPhoto(null); setError('') }}>Remover</button>}
            </div>
            <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} aria-label="Selecionar foto de perfil" />
          </div>
        </section>

        <section className="profile-fields" aria-label="Informações pessoais">
          <label className="form-field">
            <span>Nome completo</span>
            <input required maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="form-field">
            <span>E-mail</span>
            <input required type="email" maxLength={120} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
        </section>

        <section className="profile-password-section">
          <div><h3>Senha e acesso</h3><p>Atualize sua senha ou solicite um link de recuperação por e-mail.</p></div>
          <button type="button" className="secondary-button" onClick={() => setPasswordModal(true)}>Alterar senha</button>
        </section>

        {error && <p className="profile-error" role="alert">{error}</p>}

        <footer className="profile-footer">
          <span>As alterações são salvas neste navegador.</span>
          <button type="submit" className="primary-button"><Icon name="check" size={15} />Salvar alterações</button>
        </footer>
      </form>
      {passwordModal && <PasswordChangeModal email={profile.email} onClose={() => setPasswordModal(false)} onLogout={onLogout} />}
    </main>
  )
}

function PasswordChangeModal({ email, onClose, onLogout }: { email: string; onClose: () => void; onLogout: () => Promise<void> }) {
  const [step, setStep] = useState<'current' | 'new' | 'recovery'>('current')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function confirmCurrent(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const response = await fetch('/api/auth/verify-password', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: currentPassword }),
      })
      if (!response.ok) { setError('A senha atual não confere.'); return }
      setStep('new')
    } catch { setError('Não foi possível confirmar sua senha atual.') }
    finally { setBusy(false) }
  }

  async function saveNewPassword(event: FormEvent) {
    event.preventDefault(); setError('')
    const policyError = passwordPolicyError(newPassword)
    if (policyError) { setError(policyError); return }
    if (newPassword !== confirmPassword) { setError('A confirmação da nova senha não confere.'); return }
    if (newPassword === currentPassword) { setError('A nova senha precisa ser diferente da senha atual.'); return }
    setBusy(true)
    try {
      const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
      if (result.error) { setError('Não foi possível alterar a senha. Confira a senha atual e tente novamente.'); return }
      await onLogout()
      window.location.assign('/')
    } catch { setError('Não foi possível alterar a senha. Tente novamente.') }
    finally { setBusy(false) }
  }

  async function requestRecovery() {
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` })
      if (result.error) setError('Não foi possível solicitar a recuperação. Tente novamente.')
      else { setStep('recovery'); setNotice('Se o endereço estiver cadastrado, enviaremos um link para redefinir a senha.') }
    } catch { setError('Não foi possível solicitar a recuperação. Tente novamente.') }
    finally { setBusy(false) }
  }

  return <div className="profile-password-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="profile-password-modal" role="dialog" aria-modal="true" aria-labelledby="password-modal-title"><header><div><p className="profile-eyebrow">SEGURANÇA</p><h2 id="password-modal-title">{step === 'recovery' ? 'Recuperar senha' : 'Alterar senha'}</h2></div><button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}>×</button></header>{step === 'current' && <form className="profile-password-form" onSubmit={confirmCurrent}><p>Confirme sua senha atual para continuar.</p><label className="form-field"><span>Senha atual</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required autoFocus /></label>{error && <p className="profile-error" role="alert">{error}</p>}<button type="submit" className="primary-button" disabled={busy}>{busy ? 'Confirmando…' : 'Confirmar senha'}</button><button type="button" className="profile-password-link" onClick={() => { setStep('recovery'); void requestRecovery() }}>Não lembro minha senha. Enviar recuperação por e-mail</button></form>}{step === 'new' && <form className="profile-password-form" onSubmit={saveNewPassword}><p>Use ao menos 8 caracteres com letras, números e símbolos. A nova senha não pode repetir a atual.</p><label className="form-field"><span>Nova senha</span><input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required autoFocus /></label><label className="form-field"><span>Confirme a nova senha</span><input type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required /></label>{error && <p className="profile-error" role="alert">{error}</p>}<button type="submit" className="primary-button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar nova senha e sair'}</button><button type="button" className="secondary-button" onClick={() => { setStep('current'); setError('') }}>Voltar</button></form>}{step === 'recovery' && <div className="profile-password-form"><p>{notice || 'Enviando o link de recuperação…'}</p>{error && <p className="profile-error" role="alert">{error}</p>}<button type="button" className="secondary-button" onClick={onClose}>Fechar</button></div>}</section></div>
}
