import { beta } from '../../lib/beta'
import { Challenge, token } from './Challenge'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { supabase, authConfigured } from '../../lib/supabase'
import { useAuth } from './AuthProvider'
import { safeDestination } from './redirects'
import { MIN_PASSWORD_LENGTH, PASSWORD_LENGTH_MESSAGE } from './passwordPolicy'
export function AuthCallback() {
  const { session, loading, error } = useAuth()
  const [params] = useSearchParams()
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const failed = params.has('error') || hash.has('error')
  if (loading)
    return (
      <main id="main-content" className="standalone" role="status">
        Verifying your email link…
      </main>
    )
  if (!failed && session)
    return <Navigate replace to={safeDestination(params.get('next'))} />
  return (
    <main id="main-content" className="standalone">
      <h1>
        {failed
          ? 'This email link could not be verified.'
          : 'Complete your sign-in'}
      </h1>
      <p role="status">
        {error ||
          'The link may have expired or already been used. Sign in if your email is verified, or request a new confirmation below.'}
      </p>
      <Link
        className="button primary"
        to={`/login?next=${encodeURIComponent(safeDestination(params.get('next')))}`}
      >
        Go to sign in
      </Link>
      <Link className="text-link" to="/verify-email">
        Request confirmation email
      </Link>
    </main>
  )
}
export function EmailActionPage({
  kind,
}: {
  kind: 'forgot' | 'verify' | 'reset'
}) {
  const { session, loading } = useAuth()
  const [generation, renew] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const reset = kind === 'reset'
  const [params] = useSearchParams()
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const invalidRecovery = reset && (params.has('error') || hash.has('error'))
  const title = reset
    ? 'Choose a new password'
    : kind === 'verify'
      ? 'Verify your email'
      : 'Reset your password'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const data = new FormData(event.currentTarget)
    setError('')
    setMessage('')
    setBusy(true)
    try {
      if (reset) {
        if (!session || invalidRecovery)
          throw new Error(
            'Open a valid recovery link before resetting your password.',
          )
        if (String(data.get('password')).length < MIN_PASSWORD_LENGTH)
          throw new Error(PASSWORD_LENGTH_MESSAGE)
        if (data.get('password') !== data.get('confirm'))
          throw new Error('Passwords must match.')
        const { error: failure } = await supabase.auth.updateUser({
          password: String(data.get('password')),
        })
        if (failure)
          throw beta
            ? new Error(
                'We could not complete that request. Check the link or try again in a few minutes.',
              )
            : failure
        setMessage(
          'Your password has been updated. You can return to your workspace.',
        )
      } else {
        const email = String(data.get('email')).trim()
        const { error: failure } =
          kind === 'verify'
            ? await supabase.auth.resend({
                type: 'signup',
                email,
                options: {
                  ...token(data),
                  emailRedirectTo: `${window.location.origin}/auth/callback`,
                },
              })
            : await supabase.auth.resetPasswordForEmail(email, {
                ...token(data),
                redirectTo: `${window.location.origin}/reset-password`,
              })
        if (failure)
          throw beta
            ? new Error(
                'We could not complete that request. Check the link or try again in a few minutes.',
              )
            : failure
        setMessage(
          'If this address is eligible, an email will arrive shortly. Check your inbox and spam folder.',
        )
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Unable to connect. Please try again.',
      )
    } finally {
      setBusy(false)
      renew((x) => x + 1)
    }
  }
  return (
    <main id="main-content" className="auth-main">
      <div className="auth-form">
        <p className="product-signature">A NovaSync Solutions product</p>
        <p className="eyebrow">YOUR ACCOUNT</p>
        <h1>{title}</h1>
        {!authConfigured && (
          <p className="notice" role="status">
            Authentication is not configured.
          </p>
        )}
        {loading ? (
          <p role="status">Checking your session…</p>
        ) : reset && (!session || invalidRecovery) ? (
          <>
            <p role="alert">
              Open a valid recovery link from your email before choosing a new
              password.
            </p>
            <Link to="/forgot-password" className="text-link">
              Request a new recovery link
            </Link>
          </>
        ) : (
          <form onSubmit={submit}>
            {reset ? (
              <>
                <label>
                  New password
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    disabled={busy || !authConfigured}
                  />
                </label>
                <p className="small">{PASSWORD_LENGTH_MESSAGE}</p>
                <label>
                  Confirm new password
                  <input
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    disabled={busy || !authConfigured}
                  />
                </label>
              </>
            ) : (
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={busy || !authConfigured}
                />
              </label>
            )}
            {!reset && <Challenge key={generation} />}
            <button
              className="button primary"
              disabled={busy || !authConfigured}
            >
              {busy ? 'Please wait…' : reset ? 'Save password' : 'Send email'}
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        <div className="actions">
          <Link className="text-link" to={session ? '/workspace' : '/login'}>
            {session ? 'Go to workspace' : 'Back to sign in'}
          </Link>
        </div>
      </div>
    </main>
  )
}
