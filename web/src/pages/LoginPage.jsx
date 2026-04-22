import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

const REMEMBER_EMAIL_KEY = 'rememberedEmail'

export function LoginPage() {
    const { login } = useAuth()
    const navigate = useNavigate()

    const [rememberUser, setRememberUser] = useState(() => Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY)))
    const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_EMAIL_KEY) || '')
    const [password, setPassword] = useState('')
    const [error, setError] = useState(null)
    const [submitting, setSubmitting] = useState(false)

    function onChangeRemember(next) {
        setRememberUser(next)
        if (!next) localStorage.removeItem(REMEMBER_EMAIL_KEY)
    }

    async function onSubmit(e) {
        e.preventDefault()
        if (submitting) return
        setError(null)
        setSubmitting(true)
        try {
            await login(email, password)
            if (rememberUser) {
                const normalizedEmail = String(email).trim()
                if (normalizedEmail) localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail)
            } else {
                localStorage.removeItem(REMEMBER_EMAIL_KEY)
            }
            navigate('/')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo iniciar sesión'
            setError(msg)
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <main className="min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-10">
            <div className="relative w-full max-w-[420px]">
                <div className="card px-6 py-8 sm:px-8">
                    <header className="text-center">
                        <div className="flex justify-center">
                            <div className="badge">
                                Torneos de Pádel
                            </div>
                        </div>
                        <h1 className="mt-4 !text-3xl !leading-tight font-extrabold tracking-tight text-slate-900">
                            Iniciar sesión
                        </h1>
                        <div className="mt-2 text-sm text-black/65">Ingresá con tu email y contraseña.</div>
                    </header>

                    <form className="mt-6 flex flex-col gap-5" onSubmit={onSubmit} aria-busy={submitting}>
                        {error ? (
                            <div
                                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                                role="alert"
                            >
                                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white text-[11px] font-extrabold">
                                    !
                                </span>
                                <span>{error}</span>
                            </div>
                        ) : null}

                        <label className="flex flex-col gap-2">
                            <span className="text-xs font-semibold tracking-wide text-center text-black/65">
                                Correo electrónico
                            </span>
                            <input
                                type="email"
                                autoComplete="email"
                                placeholder="ejemplo@correo.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                disabled={submitting}
                                className="w-full"
                            />
                        </label>
                        <label className="flex flex-col gap-2">
                            <span className="text-xs font-semibold tracking-wide text-center text-black/65">Contraseña</span>
                            <input
                                type="password"
                                autoComplete="current-password"
                                placeholder="Tu contraseña"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                disabled={submitting}
                                className="w-full"
                            />
                        </label>

                        <div className="flex items-center justify-start">
                            <label className="inline-flex items-center gap-2 text-sm text-black/70 select-none">
                                <input
                                    type="checkbox"
                                    checked={rememberUser}
                                    onChange={(e) => onChangeRemember(e.target.checked)}
                                    disabled={submitting}
                                    className="h-4 w-4 !p-0 !rounded"
                                />
                                <span>Recordar usuario</span>
                            </label>
                        </div>

                        <button
                            className="btn primary w-full py-3"
                            type="submit"
                            disabled={submitting}
                        >
                            {submitting ? 'Ingresando…' : 'Ingresar'}
                        </button>
                    </form>

                    <div className="mt-4 text-sm text-center">
                        ¿No tenés cuenta? <Link to="/register">Registrate</Link>
                    </div>
                </div>
            </div>
        </main>
    )
}
