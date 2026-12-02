import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import { Brand } from '../../components/Brand'
import { authConfigured, supabase } from '../../lib/supabase'
import { useAuth } from './AuthProvider'

export function AuthPage({ register = false }: { register?: boolean }) {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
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
      const result = register
        ? await supabase.auth.signUp({
            email,
            password,
            options: { data: { full_name: String(form.get('name')).trim() } },
          })
        : await supabase.auth.signInWithPassword({ email, password })
      if (result.error) throw result.error
      if (result.data.session) navigate('/workspace', { replace: true })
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
    }
  }
  if (loading)
    return (
      <main className="standalone" role="status">
        Checking your session…
      </main>
    )
  if (session) return <Navigate to="/workspace" replace />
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
          <p className="eyebrow">THE EXECUTIVE DESK</p>
          <h1>{register ? 'Take your seat.' : 'Welcome back.'}</h1>
          <p>
            {register
              ? 'Create your candidate account. Your first assessment is free.'
              : 'Sign in to your candidate workspace.'}
          </p>
          {!authConfigured && (
            <div className="notice" role="status">
              <strong>Authentication is not configured.</strong>
              <br />
              Account creation and sign-in are unavailable in this development
              build. You can explore the workspace preview without an account.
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
                minLength={8}
                required
                disabled={!authConfigured || busy}
              />
              {register && (
                <span className="small">Use at least 8 characters.</span>
              )}
            </label>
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
            <Link to={register ? '/login' : '/register'}>
              {register ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
          <Link className="text-link" to="/workspace">
            Explore the Phase 1 workspace <ArrowRight size={16} />
          </Link>
          <div className="auth-foot">
            <ShieldCheck size={18} /> No assessment scores or activity are
            generated in this preview.
          </div>
        </div>
      </main>
    </div>
  )
}
