import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { tournamentStatusLabel } from '../utils/tournamentStatus'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

export function TournamentsListPage() {
    const [items, setItems] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const { user } = useAuth()
    const toast = useToast()

    const isPlayer = user?.role === 'player'

    const [myTournamentIds, setMyTournamentIds] = useState([])

    const [signupOpen, setSignupOpen] = useState(false)
    const [signupTournament, setSignupTournament] = useState(null)
    const [signupBusy, setSignupBusy] = useState(false)
    const [signupCategory, setSignupCategory] = useState('')

    const [player1Name, setPlayer1Name] = useState('')
    const [player2Name, setPlayer2Name] = useState('')
    const [player1Phone, setPlayer1Phone] = useState('')
    const [player2Phone, setPlayer2Phone] = useState('')
    const [availability, setAvailability] = useState([{ day: 'mon', start: '18:00', end: '22:00' }])

    const DAYS = [
        { value: 'mon', label: 'Lunes' },
        { value: 'tue', label: 'Martes' },
        { value: 'wed', label: 'Miércoles' },
        { value: 'thu', label: 'Jueves' },
        { value: 'fri', label: 'Viernes' },
        { value: 'sat', label: 'Sábado' },
        { value: 'sun', label: 'Domingo' },
    ]

    function parseTournamentCategories(raw) {
        return String(raw || '')
            .split(' - ')
            .map((s) => String(s || '').trim())
            .filter(Boolean)
    }

    function openSignup(t) {
        if (isPlayer && myTournamentIds.includes(Number(t?.id))) {
            toast.error('Ya estás inscripto en este torneo')
            return
        }
        const opts = t?.category ? parseTournamentCategories(t.category) : []
        setSignupCategory(opts[0] || '')
        setSignupTournament(t)
        setPlayer1Name(user?.name || '')
        setPlayer2Name('')
        setPlayer1Phone('')
        setPlayer2Phone('')
        setAvailability([{ day: 'mon', start: '18:00', end: '22:00' }])
        setSignupOpen(true)
    }

    function closeSignup(force = false) {
        if (signupBusy && !force) return
        setSignupOpen(false)
        setSignupTournament(null)
    }

    function updateAvailability(idx, patch) {
        setAvailability((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)))
    }

    function addAvailability() {
        setAvailability((prev) => [...prev, { day: 'mon', start: '18:00', end: '22:00' }])
    }

    function removeAvailability(idx) {
        setAvailability((prev) => prev.filter((_, i) => i !== idx))
    }

    async function submitSignup() {
        if (!signupTournament?.id) return

        const cat = String(signupCategory || '').trim()

        const p1 = String(player1Name || '').trim()
        const p2 = String(player2Name || '').trim()
        const ph1 = String(player1Phone || '').trim()
        const ph2 = String(player2Phone || '').trim()

        if (!cat) {
            toast.error('Seleccioná una categoría')
            return
        }

        if (!p1 || !p2) {
            toast.error('Completá tu nombre y el de tu pareja')
            return
        }
        if (!ph1 || !ph2) {
            toast.error('Completá los teléfonos de ambos jugadores')
            return
        }
        if (!Array.isArray(availability) || availability.length === 0) {
            toast.error('Agregá al menos un horario de disponibilidad')
            return
        }

        setSignupBusy(true)
        try {
            await api.post(`/tournaments/${encodeURIComponent(signupTournament.id)}/registrations/self`, {
                category: cat,
                player1Name: p1,
                player2Name: p2,
                player1Phone: ph1,
                player2Phone: ph2,
                availability,
            })
            setMyTournamentIds((prev) => {
                const tid = Number(signupTournament.id)
                if (!Number.isFinite(tid)) return prev
                if (prev.includes(tid)) return prev
                return [...prev, tid]
            })
            toast.success('¡Inscripción enviada!')
            closeSignup(true)
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo inscribir'
            toast.error(msg)
        } finally {
            setSignupBusy(false)
        }
    }

    useEffect(() => {
        let mounted = true
        async function load() {
            setLoading(true)
            try {
                if (isPlayer) {
                    const [tRes, rRes] = await Promise.all([api.get('/tournaments'), api.get('/registrations/mine')])
                    if (!mounted) return
                    setItems(Array.isArray(tRes.data) ? tRes.data : [])
                    const regs = Array.isArray(rRes.data) ? rRes.data : []
                    const ids = []
                    for (const r of regs) {
                        const tid = Number(r?.tournamentId ?? r?.tournament?.id)
                        if (!Number.isFinite(tid)) continue
                        if (ids.includes(tid)) continue
                        ids.push(tid)
                    }
                    setMyTournamentIds(ids)
                } else {
                    const { data } = await api.get('/tournaments')
                    if (!mounted) return
                    setItems(Array.isArray(data) ? data : [])
                }
            } catch (err) {
                const msg = err?.response?.data?.message || 'Error cargando torneos'
                if (mounted) setError(msg)
                toast.error(msg)
            } finally {
                if (mounted) setLoading(false)
            }
        }
        load()
        return () => {
            mounted = false
        }
    }, [])

    return (
        <div className="container">
            <h1>Torneos</h1>
            {error ? <p className="error">{error}</p> : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && items.length === 0 ? <div className="card">No hay torneos creados todavía.</div> : null}

            {!loading && items.length > 0 ? (
                <div className="list">
                    {items.map((t) => (
                        <div key={t.id} className="card row">
                            <div>
                                <div className="title">{t.name}</div>
                                <div className="muted">
                                    {t.date} · {t.category} · {tournamentStatusLabel(t.status)}
                                    {t.organization?.name ? ` · ${t.organization.name}` : ''}
                                </div>
                                {t.organization?.address ? (
                                    <div className="muted" style={{ marginTop: 2 }}>
                                        {t.organization.address}
                                    </div>
                                ) : null}
                            </div>
                            <div className="actions">
                                {isPlayer ? (
                                    <>
                                        {myTournamentIds.includes(Number(t?.id)) ? (
                                            <button className="btn" type="button" disabled>
                                                Ya inscripto
                                            </button>
                                        ) : (
                                            <button className="btn primary" type="button" onClick={() => openSignup(t)}>
                                                Inscribirme
                                            </button>
                                        )}
                                        {t.organization?.id ? (
                                            <Link className="btn" to={`/clubs/${t.organization.id}`}>
                                                Ver club
                                            </Link>
                                        ) : null}
                                        {t.organization?.locationUrl ? (
                                            <a className="btn" href={t.organization.locationUrl} target="_blank" rel="noreferrer">
                                                Ubicación
                                            </a>
                                        ) : null}
                                    </>
                                ) : null}
                                {!isPlayer ? (
                                    <>
                                        <Link className="btn" to={`/tournaments/${t.id}/groups?tab=registration`}>
                                            Inscripción
                                        </Link>
                                        <Link className="btn" to={`/tournaments/${t.id}/matches`}>
                                            Partidos
                                        </Link>
                                        <Link className="btn" to={`/tournaments/${t.id}/groups`}>
                                            Grupos
                                        </Link>
                                        <Link className="btn" to={`/tournaments/${t.id}/bracket`}>
                                            Eliminatorias
                                        </Link>
                                    </>
                                ) : null}
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}

            {signupOpen ? (
                <div className="modalOverlay" role="dialog" aria-modal="true" onClick={closeSignup}>
                    <div className="card modalPanel" onClick={(e) => e.stopPropagation()}>
                        <div className="row" style={{ alignItems: 'flex-start' }}>
                            <div>
                                <div className="title">Inscribirme</div>
                                <div className="muted">
                                    {signupTournament?.name ? `${signupTournament.name} · ` : ''}
                                    {signupTournament?.organization?.name ? `${signupTournament.organization.name} · ` : ''}
                                    Torneo #{signupTournament?.id}
                                </div>
                            </div>
                            <div className="actions">
                                <button className="btn" type="button" onClick={closeSignup} disabled={signupBusy}>
                                    Cerrar
                                </button>
                            </div>
                        </div>

                        <div className="grid" style={{ marginTop: 12 }}>
                            {(() => {
                                const opts = signupTournament?.category ? parseTournamentCategories(signupTournament.category) : []
                                return opts.length > 0 ? (
                                    <label className="span2">
                                        Categoría
                                        <select
                                            value={signupCategory}
                                            onChange={(e) => setSignupCategory(e.target.value)}
                                            disabled={signupBusy || opts.length <= 1}
                                        >
                                            {opts.map((c) => (
                                                <option key={c} value={c}>
                                                    {c}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                ) : null
                            })()}
                            <label>
                                Tu nombre
                                <input value={player1Name} onChange={(e) => setPlayer1Name(e.target.value)} disabled={signupBusy} />
                            </label>
                            <label>
                                Nombre de tu pareja
                                <input value={player2Name} onChange={(e) => setPlayer2Name(e.target.value)} disabled={signupBusy} />
                            </label>
                            <label>
                                Teléfono
                                <input value={player1Phone} onChange={(e) => setPlayer1Phone(e.target.value)} disabled={signupBusy} placeholder="Ej: 11 2345 6789" />
                            </label>
                            <label>
                                Teléfono de tu pareja
                                <input value={player2Phone} onChange={(e) => setPlayer2Phone(e.target.value)} disabled={signupBusy} placeholder="Ej: 11 9876 5432" />
                            </label>
                        </div>

                        <div style={{ marginTop: 10 }}>
                            <div className="title" style={{ marginBottom: 6 }}>Disponibilidad horaria</div>
                            <div className="muted" style={{ marginBottom: 10 }}>
                                Agregá uno o más rangos (día / desde / hasta). Se usarán para armar las zonas automáticamente.
                            </div>

                            <div className="availabilityRows">
                                {availability.map((b, idx) => (
                                    <div key={idx} className="availabilityRow">
                                        <label>
                                            Día
                                            <select value={b.day} onChange={(e) => updateAvailability(idx, { day: e.target.value })} disabled={signupBusy}>
                                                {DAYS.map((d) => (
                                                    <option key={d.value} value={d.value}>
                                                        {d.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <label>
                                            Desde
                                            <input type="time" value={b.start} onChange={(e) => updateAvailability(idx, { start: e.target.value })} disabled={signupBusy} />
                                        </label>
                                        <label>
                                            Hasta
                                            <input type="time" value={b.end} onChange={(e) => updateAvailability(idx, { end: e.target.value })} disabled={signupBusy} />
                                        </label>
                                        <div className="actions">
                                            <button className="btn" type="button" onClick={() => removeAvailability(idx)} disabled={signupBusy || availability.length <= 1}>
                                                Quitar
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                                <button className="btn" type="button" onClick={addAvailability} disabled={signupBusy}>
                                    + Agregar horario
                                </button>
                                <button className="btn primary" type="button" onClick={submitSignup} disabled={signupBusy}>
                                    {signupBusy ? 'Enviando…' : 'Confirmar inscripción'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    )
}
