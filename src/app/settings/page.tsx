'use client'
import { useState, useEffect, useRef, useId, useCallback } from 'react'
import { signOut, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import ClientHeader from '@/components/ClientHeader'
import PageHeader from '@/components/ui/PageHeader'
import SectionHeader from '@/components/ui/SectionHeader'
import BlockedAccounts from '@/components/BlockedAccounts'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import FieldLabel, { FieldCaption } from '@/components/ui/FieldLabel'
import { PasswordInput, FieldError, FieldHint, FieldInput, FieldTextarea, fieldClass } from '@/components/ui/Field'
import Button, { buttonClass } from '@/components/ui/Button'
import TextLink from '@/components/ui/TextLink'
import Alert from '@/components/ui/Alert'
import SectionError from '@/components/ui/SectionError'
import { touchHeight, touchLink } from '@/components/ui/touch'
import { MIN_PASSWORD_LENGTH, passwordProblem } from '@/lib/password'
import { IMAGE_FILE_ACCEPT, VALIDATION_LIMITS } from '@/lib/validation'
import { createPreviewUrl } from '@/lib/previewImage'
import { loginHrefHere } from '@/lib/loginHref'
import Avatar from '@/components/ui/Avatar'
import { SettingsSkeleton, PageSkeleton } from '@/components/ui/Skeleton'
import PageShell from '@/components/PageShell'
import PageMain from '@/components/PageMain'
import { useLeaveGuard } from '@/components/useLeaveGuard'
import ChangeEmailDialog from './ChangeEmailDialog'
import DeleteAccount from './DeleteAccount'

const OFFLINE = 'Could not reach the server. Nothing has been changed.'

/** sanitizeHandle's limit in lib/validation. */
const HANDLE_MAX = 30

type Profile = { name: string; bio: string; website: string; instagram: string; twitter: string }
type ProfileField = keyof Profile | 'avatar'
type PasswordField = 'currentPassword' | 'newPassword' | 'confirm'

const EMPTY: Profile = { name: '', bio: '', website: '', instagram: '', twitter: '' }

export default function SettingsPage() {
  // One prefix for the page's field ids, so every label points at its own
  // control and nothing collides if this ever renders twice.
  const fid = useId()
  const { status, update } = useSession()
  const router = useRouter()
  const { toast } = useToast()

  const [profile, setProfile] = useState<Profile>(EMPTY)
  // What the server holds, to tell whether anything changed.
  const [saved, setSaved] = useState<Profile>(EMPTY)
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [changingEmail, setChangingEmail] = useState(false)
  // Where a confirmation link was last sent from this page, so the field can
  // say why the address shown has not changed yet.
  const [emailSentTo, setEmailSentTo] = useState('')
  // Set once the account is deleted: the session ending is then expected,
  // and must not send the browser to the sign-in page.
  const accountDeleted = useRef(false)
  const [storedAvatar, setStoredAvatar] = useState<string | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [avatarRemoved, setAvatarRemoved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [profileErrors, setProfileErrors] = useState<Partial<Record<ProfileField, string>>>({})
  const [profileFormError, setProfileFormError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordErrors, setPasswordErrors] = useState<Partial<Record<PasswordField, string>>>({})
  const [passwordFormError, setPasswordFormError] = useState('')

  // Unchecked, a failed load handed `{ error: '…' }` to this and every field
  // fell back to '', a form indistinguishable from an empty profile that a
  // Save would then have written over the real one.
  const load = useCallback(() => {
    let canceled = false
    fetch('/api/user')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(user => {
        if (canceled) return
        const next: Profile = {
          name: user.name || '',
          bio: user.bio || '',
          website: user.website || '',
          instagram: user.instagram || '',
          twitter: user.twitter || '',
        }
        setProfile(next)
        setSaved(next)
        setEmail(user.email || '')
        setStoredAvatar(user.avatar || null)
        setUsername(user.username || '')
        setIsAdmin(user.isAdmin === true)
        setLoaded(true)
      })
      .catch(() => { if (!canceled) setLoadFailed(true) })
    return () => { canceled = true }
  }, [])

  useEffect(() => {
    if (status !== 'authenticated') return
    return load()
  }, [status, load])

  /**
   * The preview is an object URL, which holds the file in memory until it is
   * released. Choosing a different picture, or leaving the page, leaked the
   * previous one.
   */
  const previewUrl = useRef<string | null>(null)
  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
  }, [])

  // A navigation belongs in an effect, not the render body.
  useEffect(() => {
    if (status === 'unauthenticated' && !accountDeleted.current) router.replace(loginHrefHere())
  }, [status, router])

  const dirty = loaded && (
    avatarFile !== null || avatarRemoved ||
    (Object.keys(profile) as (keyof Profile)[]).some(k => profile[k] !== saved[k])
  )
  const leaveGuard = useLeaveGuard(dirty)

  // The skeleton stays until the profile is here: the form with empty,
  // disabled fields looked like a profile with nothing in it.
  if (status !== 'authenticated' || (!loaded && !loadFailed)) return (
    <PageSkeleton header={<ClientHeader />}><SettingsSkeleton /></PageSkeleton>
  )

  if (loadFailed) return (
    <PageShell header={<ClientHeader />}>
      <PageMain width="form">
        <PageHeader title="Settings" />
        {/* In place of the form: a Save over fields that were never filled
            would overwrite a profile with blanks. */}
        <SectionError
          message="Your settings could not be loaded. Nothing has been changed."
          onRetry={() => { setLoadFailed(false); load() }}
          className="py-12"
        />
      </PageMain>
    </PageShell>
  )

  const setField = (field: keyof Profile, value: string) => {
    setProfile(p => ({ ...p, [field]: value }))
    setProfileErrors(e => ({ ...e, [field]: undefined }))
  }

  const avatar = avatarRemoved ? null : avatarPreview ?? storedAvatar

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setProfileErrors(er => ({ ...er, avatar: undefined }))
    // Refused here rather than after the whole file has gone up.
    if (file.size > VALIDATION_LIMITS.MAX_IMAGE_SIZE_MB * 1024 * 1024) {
      setProfileErrors(er => ({ ...er, avatar: `Choose an image under ${VALIDATION_LIMITS.MAX_IMAGE_SIZE_MB}MB.` }))
      return
    }
    // The upload page's preview, which converts HEIC.
    let url: string
    try {
      url = await createPreviewUrl(file)
    } catch {
      setProfileErrors(er => ({ ...er, avatar: 'Could not read that image. Try a JPEG or PNG.' }))
      return
    }
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = url
    setAvatarFile(file)
    setAvatarPreview(url)
    setAvatarRemoved(false)
  }

  const removeAvatar = () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setAvatarFile(null)
    setAvatarPreview(null)
    // Only a stored picture needs a save to remove; a chosen one just goes.
    setAvatarRemoved(storedAvatar !== null)
    setProfileErrors(er => ({ ...er, avatar: undefined }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setProfileErrors({})
    setProfileFormError('')
    // Left undefined unless the picture changed, and then omitted from the
    // body so the server leaves the stored one alone. Null removes it.
    let avatarPath: string | null | undefined = avatarRemoved ? null : undefined
    try {
      if (avatarFile) {
        const formData = new FormData()
        formData.append('file', avatarFile)
        const uploadRes = await fetch('/api/avatar', { method: 'POST', body: formData })
        // Stopping here keeps the rest of the form as typed.
        if (!uploadRes.ok) {
          setProfileErrors({ avatar: await apiErrorMessage(uploadRes, 'Could not upload that image') })
          setSaving(false)
          return
        }
        avatarPath = (await uploadRes.json()).path
      }

      const res = await fetch('/api/user', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...profile, ...(avatarPath === undefined ? {} : { avatar: avatarPath }) }),
      })
      if (!res.ok) {
        const data = await res.clone().json().catch(() => null)
        const message = await apiErrorMessage(res, 'Could not save your settings')
        const field = data?.field as ProfileField | undefined
        if (field && field in EMPTY) {
          setProfileErrors({ [field]: message })
          document.getElementById(`${fid}-${field}`)?.focus()
        } else {
          setProfileFormError(message)
        }
        setSaving(false)
        return
      }
      // The server tidies what it stores (a website gains its https://), so
      // the form shows what was kept.
      const { user } = await res.json().catch(() => ({ user: null }))
      const next: Profile = user
        ? { name: user.name || '', bio: user.bio || '', website: user.website || '', instagram: user.instagram || '', twitter: user.twitter || '' }
        : profile
      setProfile(next)
      setSaved(next)
      if (avatarPath !== undefined) setStoredAvatar(avatarPath)
      setAvatarFile(null)
      setAvatarPreview(null)
      setAvatarRemoved(false)
      await update({ name: next.name, ...(avatarPath === undefined ? {} : { avatar: avatarPath }) })
      router.refresh()
      toast('Settings saved', 'success')
    } catch {
      // Covers the avatar upload as well.
      setProfileFormError(OFFLINE)
    }
    setSaving(false)
  }

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    // The shared rule, which knows the 72-byte bcrypt ceiling.
    const problem = passwordProblem(newPassword)
    const found: Partial<Record<PasswordField, string>> = {
      currentPassword: currentPassword ? undefined : 'Enter your current password',
      newPassword: problem ?? undefined,
      confirm: !problem && newPassword !== confirmPassword ? 'Passwords do not match' : undefined,
    }
    setPasswordErrors(found)
    setPasswordFormError('')
    const first = (Object.keys(found) as PasswordField[]).find(k => found[k])
    if (first) {
      document.getElementById(`${fid}-${first}`)?.focus()
      return
    }

    setSavingPassword(true)
    try {
      const res = await fetch('/api/user/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      if (res.ok) {
        toast('Password changed. Your other devices are signed out.', 'success')
        setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
      } else {
        const data = await res.clone().json().catch(() => null)
        const message = await apiErrorMessage(res, 'Could not change your password')
        const field = data?.field as PasswordField | undefined
        if (field === 'currentPassword' || field === 'newPassword') {
          setPasswordErrors({ [field]: message })
          document.getElementById(`${fid}-${field}`)?.focus()
        } else {
          setPasswordFormError(message)
        }
      }
    } catch {
      setPasswordFormError('Could not reach the server. Check your connection and try again.')
    }
    setSavingPassword(false)
  }

  /**
   * After the server has deleted the account. The session is already dead
   * there; signing out drops the cookie, and the navigation is a client one so
   * the toast survives it.
   */
  const handleAccountDeleted = async () => {
    accountDeleted.current = true
    // Unsaved profile edits belong to an account that is gone, so the leave
    // guard has nothing to ask about.
    setProfile(saved)
    setAvatarFile(null)
    setAvatarPreview(null)
    setAvatarRemoved(false)
    await signOut({ redirect: false }).catch(() => {})
    toast('Your account was deleted', 'success')
    router.push('/')
    router.refresh()
  }

  /** aria wiring for a field that may carry an error, and maybe a hint. */
  const describe = (id: string, error: string | undefined, hint = false) => ({
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  })
  const p = profileErrors
  const pw = passwordErrors

  return (
    <PageShell header={<ClientHeader />}>
      <PageMain width="form">
        <PageHeader title="Settings" />

        <section className="mb-12">
          <SectionHeader title="Profile" />
          <form onSubmit={handleSubmit} noValidate>
            <fieldset disabled={saving} className="min-w-0 space-y-5">
              <div>
                <FieldCaption>Avatar</FieldCaption>
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar src={avatar} name={profile.name || username} size={80} alt="Your avatar" />
                  {/* The two buttons are one group, so on a narrow screen they
                      wrap together under the avatar instead of leaving Remove
                      alone on a line of its own. */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* sr-only rather than `hidden`, so the input keeps its place
                        in the tab order. */}
                    <label className={`cursor-pointer focus-within:outline focus-within:outline-1 focus-within:outline-offset-2 focus-within:outline-brand ${buttonClass('secondary', 'md')}`}>
                      Change avatar
                      <input
                        id={`${fid}-avatar`}
                        type="file"
                        accept={IMAGE_FILE_ACCEPT}
                        onChange={handleAvatarChange}
                        className="sr-only"
                        {...describe(`${fid}-avatar`, p.avatar)}
                      />
                    </label>
                    {avatar && (
                      <Button type="button" variant="ghost" onClick={removeAvatar}>
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
                {p.avatar
                  ? <FieldError id={`${fid}-avatar-error`}>{p.avatar}</FieldError>
                  // The preview changes at once, which reads as done.
                  : (avatarFile || avatarRemoved) && <FieldHint>Not saved yet. Press Save changes to keep it.</FieldHint>}
              </div>

              <div>
                <FieldLabel htmlFor={`${fid}-username`}>Username</FieldLabel>
                <input id={`${fid}-username`} type="text" value={username} disabled className={fieldClass} aria-describedby={`${fid}-username-hint`} />
                <FieldHint id={`${fid}-username-hint`}>Your username cannot be changed. It is part of every link to your photos.</FieldHint>
              </div>

              <div>
                <FieldLabel htmlFor={`${fid}-email`}>Email</FieldLabel>
                <input id={`${fid}-email`} type="email" value={email} disabled className={fieldClass} aria-describedby={`${fid}-email-hint`} />
                {/* A disabled field reads as broken unless it says why. */}
                <FieldHint id={`${fid}-email-hint`}>
                  {emailSentTo
                    ? <>Check <span className="break-all text-white">{emailSentTo}</span> for a message from us. Your email stays the same until you confirm the new one.</>
                    : 'You sign in with this address. Changing it needs your password and a link we send to the new address.'}
                </FieldHint>
                <div className="mt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setChangingEmail(true)}>
                    Change email
                  </Button>
                </div>
              </div>

              <div>
                <FieldLabel htmlFor={`${fid}-name`}>Display name</FieldLabel>
                <FieldInput
                  id={`${fid}-name`}
                  type="text"
                  autoComplete="name"
                  autoCapitalize="words"
                  maxLength={VALIDATION_LIMITS.MAX_NAME_LENGTH}
                  counter
                  value={profile.name}
                  onChange={e => setField('name', e.target.value)}
                  {...describe(`${fid}-name`, p.name)}
                />
                {p.name && <FieldError id={`${fid}-name-error`}>{p.name}</FieldError>}
              </div>

              <div>
                <FieldLabel htmlFor={`${fid}-bio`}>Bio</FieldLabel>
                <FieldTextarea
                  id={`${fid}-bio`}
                  rows={3}
                  autoCapitalize="sentences"
                  maxLength={VALIDATION_LIMITS.MAX_BIO_LENGTH}
                  counter
                  value={profile.bio}
                  onChange={e => setField('bio', e.target.value)}
                  className="resize-none"
                  {...describe(`${fid}-bio`, p.bio)}
                />
                {p.bio && <FieldError id={`${fid}-bio-error`}>{p.bio}</FieldError>}
              </div>

              <div>
                <FieldLabel htmlFor={`${fid}-website`}>Website</FieldLabel>
                {/* Text, not type="url": the browser refused "mysite.com" with
                    its own message. The server adds the https://. */}
                <FieldInput
                  id={`${fid}-website`}
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={2048}
                  placeholder="example.com"
                  value={profile.website}
                  onChange={e => setField('website', e.target.value)}
                  {...describe(`${fid}-website`, p.website)}
                />
                {p.website && <FieldError id={`${fid}-website-error`}>{p.website}</FieldError>}
              </div>

              <HandleField id={`${fid}-instagram`} label="Instagram" value={profile.instagram} error={p.instagram} onChange={v => setField('instagram', v)} />
              <HandleField id={`${fid}-twitter`} label="Twitter / X" value={profile.twitter} error={p.twitter} onChange={v => setField('twitter', v)} />

              {profileFormError && <Alert>{profileFormError}</Alert>}

              <div className="pt-2">
                <Button type="submit" disabled={!dirty || saving} size="md" fullWidth="phone">
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </fieldset>
          </form>
        </section>

        <section className="mb-12">
          <SectionHeader title="Change password" />
          <form onSubmit={handlePasswordChange} noValidate className="space-y-5">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <FieldLabel htmlFor={`${fid}-currentPassword`} required>Current password</FieldLabel>
                {/* The way out for someone who no longer knows it. */}
                <TextLink href="/forgot-password" className={`mb-2 text-xs ${touchLink}`}>Forgot your password?</TextLink>
              </div>
              <PasswordInput
                id={`${fid}-currentPassword`}
                autoComplete="current-password"
                value={currentPassword}
                onChange={e => { setCurrentPassword(e.target.value); setPasswordErrors(er => ({ ...er, currentPassword: undefined })) }}
                {...describe(`${fid}-currentPassword`, pw.currentPassword)}
              />
              {pw.currentPassword && <FieldError id={`${fid}-currentPassword-error`}>{pw.currentPassword}</FieldError>}
            </div>
            <div>
              <FieldLabel htmlFor={`${fid}-newPassword`} required>New password</FieldLabel>
              <PasswordInput
                id={`${fid}-newPassword`}
                autoComplete="new-password"
                value={newPassword}
                onChange={e => { setNewPassword(e.target.value); setPasswordErrors(er => ({ ...er, newPassword: undefined })) }}
                {...describe(`${fid}-newPassword`, pw.newPassword, true)}
              />
              {pw.newPassword
                ? <FieldError id={`${fid}-newPassword-error`}>{pw.newPassword}</FieldError>
                : <FieldHint id={`${fid}-newPassword-hint`}>At least {MIN_PASSWORD_LENGTH} characters.</FieldHint>}
            </div>
            <div>
              <FieldLabel htmlFor={`${fid}-confirm`} required>Confirm new password</FieldLabel>
              <PasswordInput
                id={`${fid}-confirm`}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => { setConfirmPassword(e.target.value); setPasswordErrors(er => ({ ...er, confirm: undefined })) }}
                {...describe(`${fid}-confirm`, pw.confirm)}
              />
              {pw.confirm && <FieldError id={`${fid}-confirm-error`}>{pw.confirm}</FieldError>}
            </div>

            {passwordFormError && <Alert>{passwordFormError}</Alert>}

            <div className="pt-2">
              <Button type="submit" disabled={savingPassword} size="md" variant="secondary" fullWidth="phone">
                {savingPassword ? 'Saving…' : 'Change password'}
              </Button>
            </div>
          </form>
        </section>

        <section className="mb-12">
          <SectionHeader title="Blocked accounts" />
          <BlockedAccounts />
        </section>

        <section>
          <SectionHeader title="Delete account" />
          <DeleteAccount username={username} isAdmin={isAdmin} onDeleted={handleAccountDeleted} />
        </section>
      </PageMain>
      {/* Outside the profile form: a dialog's own form must not nest in it. */}
      <ChangeEmailDialog
        open={changingEmail}
        currentEmail={email}
        onClose={() => setChangingEmail(false)}
        onSent={address => {
          setEmailSentTo(address)
          toast('Check your new address to finish the change', 'success')
        }}
      />
      {leaveGuard}
    </PageShell>
  )
}

/** A social handle: a field with the @ drawn in front of it. */
function HandleField({ id, label, value, error, onChange }: {
  id: string
  label: string
  value: string
  error?: string
  onChange: (value: string) => void
}) {
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex">
        {/* The field's own fixed height, at both pointer sizes, so the two
            halves of one control meet without a step. */}
        <span aria-hidden className={`flex h-10 ${touchHeight} items-center border border-r-0 border-neutral-700 bg-neutral-800 px-3 text-sm text-neutral-500`}>@</span>
        <FieldInput
          id={id}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={HANDLE_MAX}
          placeholder="username"
          value={value}
          onChange={e => onChange(e.target.value)}
          className="flex-1"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  )
}
