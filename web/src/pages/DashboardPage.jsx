import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export function DashboardPage() {
    const { user } = useAuth()
    const isAdmin = user?.role === 'admin' || user?.role === 'organizer'

    function roleLabel(r) {
        if (r === 'admin') return 'Administrador'
        if (r === 'organizer') return 'Organizador'
        return 'Jugador'
    }
    return (
        <div className="container">
            <div className="card shadow-sm max-w-[760px] mx-auto p-6">
                <h1 className="uppercase tracking-wide font-extrabold">Gestión de torneo</h1>
                <div className="mt-3 callout px-4 py-3 text-sm">
                    Accedé rápido a tus torneos y secciones principales.
                </div>

                <div className="mt-6">
                    <div className="text-xs font-extrabold tracking-wider uppercase opacity-70">Accesos rápidos</div>
                    <div className="grid mt-3 gap-3 sm:grid-cols-2">
                        <Link className="btn primary w-full" to="/tournaments">
                            Ver torneos
                        </Link>
                        {isAdmin ? (
                            <Link className="btn w-full" to="/tournaments/new">
                                Crear torneo
                            </Link>
                        ) : (
                            <div className="card muted">Tu rol es: {roleLabel(user?.role)}</div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
