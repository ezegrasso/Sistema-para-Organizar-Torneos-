import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { roundLabel } from '../utils/roundLabel'
import { useToast } from '../contexts/ToastContext'

export function PlayerMatchesPage() {
    const { id } = useParams()
    const location = useLocation()
    const navigate = useNavigate()

    const toast = useToast()

    const [matches, setMatches] = useState([])
    const [teams, setTeams] = useState([])
    const [tournament, setTournament] = useState(null)
    const [selectedCategory, setSelectedCategory] = useState('')
    const [scoresByMatchId, setScoresByMatchId] = useState({})
    const [busyId, setBusyId] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)

    function parseTournamentCategories(raw) {
        return String(raw || '')
            .split(' - ')
            .map((s) => String(s || '').trim())
            .filter(Boolean)
    }

    const categoryOptions = tournament?.category ? parseTournamentCategories(tournament.category) : []
    const urlCategory = useMemo(() => {
        const params = new URLSearchParams(location.search)
        return String(params.get('category') || '').trim()
    }, [location.search])
    const effectiveCategory = selectedCategory || categoryOptions[0] || ''

    useEffect(() => {
        let mounted = true

        async function load() {
            setError(null)
            setLoading(true)
            try {
                const [tourRes, tRes] = await Promise.all([
                    api.get(`/tournaments/${encodeURIComponent(id)}`),
                    api.get('/teams'),
                ])

                if (!mounted) return

                const nextTournament = tourRes.data || null
                const nextTeams = tRes.data || []

                const opts = nextTournament?.category ? parseTournamentCategories(nextTournament.category) : []
                const catToUse = opts.length === 0
                    ? ''
                    : (urlCategory && opts.includes(urlCategory) ? urlCategory : (opts[0] || ''))

                // Si el torneo tiene múltiples categorías y no vino ninguna en la URL, fijamos la default.
                if (opts.length > 1 && !urlCategory && catToUse) {
                    const params = new URLSearchParams(location.search)
                    params.set('category', catToUse)
                    navigate({ search: `?${params.toString()}` }, { replace: true })
                }

                const matchesUrl = catToUse
                    ? `/matches?tournamentId=${encodeURIComponent(id)}&category=${encodeURIComponent(catToUse)}`
                    : `/matches?tournamentId=${encodeURIComponent(id)}`
                const mRes = await api.get(matchesUrl)
                const nextMatches = mRes.data || []

                setMatches(nextMatches)
                setTeams(nextTeams)
                setTournament(nextTournament)
                setSelectedCategory(catToUse)

                setScoresByMatchId((prev) => {
                    const next = { ...prev }
                    for (const m of nextMatches) {
                        if (!next[m.id]) {
                            const { set1, set2, set3 } = parseSetsJsonToInputs(m.setsJson)
                            next[m.id] = {
                                set1,
                                set2,
                                set3,
                                scheduledAt: toDatetimeLocalValue(m.scheduledAt),
                                court: m.court != null ? String(m.court) : '',
                            }
                        }
                    }
                    return next
                })
            } catch (err) {
                const msg = err?.response?.data?.message || 'Error cargando partidos'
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
    }, [id, urlCategory, location.search, navigate])

    function applyCategory(nextCategory) {
        const cat = String(nextCategory || '').trim()
        setSelectedCategory(cat)
        const params = new URLSearchParams(location.search)
        if (cat) params.set('category', cat)
        else params.delete('category')
        navigate({ search: params.toString() ? `?${params.toString()}` : '' }, { replace: true })
    }

    function parseSetsJsonToInputs(setsJson) {
        if (!setsJson) return { set1: '', set2: '', set3: '' }
        try {
            const parsed = JSON.parse(setsJson)
            if (!Array.isArray(parsed)) return { set1: '', set2: '', set3: '' }
            const toStr = (s) => {
                const a = s?.a
                const b = s?.b
                if (!Number.isFinite(a) || !Number.isFinite(b)) return ''
                return `${a}-${b}`
            }
            return {
                set1: toStr(parsed[0]) || '',
                set2: toStr(parsed[1]) || '',
                set3: toStr(parsed[2]) || '',
            }
        } catch {
            return { set1: '', set2: '', set3: '' }
        }
    }

    function buildSetsPayload(entry) {
        const s1 = String(entry?.set1 || '').trim()
        const s2 = String(entry?.set2 || '').trim()
        const s3 = String(entry?.set3 || '').trim()

        const any = s1 || s2 || s3
        if (!any) return { ok: true, shouldSend: false, sets: null }

        // Si empieza a cargar, exigimos 2 o 3 sets
        if (!s1 || !s2) {
            return { ok: false, message: 'Debés cargar Set 1 y Set 2 (y Set 3 si hace falta)' }
        }

        const sets = [s1, s2]
        if (s3) sets.push(s3)

        return { ok: true, shouldSend: true, sets }
    }

    function formatScheduleLabel(value) {
        if (!value) return ''
        const d = parseDateValue(value)
        if (!d) return ''

        try {
            const fmt = new Intl.DateTimeFormat('es-AR', {
                weekday: 'long',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
            })
            const s = fmt.format(d)
            return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : ''
        } catch {
            return ''
        }
    }

    function toDatetimeLocalValue(value) {
        if (!value) return ''
        const d = parseDateValue(value)
        if (!d) return ''

        const pad = (n) => String(n).padStart(2, '0')
        const yyyy = d.getFullYear()
        const mm = pad(d.getMonth() + 1)
        const dd = pad(d.getDate())
        const hh = pad(d.getHours())
        const min = pad(d.getMinutes())
        return `${yyyy}-${mm}-${dd}T${hh}:${min}`
    }

    function parseDateValue(value) {
        if (!value) return null

        if (value instanceof Date) {
            return Number.isFinite(value.getTime()) ? value : null
        }

        if (typeof value === 'string') {
            const raw = value.trim()
            // MySQL DATETIME típico: "YYYY-MM-DD HH:mm:ss" (sin zona)
            if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(raw)) {
                const d = new Date(raw.replace(' ', 'T'))
                return Number.isFinite(d.getTime()) ? d : null
            }
        }

        const d = new Date(value)
        return Number.isFinite(d.getTime()) ? d : null
    }

    const teamsById = useMemo(() => {
        const map = new Map()
        for (const t of teams) map.set(t.id, t)
        return map
    }, [teams])

    function teamLabel(teamId) {
        if (teamId == null) return 'Pendiente'
        const t = teamsById.get(teamId)
        return t ? `${t.player1Name} / ${t.player2Name}` : `Equipo #${teamId}`
    }

    function onChangeScore(matchId, field, value) {
        setScoresByMatchId((prev) => ({
            ...prev,
            [matchId]: {
                ...(prev[matchId] || { set1: '', set2: '', set3: '', scheduledAt: '', court: '' }),
                [field]: value,
            },
        }))
    }

    async function save(matchId) {
        setError(null)
        const entry = scoresByMatchId[matchId] || { set1: '', set2: '', set3: '' }

        const body = {}

        const setsPayload = buildSetsPayload(entry)
        if (!setsPayload.ok) {
            setError(setsPayload.message)
            toast.error(setsPayload.message)
            return
        }
        if (setsPayload.shouldSend) {
            body.sets = setsPayload.sets
        }

        if ('scheduledAt' in entry) {
            // Mandamos el valor local (YYYY-MM-DDTHH:MM) para que el backend lo interprete como local
            body.scheduledAt = entry.scheduledAt ? String(entry.scheduledAt) : null
        }

        if ('court' in entry) {
            body.court = entry.court ? String(entry.court) : null
        }

        setBusyId(matchId)
        try {
            await api.put(`/matches/${matchId}`, body)

            const cat = effectiveCategory
            const url = cat
                ? `/matches?tournamentId=${encodeURIComponent(id)}&category=${encodeURIComponent(cat)}`
                : `/matches?tournamentId=${encodeURIComponent(id)}`
            const { data } = await api.get(url)
            setMatches(data || [])
            toast.success('Resultado guardado')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo guardar el resultado'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusyId(null)
        }
    }

    return (
        <div className="container">
            <h1>Partidos</h1>
            <p className="muted">Torneo #{id}</p>

            {categoryOptions.length > 0 ? (
                <div className="actions" style={{ marginTop: 8, justifyContent: 'flex-start' }}>
                    <label className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        Categoría
                        <select value={effectiveCategory} onChange={(e) => applyCategory(e.target.value)} disabled={loading || categoryOptions.length <= 1}>
                            {categoryOptions.map((c) => (
                                <option key={c} value={c}>
                                    {c}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            ) : null}

            {error ? <p className="error">{error}</p> : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && matches.length === 0 ? <div className="card">No hay partidos cargados para esta categoría.</div> : null}

            {!loading && matches.length > 0 ? (
                <div className="list">
                    {matches.map((m) => {
                        const scores = scoresByMatchId[m.id] || { set1: '', set2: '', set3: '' }
                        const scheduleLabel = formatScheduleLabel(m.scheduledAt)
                        return (
                            <div key={m.id} className="card">
                                <div className="title mb-2">{roundLabel(m.round)}</div>
                                <div className="row mb-2">
                                    <div>
                                        {teamLabel(m.team1Id)} vs {teamLabel(m.team2Id)}
                                    </div>
                                    <div className="muted">
                                        {m.setsJson ? 'Resultado cargado' : (m.score1 != null && m.score2 != null ? `${m.score1}-${m.score2}` : 'Pendiente')}
                                    </div>
                                </div>

                                {scheduleLabel ? (
                                    <div className="muted" style={{ marginTop: -6, marginBottom: 8 }}>
                                        {scheduleLabel}
                                    </div>
                                ) : null}

                                <div className="flex flex-wrap items-center gap-2 mb-2">
                                    <input
                                        type="datetime-local"
                                        value={scores.scheduledAt || ''}
                                        onChange={(e) => onChangeScore(m.id, 'scheduledAt', e.target.value)}
                                        className="w-[220px]"
                                        aria-label="Fecha y hora"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Cancha"
                                        value={scores.court || ''}
                                        onChange={(e) => onChangeScore(m.id, 'court', e.target.value)}
                                        className="w-[140px]"
                                        aria-label="Cancha"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        type="text"
                                        placeholder="Set 1 (ej: 6-4)"
                                        value={scores.set1}
                                        onChange={(e) => onChangeScore(m.id, 'set1', e.target.value)}
                                        className="w-[140px]"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Set 2 (ej: 6-4)"
                                        value={scores.set2}
                                        onChange={(e) => onChangeScore(m.id, 'set2', e.target.value)}
                                        className="w-[140px]"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Set 3 (si hace falta)"
                                        value={scores.set3}
                                        onChange={(e) => onChangeScore(m.id, 'set3', e.target.value)}
                                        className="w-[160px]"
                                    />
                                    <button className="btn" onClick={() => save(m.id)} disabled={busyId === m.id}>
                                        {busyId === m.id ? 'Guardando…' : 'Guardar'}
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            ) : null}
        </div>
    )
}
