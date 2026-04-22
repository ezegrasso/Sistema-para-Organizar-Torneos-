import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

function pad2(n) {
    return String(n).padStart(2, '0')
}

const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i))
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i))

function normalizeTimeInput(value) {
    const raw = String(value || '').trim()
    if (!raw) return null

    // 18 -> 18:00
    if (/^\d{1,2}$/.test(raw)) {
        const h = Number(raw)
        if (!Number.isInteger(h) || h < 0 || h > 23) return null
        return `${pad2(h)}:00`
    }

    // 830 / 0830 / 1800 -> 08:30 / 18:00
    if (/^\d{3,4}$/.test(raw)) {
        const digits = raw.padStart(4, '0')
        const h = Number(digits.slice(0, 2))
        const m = Number(digits.slice(2, 4))
        if (!Number.isInteger(h) || !Number.isInteger(m)) return null
        if (h < 0 || h > 23) return null
        if (m < 0 || m > 59) return null
        return `${pad2(h)}:${pad2(m)}`
    }

    // 18:0 / 18.00 / 8:30
    const m = /^\s*(\d{1,2})\s*[:\.]\s*(\d{1,2})\s*$/.exec(raw)
    if (m) {
        const h = Number(m[1])
        const mm = Number(m[2])
        if (!Number.isInteger(h) || !Number.isInteger(mm)) return null
        if (h < 0 || h > 23) return null
        if (mm < 0 || mm > 59) return null
        return `${pad2(h)}:${pad2(mm)}`
    }

    // HH:mm ya válido
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) return raw

    return null
}

function normalizeOrFallbackTime(value, fallback) {
    const normalized = normalizeTimeInput(value)
    if (normalized) return normalized
    return normalizeTimeInput(fallback) || '00:00'
}

function TimeDropdown({ value, onChange, disabled, fallback = '00:00' }) {
    const normalized = normalizeOrFallbackTime(value, fallback)
    const [hhRaw, mmRaw] = String(normalized).split(':')
    const hh = HOURS.includes(hhRaw) ? hhRaw : '00'
    const mm = MINUTES.includes(mmRaw) ? mmRaw : '00'

    return (
        <div className="timeDropdown" role="group" aria-label="Hora">
            <select
                value={hh}
                onChange={(e) => onChange(`${e.target.value}:${mm}`)}
                disabled={disabled}
                aria-label="Hora"
            >
                {HOURS.map((h) => (
                    <option key={h} value={h}>
                        {h}
                    </option>
                ))}
            </select>
            <span className="timeSep">:</span>
            <select
                value={mm}
                onChange={(e) => onChange(`${hh}:${e.target.value}`)}
                disabled={disabled}
                aria-label="Minutos"
            >
                {MINUTES.map((m) => (
                    <option key={m} value={m}>
                        {m}
                    </option>
                ))}
            </select>
        </div>
    )
}

export function GroupViewPage() {
    const { id } = useParams()
    const [searchParams, setSearchParams] = useSearchParams()
    const tab = searchParams.get('tab') || 'groups'
    const urlCategory = String(searchParams.get('category') || '').trim()

    const isValidTournamentId = /^[1-9]\d*$/.test(String(id || ''))

    const { user } = useAuth()
    const isAdmin = user?.role === 'admin' || user?.role === 'organizer'
    const toast = useToast()

    const [registrations, setRegistrations] = useState([])
    const [matches, setMatches] = useState([])

    const [tournament, setTournament] = useState(null)

    const [scheduleCourtsCount, setScheduleCourtsCount] = useState('')
    const [scheduleSlotMinutes, setScheduleSlotMinutes] = useState('80')

    const [selectedCategory, setSelectedCategory] = useState('')

    const [signupOpen, setSignupOpen] = useState(false)
    const [signupBusy, setSignupBusy] = useState(false)
    const [signupCategory, setSignupCategory] = useState('')
    const [player1Name, setPlayer1Name] = useState('')
    const [player2Name, setPlayer2Name] = useState('')
    const [player1Phone, setPlayer1Phone] = useState('')
    const [player2Phone, setPlayer2Phone] = useState('')
    const [signupAvailability, setSignupAvailability] = useState([{ day: 'mon', start: '18:00', end: '22:00' }])

    const [editOpen, setEditOpen] = useState(false)
    const [editBusy, setEditBusy] = useState(false)
    const [editRegistration, setEditRegistration] = useState(null)
    const [editCategory, setEditCategory] = useState('')
    const [editPlayer1Name, setEditPlayer1Name] = useState('')
    const [editPlayer2Name, setEditPlayer2Name] = useState('')
    const [editPlayer1Phone, setEditPlayer1Phone] = useState('')
    const [editPlayer2Phone, setEditPlayer2Phone] = useState('')
    const [editAvailability, setEditAvailability] = useState([{ day: 'mon', start: '18:00', end: '22:00' }])

    const DAYS = [
        { value: 'mon', label: 'Lunes' },
        { value: 'tue', label: 'Martes' },
        { value: 'wed', label: 'Miércoles' },
        { value: 'thu', label: 'Jueves' },
        { value: 'fri', label: 'Viernes' },
        { value: 'sat', label: 'Sábado' },
        { value: 'sun', label: 'Domingo' },
    ]

    const [groups, setGroups] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [busy, setBusy] = useState(false)

    function syncScheduleConfigFromTournament(t) {
        const cc = t?.courtsCount
        const sm = t?.slotMinutes

        setScheduleCourtsCount(cc === undefined || cc === null ? '' : String(cc))
        setScheduleSlotMinutes(sm === undefined || sm === null ? '80' : String(sm))
    }

    function parseTournamentCategories(raw) {
        return String(raw || '')
            .split(' - ')
            .map((s) => String(s || '').trim())
            .filter(Boolean)
    }

    const categoryOptions = tournament?.category ? parseTournamentCategories(tournament.category) : []
    const effectiveCategory = selectedCategory || categoryOptions[0] || ''

    useEffect(() => {
        let mounted = true

        if (!isValidTournamentId) {
            setRegistrations([])
            setGroups([])
            setMatches([])
            setTournament(null)
            setSelectedCategory('')
            setError('ID de torneo inválido')
            setLoading(false)
            return () => {
                mounted = false
            }
        }

        async function load() {
            setError(null)
            setLoading(true)
            try {
                if (isAdmin) {
                    const tRes = await api.get(`/tournaments/${encodeURIComponent(id)}`)
                    const t = tRes.data || null
                    const opts = t?.category ? parseTournamentCategories(t.category) : []
                    const defaultCat = opts[0] || ''
                    const catToUse = (urlCategory && opts.includes(urlCategory))
                        ? urlCategory
                        : ((selectedCategory && opts.includes(selectedCategory)) ? selectedCategory : defaultCat)

                    if (opts.length > 1 && catToUse && urlCategory !== catToUse) {
                        const next = new URLSearchParams(searchParams)
                        next.set('category', catToUse)
                        setSearchParams(next, { replace: true })
                    }

                    const qs = catToUse ? `?category=${encodeURIComponent(catToUse)}` : ''
                    const matchesQs = catToUse ? `&category=${encodeURIComponent(catToUse)}` : ''
                    const [regsRes, groupsRes, matchesRes] = await Promise.all([
                        api.get(`/tournaments/${encodeURIComponent(id)}/registrations${qs}`),
                        api.get(`/tournaments/${encodeURIComponent(id)}/groups${qs}`),
                        api.get(`/matches?tournamentId=${encodeURIComponent(id)}${matchesQs}`),
                    ])
                    if (!mounted) return

                    setRegistrations(regsRes.data || [])
                    setGroups(groupsRes.data || [])
                    setMatches(matchesRes.data || [])
                    setTournament(t)
                    syncScheduleConfigFromTournament(t)
                    setSelectedCategory(catToUse)
                } else {
                    const tRes = await api.get(`/tournaments/${encodeURIComponent(id)}`)
                    const t = tRes.data || null
                    const opts = t?.category ? parseTournamentCategories(t.category) : []
                    const defaultCat = opts[0] || ''

                    if (opts.length > 1 && defaultCat && urlCategory !== defaultCat) {
                        const next = new URLSearchParams(searchParams)
                        next.set('category', defaultCat)
                        setSearchParams(next, { replace: true })
                    }

                    const qs = defaultCat ? `?category=${encodeURIComponent(defaultCat)}` : ''
                    const matchesQs = defaultCat ? `&category=${encodeURIComponent(defaultCat)}` : ''
                    const [groupsRes, matchesRes] = await Promise.all([
                        api.get(`/tournaments/${encodeURIComponent(id)}/groups${qs}`),
                        api.get(`/matches?tournamentId=${encodeURIComponent(id)}${matchesQs}`),
                    ])
                    if (!mounted) return
                    setRegistrations([])
                    setGroups(groupsRes.data || [])
                    setMatches(matchesRes.data || [])
                    setTournament(t)
                    setSelectedCategory(defaultCat)
                }
            } catch (err) {
                const msg = err?.response?.data?.message || 'Error cargando datos'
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
    }, [id, isAdmin, isValidTournamentId])

    async function reload() {
        setError(null)

        try {
            if (isAdmin) {
                const tRes = await api.get(`/tournaments/${encodeURIComponent(id)}`)
                const t = tRes.data || null
                const opts = t?.category ? parseTournamentCategories(t.category) : []
                const defaultCat = opts[0] || ''
                const catToUse = (urlCategory && opts.includes(urlCategory))
                    ? urlCategory
                    : ((selectedCategory && opts.includes(selectedCategory)) ? selectedCategory : defaultCat)

                if (opts.length > 1 && catToUse && urlCategory !== catToUse) {
                    const next = new URLSearchParams(searchParams)
                    next.set('category', catToUse)
                    setSearchParams(next, { replace: true })
                }

                const qs = catToUse ? `?category=${encodeURIComponent(catToUse)}` : ''
                const matchesQs = catToUse ? `&category=${encodeURIComponent(catToUse)}` : ''
                const [regsRes, groupsRes, matchesRes] = await Promise.all([
                    api.get(`/tournaments/${encodeURIComponent(id)}/registrations${qs}`),
                    api.get(`/tournaments/${encodeURIComponent(id)}/groups${qs}`),
                    api.get(`/matches?tournamentId=${encodeURIComponent(id)}${matchesQs}`),
                ])
                setRegistrations(regsRes.data || [])
                setGroups(groupsRes.data || [])
                setMatches(matchesRes.data || [])
                setTournament(t)
                syncScheduleConfigFromTournament(t)
                setSelectedCategory(catToUse)
            } else {
                const tRes = await api.get(`/tournaments/${encodeURIComponent(id)}`)
                const t = tRes.data || null
                const opts = t?.category ? parseTournamentCategories(t.category) : []
                const defaultCat = opts[0] || ''

                if (opts.length > 1 && defaultCat && urlCategory !== defaultCat) {
                    const next = new URLSearchParams(searchParams)
                    next.set('category', defaultCat)
                    setSearchParams(next, { replace: true })
                }

                const qs = defaultCat ? `?category=${encodeURIComponent(defaultCat)}` : ''
                const matchesQs = defaultCat ? `&category=${encodeURIComponent(defaultCat)}` : ''
                const [groupsRes, matchesRes] = await Promise.all([
                    api.get(`/tournaments/${encodeURIComponent(id)}/groups${qs}`),
                    api.get(`/matches?tournamentId=${encodeURIComponent(id)}${matchesQs}`),
                ])
                setGroups(groupsRes.data || [])
                setMatches(matchesRes.data || [])
                setTournament(t)
                setSelectedCategory(defaultCat)
            }
            return true
        } catch (err) {
            const msg = err?.response?.data?.message || 'Error recargando datos'
            setError(msg)
            toast.error(msg)
            return false
        }
    }

    async function refresh() {
        toast.info('Recargando…', { durationMs: 1500 })
        const ok = await reload()
        if (ok) toast.success('Actualizado', { durationMs: 1800 })
    }

    async function applyCategory(nextCategory) {
        const cat = String(nextCategory || '').trim()
        setSelectedCategory(cat)
        if (!isAdmin) return

        const next = new URLSearchParams(searchParams)
        if (cat) next.set('category', cat)
        else next.delete('category')
        setSearchParams(next, { replace: true })

        setError(null)
        setLoading(true)
        try {
            const qs = cat ? `?category=${encodeURIComponent(cat)}` : ''
            const matchesQs = cat ? `&category=${encodeURIComponent(cat)}` : ''
            const [regsRes, groupsRes, matchesRes] = await Promise.all([
                api.get(`/tournaments/${encodeURIComponent(id)}/registrations${qs}`),
                api.get(`/tournaments/${encodeURIComponent(id)}/groups${qs}`),
                api.get(`/matches?tournamentId=${encodeURIComponent(id)}${matchesQs}`),
            ])
            setRegistrations(regsRes.data || [])
            setGroups(groupsRes.data || [])
            setMatches(matchesRes.data || [])
        } catch (err) {
            const msg = err?.response?.data?.message || 'Error cargando datos'
            setError(msg)
            toast.error(msg)
        } finally {
            setLoading(false)
        }
    }

    const teamsById = useMemo(() => {
        const map = new Map()
        for (const r of registrations || []) {
            const t = r?.Team
            if (t?.id != null) map.set(t.id, t)
        }
        for (const g of groups || []) {
            for (const t of g?.teams || []) {
                if (t?.id != null) map.set(t.id, t)
            }
        }
        return map
    }, [registrations, groups])

    function teamLabelById(teamId) {
        if (teamId == null) return 'Pendiente'
        const t = teamsById.get(teamId)
        return t ? `${t.player1Name} / ${t.player2Name}` : `Equipo #${teamId}`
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

    function formatScheduleLabel(scheduledAt, court) {
        const d = parseDateValue(scheduledAt)
        let datePart = ''
        if (d) {
            try {
                const fmt = new Intl.DateTimeFormat('es-AR', {
                    weekday: 'short',
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                })
                datePart = fmt.format(d)
            } catch {
                datePart = ''
            }
        }

        const parts = []
        if (datePart) parts.push(datePart)
        if (court) parts.push(`Cancha ${court}`)
        return parts.join(' · ')
    }

    function formatDayTimeShort(scheduledAt) {
        const d = parseDateValue(scheduledAt)
        if (!d) return ''

        const days = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']
        const day = days[d.getDay()] || ''
        const hh = pad2(d.getHours())
        const mm = pad2(d.getMinutes())
        return `${day} ${hh}:${mm}`.trim()
    }

    function formatSetsSummary(setsJson) {
        if (!setsJson) return ''
        try {
            const parsed = JSON.parse(setsJson)
            if (!Array.isArray(parsed) || parsed.length === 0) return ''
            const items = parsed
                .map((s) => {
                    const a = s?.a
                    const b = s?.b
                    if (!Number.isFinite(a) || !Number.isFinite(b)) return ''
                    return `${a}-${b}`
                })
                .filter(Boolean)
            return items.join(' ')
        } catch {
            return ''
        }
    }

    const groupMatchesByGroupName = useMemo(() => {
        const map = new Map()
        const cat = String(effectiveCategory || '').trim()

        for (const m of matches || []) {
            const round = String(m?.round || '')
            if (!round.startsWith('group:')) continue

            if (cat) {
                // Preferimos filtrar por categoría cuando existe (y tolerar legacy null)
                if (m?.category != null && String(m.category) !== cat) continue
            }

            const groupName = round.slice('group:'.length)
            if (!map.has(groupName)) map.set(groupName, [])
            map.get(groupName).push(m)
        }

        for (const list of map.values()) {
            list.sort((a, b) => {
                const da = parseDateValue(a?.scheduledAt)
                const db = parseDateValue(b?.scheduledAt)
                const aHas = Boolean(da)
                const bHas = Boolean(db)
                if (aHas !== bHas) return aHas ? -1 : 1
                const ta = da ? da.getTime() : 0
                const tb = db ? db.getTime() : 0
                if (ta !== tb) return ta - tb
                return Number(a?.id || 0) - Number(b?.id || 0)
            })
        }

        return map
    }, [matches, effectiveCategory])

    function teamLabel(t) {
        if (!t) return 'Equipo'
        return `${t.player1Name} / ${t.player2Name}`
    }

    function dayLabel(value) {
        const map = {
            mon: 'Lun',
            tue: 'Mar',
            wed: 'Mié',
            thu: 'Jue',
            fri: 'Vie',
            sat: 'Sáb',
            sun: 'Dom',
        }
        return map[value] || value
    }

    function availabilityLabel(availabilityJson) {
        if (!availabilityJson) return ''
        try {
            const parsed = JSON.parse(availabilityJson)
            if (!Array.isArray(parsed) || parsed.length === 0) return ''
            return parsed
                .map((b) => `${dayLabel(b?.day)} ${b?.start || ''}-${b?.end || ''}`.trim())
                .filter(Boolean)
                .join(' · ')
        } catch {
            return ''
        }
    }

    function parseAvailability(availabilityJson) {
        if (!availabilityJson) return []
        try {
            const parsed = JSON.parse(availabilityJson)
            if (!Array.isArray(parsed)) return []
            return parsed
                .map((b) => ({
                    day: String(b?.day || ''),
                    start: String(b?.start || ''),
                    end: String(b?.end || ''),
                }))
                .filter((b) => b.day && b.start && b.end)
        } catch {
            return []
        }
    }

    function groupNameForTeamId(teamId) {
        if (!teamId) return ''
        for (const g of groups || []) {
            const teams = g?.teams || []
            if (teams.some((t) => String(t.id) === String(teamId))) {
                return g?.name ? `Zona ${g.name}` : ''
            }
        }
        return ''
    }

    function openSignup() {
        setSignupCategory(effectiveCategory)
        setPlayer1Name('')
        setPlayer2Name('')
        setPlayer1Phone('')
        setPlayer2Phone('')
        setSignupAvailability([{ day: 'mon', start: '18:00', end: '22:00' }])
        setSignupOpen(true)
    }

    function openEdit(reg) {
        const r = reg || null
        setEditRegistration(r)
        setEditCategory(r?.category || effectiveCategory)
        setEditPlayer1Name(r?.Team?.player1Name || '')
        setEditPlayer2Name(r?.Team?.player2Name || '')
        setEditPlayer1Phone(r?.Team?.player1Phone || '')
        setEditPlayer2Phone(r?.Team?.player2Phone || '')

        const parsed = parseAvailability(r?.availabilityJson)
        setEditAvailability(parsed.length > 0 ? parsed : [{ day: 'mon', start: '18:00', end: '22:00' }])
        setEditOpen(true)
    }

    function closeEdit(force = false) {
        if (editBusy && !force) return
        setEditOpen(false)
        setEditRegistration(null)
    }

    function updateEditAvailability(idx, patch) {
        setEditAvailability((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)))
    }

    function addEditAvailability() {
        setEditAvailability((prev) => [...prev, { day: 'mon', start: '18:00', end: '22:00' }])
    }

    function removeEditAvailability(idx) {
        setEditAvailability((prev) => prev.filter((_, i) => i !== idx))
    }

    async function submitEdit() {
        if (!editRegistration?.id) return

        const p1 = String(editPlayer1Name || '').trim()
        const p2 = String(editPlayer2Name || '').trim()
        const ph1 = String(editPlayer1Phone || '').trim()
        const ph2 = String(editPlayer2Phone || '').trim()

        if (!p1 || !p2) {
            toast.error('Completá los nombres de ambos jugadores')
            return
        }
        if (!Array.isArray(editAvailability) || editAvailability.length === 0) {
            toast.error('Agregá al menos un horario de disponibilidad')
            return
        }

        const cat = String(editCategory || '').trim()
        if (!cat) {
            toast.error('Seleccioná una categoría')
            return
        }

        setEditBusy(true)
        setError(null)
        try {
            await api.patch(
                `/tournaments/${encodeURIComponent(id)}/registrations/${encodeURIComponent(editRegistration.id)}/details`,
                {
                    category: cat,
                    player1Name: p1,
                    player2Name: p2,
                    player1Phone: ph1 || null,
                    player2Phone: ph2 || null,
                    availability: editAvailability,
                }
            )
            await reload()
            toast.success('Inscripción actualizada')
            closeEdit(true)
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo actualizar la inscripción'
            setError(msg)
            toast.error(msg)
        } finally {
            setEditBusy(false)
        }
    }

    function closeSignup(force = false) {
        if (signupBusy && !force) return
        setSignupOpen(false)
    }

    function updateSignupAvailability(idx, patch) {
        setSignupAvailability((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)))
    }

    function addSignupAvailability() {
        setSignupAvailability((prev) => [...prev, { day: 'mon', start: '18:00', end: '22:00' }])
    }

    function removeSignupAvailability(idx) {
        setSignupAvailability((prev) => prev.filter((_, i) => i !== idx))
    }

    async function submitSignup() {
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
            toast.error('Completá los nombres de ambos jugadores')
            return
        }

        if (!Array.isArray(signupAvailability) || signupAvailability.length === 0) {
            toast.error('Agregá al menos un horario de disponibilidad')
            return
        }

        setSignupBusy(true)
        setError(null)
        try {
            await api.post(`/tournaments/${encodeURIComponent(id)}/registrations/with-team`, {
                category: cat,
                player1Name: p1,
                player2Name: p2,
                player1Phone: ph1 || null,
                player2Phone: ph2 || null,
                availability: signupAvailability,
            })
            await reload()
            toast.success('Pareja inscripta')
            closeSignup(true)
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo inscribir'
            setError(msg)
            toast.error(msg)
        } finally {
            setSignupBusy(false)
        }
    }

    async function removeRegistration(registrationId) {
        if (!isAdmin) return
        const ok = window.confirm('¿Querés quitar esta inscripción?')
        if (!ok) return
        setBusy(true)
        setError(null)
        try {
            await api.delete(`/tournaments/${encodeURIComponent(id)}/registrations/${registrationId}`)
            await reload()
            toast.success('Inscripción quitada')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo eliminar la inscripción'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    async function generateGroups() {
        if (!isAdmin) return
        const ok = window.confirm('¿Generar grupos? Esto puede reordenar las inscripciones en nuevos grupos.')
        if (!ok) return
        if (!effectiveCategory) {
            toast.error('Seleccioná una categoría')
            return
        }
        setBusy(true)
        setError(null)
        try {
            await api.post(`/tournaments/${encodeURIComponent(id)}/groups/generate?category=${encodeURIComponent(effectiveCategory)}`, {})
            await reload()
            toast.success('Grupos generados')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudieron generar los grupos'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    async function resetCategoryData() {
        if (!isAdmin) return
        if (!effectiveCategory) {
            toast.error('Seleccioná una categoría')
            return
        }

        const ok = window.confirm(
            `¿Resetear la categoría “${effectiveCategory}”?\n\nEsto borrará zonas/standings y partidos (fase de grupos + eliminatorias) de esta categoría.\nNo borra inscriptos.`
        )
        if (!ok) return

        setBusy(true)
        setError(null)
        try {
            await api.post(`/tournaments/${encodeURIComponent(id)}/reset?category=${encodeURIComponent(effectiveCategory)}`)
            await reload()
            toast.success('Categoría reseteada')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo resetear la categoría'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    async function scheduleGroupMatches() {
        if (!isAdmin) return
        if (!effectiveCategory) {
            toast.error('Seleccioná una categoría')
            return
        }

        const st = '09:00'

        const ccRaw = String(scheduleCourtsCount || '').trim()
        const courtsCountValue = ccRaw === '' ? null : Number(ccRaw)
        if (ccRaw !== '' && (!Number.isInteger(courtsCountValue) || courtsCountValue < 1 || courtsCountValue > 50)) {
            toast.error('Cantidad de canchas inválida (1 a 50, o vacío para usar las del club)')
            return
        }

        const smRaw = String(scheduleSlotMinutes || '').trim()
        const slotMinutesValue = Number(smRaw)
        if (!Number.isInteger(slotMinutesValue) || slotMinutesValue < 1 || slotMinutesValue > 24 * 60) {
            toast.error('Duración por partido inválida (en minutos)')
            return
        }

        const dateLabel = tournament?.date ? String(tournament.date) : ''
        const courtsLabel = courtsCountValue === null ? 'club' : String(courtsCountValue)
        const ok = window.confirm(
            `¿Programar partidos?\n\nInicio: ${dateLabel} ${st}\nDuración: ${slotMinutesValue} min\nCanchas: ${courtsLabel}\n\nEsto reemplazará los partidos existentes de grupos.`
        )
        if (!ok) return

        setBusy(true)
        setError(null)
        try {
            // Persistimos la configuración del torneo para que el backend la use como default
            const needsUpdate = Boolean(
                tournament
                && (
                    String(tournament.startTime || '09:00') !== st
                    || Number(tournament.slotMinutes || 80) !== slotMinutesValue
                    || (tournament.courtsCount === null || tournament.courtsCount === undefined
                        ? courtsCountValue !== null
                        : Number(tournament.courtsCount) !== Number(courtsCountValue))
                )
            )

            if (needsUpdate) {
                await api.put(`/tournaments/${encodeURIComponent(id)}`, {
                    courtsCount: courtsCountValue,
                    startTime: st,
                    slotMinutes: slotMinutesValue,
                })
            }

            const { data } = await api.post(`/tournaments/${encodeURIComponent(id)}/groups/schedule?category=${encodeURIComponent(effectiveCategory)}`, {
                replaceExisting: true,
            })
            await reload()

            const scheduledCount = Number(data?.scheduledCount)
            const unscheduledCount = Number(data?.unscheduledCount)
            if (Number.isFinite(unscheduledCount) && unscheduledCount > 0) {
                toast.info(
                    `Programados: ${Number.isFinite(scheduledCount) ? scheduledCount : '-'} · Pendientes: ${unscheduledCount}. Revisá la lista de partidos más abajo.`,
                    { durationMs: 5000 }
                )
            } else {
                toast.success('Partidos programados. Ver más abajo')
            }
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudieron programar los partidos'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    async function saveScheduleConfig() {
        if (!isAdmin) return
        if (!tournament) return

        const st = '09:00'

        const ccRaw = String(scheduleCourtsCount || '').trim()
        const courtsCountValue = ccRaw === '' ? null : Number(ccRaw)
        if (ccRaw !== '' && (!Number.isInteger(courtsCountValue) || courtsCountValue < 1 || courtsCountValue > 50)) {
            toast.error('Cantidad de canchas inválida (1 a 50, o vacío para usar las del club)')
            return
        }

        const smRaw = String(scheduleSlotMinutes || '').trim()
        const slotMinutesValue = Number(smRaw)
        if (!Number.isInteger(slotMinutesValue) || slotMinutesValue < 1 || slotMinutesValue > 24 * 60) {
            toast.error('Duración por partido inválida (en minutos)')
            return
        }

        setBusy(true)
        setError(null)
        try {
            await api.put(`/tournaments/${encodeURIComponent(id)}`, {
                courtsCount: courtsCountValue,
                startTime: st,
                slotMinutes: slotMinutesValue,
            })
            await reload()
            toast.success('Programación guardada')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo guardar la programación'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="container">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h1 className="uppercase tracking-wide font-extrabold">{tab === 'registration' ? 'Inscripción' : tab === 'ranking' ? 'Ranking' : 'Fase de grupos y partidos'}</h1>
                    <p className="muted">Torneo #{id}</p>
                </div>
                <div className="actions">
                    {isAdmin && categoryOptions.length > 0 ? (
                        <label className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            Categoría
                            <select
                                value={effectiveCategory}
                                onChange={(e) => applyCategory(e.target.value)}
                                disabled={busy || loading || categoryOptions.length <= 1}
                            >
                                {categoryOptions.map((c) => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ) : null}
                    {isAdmin && tab === 'registration' ? (
                        <div className="pill muted" aria-label="Cantidad de parejas inscriptas">
                            Parejas: {loading ? '…' : registrations.length}
                        </div>
                    ) : null}
                    <button className="btn" onClick={refresh} disabled={busy || loading} type="button">
                        Recargar
                    </button>
                </div>
            </div>

            {error ? <p className="error">{error}</p> : null}

            {isAdmin && tab === 'registration' ? (
                <div className="card mb-3 shadow-sm">
                    <div className="row" style={{ alignItems: 'center' }}>
                        <div>
                            <div className="title uppercase tracking-wide">Inscripción</div>
                            <div className="muted" style={{ marginTop: 4 }}>
                                {effectiveCategory ? `${effectiveCategory} · ` : ''}
                                {tournament?.status ? `Estado: ${tournament.status}` : 'Estado: -'}
                            </div>
                        </div>
                        <div className="actions">
                            <button
                                className="btn primary"
                                type="button"
                                onClick={openSignup}
                                disabled={busy}
                            >
                                + Inscribir Pareja
                            </button>
                            <button className="btn" type="button" onClick={generateGroups} disabled={busy || registrations.length < 2}>
                                Zonas
                            </button>
                        </div>
                    </div>

                    <div className="card" style={{ marginTop: 12, padding: 0 }}>
                        <div className="row" style={{ padding: 12, borderBottom: '1px solid rgba(0,0,0,0.08)', fontWeight: 700 }}>
                            <div style={{ flex: 3 }}>Jugadores</div>
                            <div style={{ flex: 1, textAlign: 'center' }}>Zona</div>
                            <div style={{ flex: 1, textAlign: 'center' }}>Pago J1</div>
                            <div style={{ flex: 1, textAlign: 'center' }}>Pago J2</div>
                            <div style={{ flex: 1, textAlign: 'right' }}>Acciones</div>
                        </div>

                        {registrations.length === 0 ? (
                            <div style={{ padding: 16, textAlign: 'center' }} className="muted">
                                No hay parejas inscriptas.
                            </div>
                        ) : (
                            <div>
                                {registrations.map((r) => {
                                    const zone = groupNameForTeamId(r.teamId)
                                    const p1Paid = Boolean(r.paidPlayer1)
                                    const p2Paid = Boolean(r.paidPlayer2)

                                    async function togglePaid(which) {
                                        if (busy) return
                                        setBusy(true)
                                        setError(null)
                                        try {
                                            await api.patch(`/tournaments/${encodeURIComponent(id)}/registrations/${encodeURIComponent(r.id)}`, {
                                                [which]: which === 'paidPlayer1' ? !p1Paid : !p2Paid,
                                            })
                                            await reload()
                                        } catch (err) {
                                            const msg = err?.response?.data?.message || 'No se pudo actualizar el pago'
                                            setError(msg)
                                            toast.error(msg)
                                        } finally {
                                            setBusy(false)
                                        }
                                    }

                                    return (
                                        <div
                                            key={r.id}
                                            className="row"
                                            style={{ padding: 12, borderBottom: '1px solid rgba(0,0,0,0.08)', alignItems: 'center' }}
                                        >
                                            <div style={{ flex: 3 }}>
                                                <div>{r.Team ? teamLabel(r.Team) : `Equipo #${r.teamId}`}</div>
                                                {r.Team?.player1Phone || r.Team?.player2Phone ? (
                                                    <div className="muted" style={{ marginTop: 2 }}>
                                                        Tel: {r.Team?.player1Phone || '-'} · {r.Team?.player2Phone || '-'}
                                                    </div>
                                                ) : null}
                                                {availabilityLabel(r.availabilityJson) ? (
                                                    <div className="muted" style={{ marginTop: 2 }}>
                                                        Disponibilidad: {availabilityLabel(r.availabilityJson)}
                                                    </div>
                                                ) : null}
                                            </div>
                                            <div style={{ flex: 1, textAlign: 'center' }} className="muted">
                                                {zone || '-'}
                                            </div>
                                            <div style={{ flex: 1, textAlign: 'center' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={p1Paid}
                                                    onChange={() => togglePaid('paidPlayer1')}
                                                    disabled={busy}
                                                    aria-label="Pago jugador 1"
                                                />
                                            </div>
                                            <div style={{ flex: 1, textAlign: 'center' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={p2Paid}
                                                    onChange={() => togglePaid('paidPlayer2')}
                                                    disabled={busy}
                                                    aria-label="Pago jugador 2"
                                                />
                                            </div>
                                            <div style={{ flex: 1, textAlign: 'right' }}>
                                                <div className="actions" style={{ justifyContent: 'flex-end' }}>
                                                    <button className="btn" type="button" onClick={() => openEdit(r)} disabled={busy}>
                                                        Editar
                                                    </button>
                                                    <button className="btn" onClick={() => removeRegistration(r.id)} disabled={busy}>
                                                        Quitar
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    <div className="card" style={{ marginTop: 12 }}>
                        <div className="row" style={{ alignItems: 'center' }}>
                            <div>
                                <div className="title uppercase tracking-wide">Todos los inscriptos</div>
                                <div className="muted" style={{ marginTop: 4 }}>
                                    Teléfonos y disponibilidad para coordinación.
                                </div>
                            </div>
                        </div>

                        {registrations.length === 0 ? (
                            <div className="muted" style={{ marginTop: 10 }}>
                                No hay parejas inscriptas.
                            </div>
                        ) : (
                            <div className="overflow-x-auto" style={{ marginTop: 10 }}>
                                <table className="w-full border-collapse">
                                    <thead>
                                        <tr>
                                            <th className="text-left p-2 text-sm font-semibold">Jugador 1</th>
                                            <th className="text-left p-2 text-sm font-semibold">Teléfono</th>
                                            <th className="text-left p-2 text-sm font-semibold">Jugador 2</th>
                                            <th className="text-left p-2 text-sm font-semibold">Teléfono</th>
                                            <th className="text-left p-2 text-sm font-semibold">Disponibilidad</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {registrations.map((r) => (
                                            <tr key={`contacts-${r.id}`} className="border-t border-black/10">
                                                <td className="p-2">{r.Team?.player1Name || '-'}</td>
                                                <td className="p-2">{r.Team?.player1Phone || '-'}</td>
                                                <td className="p-2">{r.Team?.player2Name || '-'}</td>
                                                <td className="p-2">{r.Team?.player2Phone || '-'}</td>
                                                <td className="p-2">{availabilityLabel(r.availabilityJson) || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            ) : null}

            {isAdmin && tab === 'groups' ? (
                <div className="card mb-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <div className="title uppercase tracking-wide">Acciones</div>
                            <p className="muted mt-1 mb-0">Generá grupos y programá partidos de la fase.</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button className="btn" onClick={generateGroups} disabled={busy || loading || registrations.length < 2}>
                                Generar grupos
                            </button>
                            <button className="btn" onClick={scheduleGroupMatches} disabled={busy || loading || !tournament || groups.length === 0}>
                                Programar partidos
                            </button>
                            <button className="btn" onClick={resetCategoryData} disabled={busy || loading}>
                                Reset categoría
                            </button>
                        </div>
                    </div>

                    <div className="card" style={{ marginTop: 12 }}>
                        <div className="row" style={{ alignItems: 'center' }}>
                            <div>
                                <div className="title uppercase tracking-wide">Programación</div>
                                <div className="muted" style={{ marginTop: 4 }}>
                                    Definí canchas y duración. Inicio fijo: 09:00.
                                </div>
                            </div>
                            <div className="actions">
                                <button className="btn" type="button" onClick={saveScheduleConfig} disabled={busy || loading || !tournament}>
                                    Guardar
                                </button>
                            </div>
                        </div>

                        <div className="grid" style={{ marginTop: 10 }}>
                            <label>
                                Cantidad de canchas (opcional)
                                <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    inputMode="numeric"
                                    placeholder="Vacío = usar las del club"
                                    value={scheduleCourtsCount}
                                    onChange={(e) => setScheduleCourtsCount(e.target.value)}
                                    disabled={busy || loading}
                                />
                            </label>
                            <label>
                                Duración por partido (min)
                                <input
                                    type="number"
                                    min={1}
                                    max={24 * 60}
                                    inputMode="numeric"
                                    value={scheduleSlotMinutes}
                                    onChange={(e) => setScheduleSlotMinutes(e.target.value)}
                                    disabled={busy || loading}
                                />
                            </label>
                        </div>
                    </div>
                </div>
            ) : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && groups.length === 0 ? <div className="card shadow-sm">No hay grupos generados para este torneo.</div> : null}

            {!loading && groups.length > 0 ? (
                <div className="list">
                    {groups.map((g) => (
                        <div key={g.id} className="card shadow-sm">
                            <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                                <div className="title uppercase tracking-wide">Zona {g.name}</div>
                                {effectiveCategory ? <div className="muted">Cat: {effectiveCategory}</div> : null}
                            </div>

                            {Number(g.availabilityConflicts) > 0 ? (
                                <div className="mb-2">
                                    <div className="muted">
                                        Conflictos de disponibilidad: {g.availabilityConflicts}
                                    </div>
                                    {Array.isArray(g.availabilityConflictsPairs) && g.availabilityConflictsPairs.length > 0 ? (
                                        <div className="muted">
                                            {g.availabilityConflictsPairs.slice(0, 6).map((p, idx) => {
                                                const a = (g.teams || []).find((t) => String(t.id) === String(p?.aTeamId))
                                                const b = (g.teams || []).find((t) => String(t.id) === String(p?.bTeamId))
                                                const aLabel = a ? `${a.player1Name} / ${a.player2Name}` : `Equipo #${p?.aTeamId}`
                                                const bLabel = b ? `${b.player1Name} / ${b.player2Name}` : `Equipo #${p?.bTeamId}`
                                                return (
                                                    <div key={`${p?.aTeamId}-${p?.bTeamId}-${idx}`}>
                                                        {aLabel} vs {bLabel}
                                                    </div>
                                                )
                                            })}
                                            {g.availabilityConflictsPairs.length > 6 ? (
                                                <div>…y {g.availabilityConflictsPairs.length - 6} más</div>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}

                            {tab === 'ranking' ? (
                                <div className="overflow-x-auto" style={{ marginTop: 10 }}>
                                    <table className="w-full border-collapse">
                                        <thead>
                                            <tr>
                                                <th className="text-left p-2 text-sm font-semibold">#</th>
                                                <th className="text-left p-2 text-sm font-semibold">Pareja</th>
                                                <th className="text-left p-2 text-sm font-semibold">Pts</th>
                                                <th className="text-left p-2 text-sm font-semibold">Ganados</th>
                                                <th className="text-left p-2 text-sm font-semibold">Dif.</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(g.standings || []).map((s, idx) => {
                                                const team = (g.teams || []).find((t) => t.id === s.teamId)
                                                const label = team
                                                    ? `${team.player1Name} / ${team.player2Name}`
                                                    : `Equipo #${s.teamId}`

                                                return (
                                                    <tr key={s.teamId} className="border-t border-black/10">
                                                        <td className="p-2">{idx + 1}</td>
                                                        <td className="p-2">{label}</td>
                                                        <td className="p-2">{s.points}</td>
                                                        <td className="p-2">{s.matchesWon}</td>
                                                        <td className="p-2">{s.gamesDiff}</td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="overflow-x-auto" style={{ marginTop: 10 }}>
                                    <table className="w-full border-collapse">
                                        <thead>
                                            <tr>
                                                <th className="text-left p-2 text-sm font-semibold">#</th>
                                                <th className="text-left p-2 text-sm font-semibold">Parejas</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(() => {
                                                const standings = Array.isArray(g.standings) && g.standings.length > 0 ? g.standings : null
                                                const ordered = standings
                                                    ? standings.map((s) => (g.teams || []).find((t) => t.id === s.teamId) || teamsById.get(s.teamId) || { id: s.teamId })
                                                    : (g.teams || [])

                                                return ordered.map((t, idx) => {
                                                    const label = t?.player1Name && t?.player2Name
                                                        ? `${t.player1Name} - ${t.player2Name}`
                                                        : (t?.id != null ? `Equipo #${t.id}` : 'Pendiente')
                                                    return (
                                                        <tr key={t?.id != null ? `zone-team-${g.id}-${t.id}` : `zone-team-${g.id}-${idx}`} className="border-t border-black/10">
                                                            <td className="p-2" style={{ width: 40 }}>{idx + 1}</td>
                                                            <td className="p-2">{label}</td>
                                                        </tr>
                                                    )
                                                })
                                            })()}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {tab === 'groups' ? (
                                <div style={{ marginTop: 12 }}>
                                    <div className="title uppercase tracking-wide" style={{ marginBottom: 6 }}>Partidos</div>
                                    {(() => {
                                        const items = groupMatchesByGroupName.get(String(g?.name || '')) || []
                                        if (!items.length) {
                                            return <div className="muted">No hay partidos programados para esta zona.</div>
                                        }

                                        const standings = Array.isArray(g.standings) && g.standings.length > 0 ? g.standings : null
                                        const ordered = standings
                                            ? standings.map((s) => (g.teams || []).find((t) => t.id === s.teamId) || teamsById.get(s.teamId) || { id: s.teamId })
                                            : (g.teams || [])

                                        const numById = new Map()
                                        for (let i = 0; i < ordered.length; i++) {
                                            const tid = ordered[i]?.id
                                            if (tid != null) numById.set(String(tid), i + 1)
                                        }

                                        return (
                                            <div className="overflow-x-auto">
                                                <table className="w-full border-collapse">
                                                    <thead>
                                                        <tr>
                                                            <th className="text-left p-2 text-sm font-semibold">VS</th>
                                                            <th className="text-left p-2 text-sm font-semibold">Día/hs</th>
                                                            <th className="text-left p-2 text-sm font-semibold">C</th>
                                                            <th className="text-left p-2 text-sm font-semibold">Resultados</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {items.map((m) => {
                                                            const n1 = m?.team1Id != null ? numById.get(String(m.team1Id)) : null
                                                            const n2 = m?.team2Id != null ? numById.get(String(m.team2Id)) : null

                                                            const vs = n1 && n2 ? `${n1}VS${n2}` : 'Pend.'
                                                            const diaHs = formatDayTimeShort(m?.scheduledAt)
                                                            const court = m?.court != null && String(m.court).trim() !== '' ? String(m.court) : ''
                                                            const setsSummary = formatSetsSummary(m?.setsJson)
                                                            const simpleScore = (m?.score1 != null && m?.score2 != null) ? `${m.score1}-${m.score2}` : ''
                                                            const result = setsSummary || simpleScore || ''

                                                            return (
                                                                <tr key={m.id} className="border-t border-black/10">
                                                                    <td className="p-2" style={{ width: 70 }}>{vs}</td>
                                                                    <td className="p-2" style={{ minWidth: 110 }}>{diaHs || 'Sin programar'}</td>
                                                                    <td className="p-2" style={{ width: 50 }}>{court || '-'}</td>
                                                                    <td className="p-2">{result}</td>
                                                                </tr>
                                                            )
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )
                                    })()}
                                </div>
                            ) : null}
                        </div>
                    ))}
                </div>
            ) : null}

            {signupOpen ? (
                <div className="modalOverlay" role="dialog" aria-modal="true" onClick={() => closeSignup(false)}>
                    <div className="card modalPanel" onClick={(e) => e.stopPropagation()}>
                        <div className="row" style={{ alignItems: 'flex-start' }}>
                            <div>
                                <div className="title">Inscribir Pareja</div>
                                <div className="muted">Torneo #{id}</div>
                            </div>
                            <div className="actions">
                                <button className="btn" type="button" onClick={() => closeSignup(false)} disabled={signupBusy}>
                                    Cerrar
                                </button>
                            </div>
                        </div>

                        <div className="grid" style={{ marginTop: 12 }}>
                            {categoryOptions.length > 0 ? (
                                <label className="span2">
                                    Categoría
                                    <select value={signupCategory} onChange={(e) => setSignupCategory(e.target.value)} disabled={signupBusy}>
                                        {categoryOptions.map((c) => (
                                            <option key={c} value={c}>
                                                {c}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            ) : null}
                            <label>
                                Jugador 1
                                <input value={player1Name} onChange={(e) => setPlayer1Name(e.target.value)} disabled={signupBusy} />
                            </label>
                            <label>
                                Jugador 2
                                <input value={player2Name} onChange={(e) => setPlayer2Name(e.target.value)} disabled={signupBusy} />
                            </label>
                            <label>
                                Teléfono J1 (opcional)
                                <input value={player1Phone} onChange={(e) => setPlayer1Phone(e.target.value)} disabled={signupBusy} />
                            </label>
                            <label>
                                Teléfono J2 (opcional)
                                <input value={player2Phone} onChange={(e) => setPlayer2Phone(e.target.value)} disabled={signupBusy} />
                            </label>
                        </div>

                        <div style={{ marginTop: 10 }}>
                            <div className="title" style={{ marginBottom: 6 }}>Disponibilidad horaria</div>
                            <div className="muted" style={{ marginBottom: 10 }}>
                                Agregá uno o más rangos (día / desde / hasta). Se usarán para armar las zonas automáticamente.
                            </div>

                            <div className="availabilityRows">
                                {signupAvailability.map((b, idx) => (
                                    <div key={idx} className="availabilityRow">
                                        <label>
                                            Día
                                            <select value={b.day} onChange={(e) => updateSignupAvailability(idx, { day: e.target.value })} disabled={signupBusy}>
                                                {DAYS.map((d) => (
                                                    <option key={d.value} value={d.value}>
                                                        {d.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <label>
                                            Desde
                                            <TimeDropdown
                                                value={b.start}
                                                fallback="18:00"
                                                onChange={(v) => updateSignupAvailability(idx, { start: v })}
                                                disabled={signupBusy}
                                            />
                                        </label>
                                        <label>
                                            Hasta
                                            <TimeDropdown
                                                value={b.end}
                                                fallback="22:00"
                                                onChange={(v) => updateSignupAvailability(idx, { end: v })}
                                                disabled={signupBusy}
                                            />
                                        </label>
                                        <div className="actions">
                                            <button className="btn" type="button" onClick={() => removeSignupAvailability(idx)} disabled={signupBusy || signupAvailability.length <= 1}>
                                                Quitar
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>


                            <div className="actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                                <button className="btn" type="button" onClick={addSignupAvailability} disabled={signupBusy}>
                                    + Agregar horario
                                </button>
                            </div>
                        </div>

                        <div className="actions" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
                            <button className="btn primary" type="button" onClick={submitSignup} disabled={signupBusy}>
                                {signupBusy ? 'Inscribiendo…' : 'Inscribir'}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            {editOpen ? (
                <div className="modalOverlay" role="dialog" aria-modal="true" onClick={() => closeEdit(false)}>
                    <div className="card modalPanel" onClick={(e) => e.stopPropagation()}>
                        <div className="row" style={{ alignItems: 'flex-start' }}>
                            <div>
                                <div className="title">Editar inscripción</div>
                                <div className="muted">Torneo #{id}</div>
                            </div>
                            <div className="actions">
                                <button className="btn" type="button" onClick={() => closeEdit(false)} disabled={editBusy}>
                                    Cerrar
                                </button>
                            </div>
                        </div>

                        <div className="grid" style={{ marginTop: 12 }}>
                            {categoryOptions.length > 0 ? (
                                <label className="span2">
                                    Categoría
                                    <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)} disabled={editBusy}>
                                        {categoryOptions.map((c) => (
                                            <option key={c} value={c}>
                                                {c}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            ) : null}
                            <label>
                                Jugador 1
                                <input value={editPlayer1Name} onChange={(e) => setEditPlayer1Name(e.target.value)} disabled={editBusy} />
                            </label>
                            <label>
                                Jugador 2
                                <input value={editPlayer2Name} onChange={(e) => setEditPlayer2Name(e.target.value)} disabled={editBusy} />
                            </label>
                            <label>
                                Teléfono J1
                                <input value={editPlayer1Phone} onChange={(e) => setEditPlayer1Phone(e.target.value)} disabled={editBusy} />
                            </label>
                            <label>
                                Teléfono J2
                                <input value={editPlayer2Phone} onChange={(e) => setEditPlayer2Phone(e.target.value)} disabled={editBusy} />
                            </label>
                        </div>

                        <div style={{ marginTop: 10 }}>
                            <div className="title" style={{ marginBottom: 6 }}>Disponibilidad horaria</div>
                            <div className="muted" style={{ marginBottom: 10 }}>
                                Agregá uno o más rangos (día / desde / hasta).
                            </div>

                            <div className="availabilityRows">
                                {editAvailability.map((b, idx) => (
                                    <div key={idx} className="availabilityRow">
                                        <label>
                                            Día
                                            <select value={b.day} onChange={(e) => updateEditAvailability(idx, { day: e.target.value })} disabled={editBusy}>
                                                {DAYS.map((d) => (
                                                    <option key={d.value} value={d.value}>
                                                        {d.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <label>
                                            Desde
                                            <TimeDropdown
                                                value={b.start}
                                                fallback="18:00"
                                                onChange={(v) => updateEditAvailability(idx, { start: v })}
                                                disabled={editBusy}
                                            />
                                        </label>
                                        <label>
                                            Hasta
                                            <TimeDropdown
                                                value={b.end}
                                                fallback="22:00"
                                                onChange={(v) => updateEditAvailability(idx, { end: v })}
                                                disabled={editBusy}
                                            />
                                        </label>
                                        <div className="actions">
                                            <button className="btn" type="button" onClick={() => removeEditAvailability(idx)} disabled={editBusy || editAvailability.length <= 1}>
                                                Quitar
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>


                            <div className="actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                                <button className="btn" type="button" onClick={addEditAvailability} disabled={editBusy}>
                                    + Agregar horario
                                </button>
                                <button className="btn primary" type="button" onClick={submitEdit} disabled={editBusy}>
                                    {editBusy ? 'Guardando…' : 'Guardar cambios'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    )
}
