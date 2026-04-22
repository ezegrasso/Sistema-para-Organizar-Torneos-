import { Link, NavLink, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../api/client'

function topLinkClassName({ isActive }) {
    return ['appHeaderLink', isActive ? 'active' : ''].join(' ').trim()
}

const actionPillClassName = 'appHeaderAction'

export function Navbar() {
    const { user, logout } = useAuth()
    const isAdmin = user?.role === 'admin' || user?.role === 'organizer'
    const isSuperAdmin = user?.role === 'admin'
    const isPlayer = user?.role === 'player'

    const navigate = useNavigate()
    const location = useLocation()

    const matchNested = useMatch('/tournaments/:id/*')
    const matchRoot = useMatch('/tournaments/:id')
    const match = matchNested || matchRoot
    const rawRouteTournamentId = match?.params?.id
    const routeTournamentId = /^[1-9]\d*$/.test(String(rawRouteTournamentId || '')) ? String(rawRouteTournamentId) : ''

    const [tournaments, setTournaments] = useState([])
    const [, setPickerNonce] = useState(0)

    const selectedTournamentId = routeTournamentId || localStorage.getItem('activeTournamentId') || ''

    useEffect(() => {
        let mounted = true
        async function load() {
            if (isPlayer) {
                if (mounted) setTournaments([])
                return
            }
            try {
                const { data } = await api.get('/tournaments')
                if (!mounted) return
                setTournaments(Array.isArray(data) ? data : [])
            } catch {
                if (mounted) setTournaments([])
            }
        }
        load()
        return () => {
            mounted = false
        }
    }, [isPlayer])

    function onChangeTournament(nextId) {
        if (!nextId) {
            localStorage.removeItem('activeTournamentId')
            setPickerNonce((n) => n + 1)
            return
        }

        localStorage.setItem('activeTournamentId', nextId)
        setPickerNonce((n) => n + 1)

        const path = location.pathname
        if (routeTournamentId) {
            const nextPath = path.replace(`/tournaments/${routeTournamentId}`, `/tournaments/${nextId}`)
            navigate(`${nextPath}${location.search || ''}`, { replace: true })
        } else {
            navigate(`/tournaments/${nextId}/groups?tab=groups`)
        }
    }

    return (
        <header className="appHeader">
            <div className="container py-4">
                <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <Link className="font-extrabold tracking-widest uppercase" to="/">
                            Organizador de Torneos
                        </Link>

                        {!isPlayer ? (
                            <div className="w-full sm:w-auto flex items-center gap-2 sm:justify-end">
                                <span className="hidden sm:inline text-[11px] font-extrabold tracking-wider uppercase text-neutral-300">
                                    Torneo
                                </span>

                                <div className="flex-1 sm:flex-none sm:w-[420px]">
                                    <select
                                        value={selectedTournamentId}
                                        onChange={(e) => onChangeTournament(e.target.value)}
                                        className="appHeaderSelect px-3 py-2.5 text-sm"
                                    >
                                        <option value="">Seleccionar…</option>
                                        {tournaments.map((t) => (
                                            <option key={t.id} value={String(t.id)}>
                                                {t.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        ) : null}
                    </div>

                    <div className="flex flex-col gap-4 md:flex-row md:items-center pt-4 appHeaderInner">
                        <nav className="flex flex-wrap items-center gap-3">
                            <NavLink to="/" className={topLinkClassName} end>
                                Inicio
                            </NavLink>
                            {isAdmin ? (
                                <NavLink to="/club" className={topLinkClassName}>
                                    Mi club
                                </NavLink>
                            ) : null}
                            <NavLink to="/tournaments" className={topLinkClassName}>
                                Torneos
                            </NavLink>
                            {isPlayer ? (
                                <NavLink to="/my-registrations" className={topLinkClassName}>
                                    Mis inscripciones
                                </NavLink>
                            ) : null}
                            {isAdmin ? (
                                <NavLink to="/tournaments/new" className={topLinkClassName}>
                                    Crear torneo
                                </NavLink>
                            ) : null}
                            {isSuperAdmin ? (
                                <NavLink to="/admin/users" className={topLinkClassName}>
                                    Usuarios
                                </NavLink>
                            ) : null}
                        </nav>

                        <div className="flex items-center gap-3 md:ml-auto">
                            {user ? (
                                <span className="hidden md:inline text-xs whitespace-nowrap appHeaderUser">
                                    {user.name}
                                </span>
                            ) : null}

                            <button className={actionPillClassName} onClick={logout} type="button">
                                Cerrar sesión
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </header>
    )
}
