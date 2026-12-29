import { beta, betaLabel } from '../../lib/beta'
import { Challenge, token } from './Challenge'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import { Brand } from '../../components/Brand'
import { authConfigured, supabase } from '../../lib/supabase'
import { useAuth } from './AuthProvider'
import { safeDestination } from './redirects'
import { MIN_PASSWORD_LENGTH, PASSWORD_LENGTH_MESSAGE } from './passwordPolicy'

export function AuthPage({ register = false }: { register?: boolean }) {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const destination = safeDestination(params.get('next'))
  const [generation, renew] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const email = String(form.get('email')).trim()
      const password = String(form.get('password'))
      if (register && password.length < MIN_PASSWORD_LENGTH)
        throw new Error(PASSWORD_LENGTH_MESSAGE)
      const options = token(form)
      if (register && beta) {
        const response = await fetch('/api/northstar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Northstar': 'signup',
          },
          body: JSON.stringify({
            email,
            password,
            name: String(form.get('name')).trim(),
            captcha: options.captchaToken,
          }),
        })
        if (response.status === 429)
          throw Error('Too many requests. Please try again in 15 minutes.')
        if (
          response.status === 400 &&
          (await response.json().catch(() => null))?.code === 'security_check'
        )
          throw Error('Complete the security check again before registering.')
        if (response.status === 400)
          throw Error(
            'Check your name, email and password, then complete the security check again. If you already registered, sign in or resend the confirmation email.',
          )
        if (response.status === 403 || response.redirected)
          throw Error('Refresh the page and complete the security check again.')
        if (
          !response.ok ||
          (await response.json().catch(() => null))?.confirm !== true
        )
          throw Error(
            'Registration is temporarily unavailable. Try again later. If you already registered, sign in or resend the confirmation email.',
          )
        setMessage(
          'Check your email to verify a new account. Already registered? Sign in, resend confirmation or reset your password.',
        )
        return
      }
      const result = register
        ? await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { full_name: String(form.get('name')).trim() },
              emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}`,
            },
          })
        : await supabase.auth.signInWithPassword({
            email,
            password,
            ...(beta ? { options } : {}),
          })
      if (result.error)
        throw beta
          ? new Error(
              'Sign-in failed. Check your email and password, confirm your address and complete the security check again.',
            )
          : result.error
      if (result.data.session) navigate(destination, { replace: true })
      else
        setMessage(
          'Check your email to confirm your account, then return here to sign in.',
        )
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
  if (loading)
    return (
      <main className="standalone" role="status">
        Checking your session…
      </main>
    )
  if (session) return <Navigate to={destination} replace />
  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Brand />
        <div>
          <p className="eyebrow">YOUR NEXT CHAPTER</p>
          <h2>
            Great assistants don’t just know.
            <br />
            <em>They do.</em>
          </h2>
          <p>
            Step into a realistic executive workplace. Discover what you’re
            capable of.
          </p>
        </div>
        <span className="small">REAL WORK. MEANINGFUL EVIDENCE.</span>
      </aside>
      <main id="main-content" className="auth-main">
        <Link className="text-link" to="/">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <div className="auth-form">
          <p className="product-signature">A NovaSync Solutions product</p>
          <p className="eyebrow">THE EXECUTIVE DESK</p>
          <h1>{register ? 'Take your seat.' : 'Welcome back.'}</h1>
          <p>
            {beta
              ? betaLabel + ' · One attempt per verified account.'
              : register
                ? 'Create your candidate account. Your first two full-assessment attempts are free.'
                : 'Sign in to your candidate workspace.'}
          </p>
          {!authConfigured && (
            <div className="notice" role="status">
              <strong>Authentication is not configured.</strong>
              <br />
              Account creation and sign-in are unavailable in this development
              build. Candidate workspaces require a verified account.
            </div>
          )}
          <form onSubmit={submit}>
            {register && (
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  disabled={!authConfigured || busy}
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                disabled={!authConfigured || busy}
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                minLength={register ? MIN_PASSWORD_LENGTH : undefined}
                required
                disabled={!authConfigured || busy}
              />
              {register && (
                <span className="small">{PASSWORD_LENGTH_MESSAGE}</span>
              )}
            </label>
            <Challenge key={generation} />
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
            <button
              className="button primary full"
              disabled={!authConfigured || busy}
            >
              {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {register
              ? 'Already have an account?'
              : 'New to The Executive Desk?'}{' '}
            <Link
              to={`${register ? '/login' : '/register'}?next=${encodeURIComponent(destination)}`}
            >
              {register ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
          <Link className="text-link" to="/forgot-password">
            Forgot your password?
          </Link>
          <p>
            <Link className="text-link" to="/verify-email">
              Resend confirmation email
            </Link>
          </p>
          <div className="auth-foot">
            <ShieldCheck size={18} /> No assessment scores or activity are
            generated in this preview.
          </div>
        </div>
      </main>
    </div>
  )
}
