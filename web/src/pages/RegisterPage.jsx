import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export function RegisterPage() {
    const { register } = useAuth()
    const navigate = useNavigate()

    const [name, setName] = useState('')
    const [organizationName, setOrganizationName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [error, setError] = useState(null)
    const [submitting, setSubmitting] = useState(false)

    const hasOrgName = Boolean(String(organizationName || '').trim())

    async function onSubmit(e) {
        e.preventDefault()
        if (submitting) return
        setError(null)
        setSubmitting(true)
        try {
            const payload = {
                name,
                email,
                password,
                organizationName,
            }
            await register(payload)
            navigate('/')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo registrar'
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
                            Crear cuenta
                        </h1>
                        <div className="mt-2 text-sm text-black/65">
                            Registrate para participar en torneos. Si vas a organizar, completá el nombre del club.
                        </div>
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
                            <span className="text-xs font-semibold tracking-wide text-center text-black/65">Nombre</span>
                            <input
                                autoComplete="name"
                                placeholder="Tu nombre"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                disabled={submitting}
                                className="w-full"
                            />
                        </label>

                        <label className="flex flex-col gap-2">
                            <span className="text-xs font-semibold tracking-wide text-center text-black/65">
                                Nombre del club (solo si sos organizador)
                            </span>
                            <input
                                autoComplete="organization"
                                placeholder="Nombre del club"
                                value={organizationName}
                                onChange={(e) => setOrganizationName(e.target.value)}
                                disabled={submitting}
                                className="w-full"
                            />
                            <div className="text-[12px] text-black/55 text-center">
                                {hasOrgName
                                    ? 'Al completar este campo, se crea tu club y tu cuenta será Organizadora.'
                                    : 'Si lo dejás vacío, tu cuenta será Jugador y vas a poder inscribirte a torneos abiertos.'}
                            </div>
                        </label>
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
                                autoComplete="new-password"
                                placeholder="Creá una contraseña"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                disabled={submitting}
                                className="w-full"
                            />
                        </label>

                        <button
                            className="btn primary w-full py-3"
                            type="submit"
                            disabled={submitting}
                        >
                            {submitting ? 'Creando…' : 'Crear Cuenta'}
                        </button>
                    </form>

                    <div className="mt-4 text-sm text-center">
                        ¿Ya tenés cuenta? <Link to="/login">Iniciá Sesión</Link>
                    </div>
                </div>
            </div>
        </main>
    )
}
