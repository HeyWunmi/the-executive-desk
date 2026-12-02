import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../../lib/supabase'
import { getProfile, saveProfile } from '../../data/candidates'
export function Profile() {
  const { session } = useAuth()
  const [fullName, setFullName] = useState('')
  const [certificateName, setCertificateName] = useState('')
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setReady(false)
    setError('')
    getProfile()
      .then((profile) => {
        if (active) {
          setFullName(profile.full_name)
          setCertificateName(profile.certificate_name)
          setReady(true)
        }
      })
      .catch((failure) => {
        if (active) setError(failure.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [session?.user.id, retry])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      if (!fullName.trim() || !certificateName.trim())
        throw new Error('Both names are required.')
      const profile = await saveProfile(fullName.trim(), certificateName.trim())
      setFullName(profile.full_name)
      setCertificateName(profile.certificate_name)
      setMessage('Your profile has been saved.')
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Unable to save changes.',
      )
    } finally {
      setBusy(false)
    }
  }
  async function signOut() {
    if (!supabase) return
    setBusy(true)
    setError('')
    try {
      const { error: failure } = await supabase.auth.signOut()
      if (failure) throw failure
    } catch {
      setError('Unable to sign out. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="narrow">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1>Candidate profile</h1>
      <section className="panel">
        <p>
          Registered email: <strong>{session?.user.email}</strong>
        </p>
        <p>
          Your certificate name is saved for future use. It does not grant a
          certificate or change assessment results.
        </p>
        {loading ? (
          <p role="status">Loading your profile…</p>
        ) : ready ? (
          <form
            className="auth-form"
            style={{ margin: '24px 0' }}
            onSubmit={save}
          >
            <label>
              Full name
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                maxLength={100}
                autoComplete="name"
                disabled={busy}
              />
            </label>
            <label>
              Certificate name
              <input
                value={certificateName}
                onChange={(e) => setCertificateName(e.target.value)}
                required
                maxLength={100}
                disabled={busy}
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? 'Please wait…' : 'Save profile'}
            </button>
          </form>
        ) : (
          <button
            className="button secondary"
            onClick={() => setRetry(retry + 1)}
          >
            Retry loading profile
          </button>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        <button className="button secondary" disabled={busy} onClick={signOut}>
          Sign out
        </button>
      </section>
    </div>
  )
}
