import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useToast } from '../contexts/ToastContext'
import { useAuth } from '../contexts/AuthContext'

export function AdminUsersPage() {
    const { user } = useAuth()
    const toast = useToast()
    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [role, setRole] = useState('player')

    const [users, setUsers] = useState([])
    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState(null)
    const [success, setSuccess] = useState(null)

    function roleLabel(r) {
        if (r === 'admin') return 'Administrador'
        if (r === 'organizer') return 'Organizador'
        return 'Jugador'
    }

    async function loadUsers() {
        setLoading(true)
        setError(null)
        try {
            const { data } = await api.get('/users')
            setUsers(Array.isArray(data) ? data : [])
            return true
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudieron cargar los usuarios'
            setError(msg)
            toast.error(msg)
            return false
        } finally {
            setLoading(false)
        }
    }

    async function refresh() {
        toast.info('Recargando…', { durationMs: 1500 })
        const ok = await loadUsers()
        if (ok) toast.success('Actualizado', { durationMs: 1800 })
    }

    useEffect(() => {
        loadUsers()
    }, [])

    async function onSubmit(e) {
        e.preventDefault()
        if (submitting) return
        setError(null)
        setSuccess(null)

        try {
            setSubmitting(true)
            await api.post('/users', { name, email, password, role })
            setName('')
            setEmail('')
            setPassword('')
            setRole('player')
            setSuccess('Usuario creado')
            toast.success('Usuario creado')
            await loadUsers()
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo crear el usuario'
            setError(msg)
            toast.error(msg)
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="container">
            <h1>Usuarios</h1>

            {user?.role === 'admin' ? (
                <form className="card" onSubmit={onSubmit} aria-busy={submitting}>
                    <h2>Crear usuario</h2>
                    <label>
                        Nombre
                        <input value={name} onChange={(e) => setName(e.target.value)} disabled={submitting} />
                    </label>
                    <label>
                        Email
                        <input
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={submitting}
                        />
                    </label>
                    <label>
                        Contraseña
                        <input
                            type="password"
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            disabled={submitting}
                        />
                    </label>
                    <label>
                        Rol
                        <select value={role} onChange={(e) => setRole(e.target.value)} disabled={submitting}>
                            <option value="player">Jugador</option>
                            <option value="organizer">Organizador</option>
                            <option value="admin">Administrador</option>
                        </select>
                    </label>

                    {error ? (
                        <p className="error" role="alert">
                            {error}
                        </p>
                    ) : null}
                    {success ? <p className="muted">{success}</p> : null}

                    <button className="btn primary" type="submit" disabled={submitting}>
                        {submitting ? 'Creando…' : 'Crear Usuario'}
                    </button>
                </form>
            ) : null}

            <div className="card">
                <div className="flex items-center justify-between gap-3">
                    <h2>Listado</h2>
                    <button className="btn" type="button" onClick={refresh} disabled={loading}>
                        Recargar
                    </button>
                </div>

                {loading ? <p className="muted">Cargando…</p> : null}

                {!loading && users.length === 0 ? <p>No hay usuarios</p> : null}

                {!loading && users.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse">
                            <thead>
                                <tr>
                                    <th className="text-left p-2 text-sm font-semibold">Nombre</th>
                                    <th className="text-left p-2 text-sm font-semibold">Email</th>
                                    <th className="text-left p-2 text-sm font-semibold">Rol</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map((u) => (
                                    <tr key={u.id} className="border-t border-black/10">
                                        <td className="p-2">{u.name}</td>
                                        <td className="p-2">{u.email}</td>
                                        <td className="p-2">{roleLabel(u.role)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : null}
            </div>
        </div>
    )
}
