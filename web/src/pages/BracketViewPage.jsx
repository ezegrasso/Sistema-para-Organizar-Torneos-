import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../contexts/AuthContext'
import { compareRoundKeys, parseRoundKey, roundLabel } from '../utils/roundLabel'
import { useToast } from '../contexts/ToastContext'

const PENDING_TEAM_NAME = 'PENDIENTE'

export function BracketViewPage() {
    const { id } = useParams()
    const [searchParams, setSearchParams] = useSearchParams()
    const urlCategory = String(searchParams.get('category') || '').trim()
    const { user } = useAuth()
    const isAdmin = user?.role === 'admin' || user?.role === 'organizer'
    const toast = useToast()
    const [tournament, setTournament] = useState(null)
    const [selectedCategory, setSelectedCategory] = useState('')
    const [matches, setMatches] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [busy, setBusy] = useState(false)

    const [editOpen, setEditOpen] = useState(false)
    const [editBusy, setEditBusy] = useState(false)
    const [editMatch, setEditMatch] = useState(null)
    const [editSet1, setEditSet1] = useState('')
    const [editSet2, setEditSet2] = useState('')
    const [editSet3, setEditSet3] = useState('')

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
        async function load() {
            setError(null)
            setLoading(true)
            try {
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
                const { data } = await api.get(`/tournaments/${encodeURIComponent(id)}/bracket${qs}`)
                if (!mounted) return
                setTournament(t)
                setSelectedCategory(catToUse)
                setMatches(data?.matches || [])
            } catch (err) {
                const msg = err?.response?.data?.message || 'Error cargando eliminatorias'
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
    }, [id, urlCategory])

    const koBracket = useMemo(() => {
        const STAGE_ORDER = ['round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final']
        const STAGE_LABELS = {
            round_of_32: 'Ronda de 32',
            round_of_16: 'Octavos de final',
            quarterfinal: 'Cuartos de final',
            semifinal: 'Semifinal',
            final: 'Final',
        }

        const byStage = new Map()
        for (const m of matches || []) {
            const parsed = parseRoundKey(m?.round)
            if (parsed.kind !== 'ko') continue
            const stage = String(parsed.stage || '').trim()
            if (!stage) continue
            if (!byStage.has(stage)) byStage.set(stage, [])
            byStage.get(stage).push({ match: m, parsed })
        }

        const presentStageIndexes = STAGE_ORDER
            .map((s, idx) => (byStage.has(s) ? idx : -1))
            .filter((idx) => idx >= 0)

        if (!presentStageIndexes.length) {
            return {
                ok: false,
                stages: [],
                totalRows: 0,
                columns: [],
                connectorHalfGapPx: 28,
                rowHeightPx: 32,
            }
        }

        // Base stage = primera ronda KO presente (más “temprana”)
        const baseStageIndex = Math.min(...presentStageIndexes)
        const baseStage = STAGE_ORDER[baseStageIndex]
        const baseItems = byStage.get(baseStage) || []
        const baseCount = baseItems.length || 0
        if (!baseCount) {
            return {
                ok: false,
                stages: [],
                totalRows: 0,
                columns: [],
                connectorHalfGapPx: 28,
                rowHeightPx: 32,
            }
        }

        // Incluimos todas las rondas hasta la Final, aunque falten partidos (placeholders)
        const stages = STAGE_ORDER.slice(baseStageIndex)

        const totalRows = baseCount * 2

        const columns = stages.map((stage, stageIndex) => {
            const expectedCount = Math.max(1, Math.ceil(baseCount / (2 ** stageIndex)))
            const realItems = (byStage.get(stage) || [])
                .slice()
                .sort((a, b) => {
                    const ma = a.parsed?.matchNumber ?? 999
                    const mb = b.parsed?.matchNumber ?? 999
                    if (ma !== mb) return ma - mb
                    return Number(a.match?.id || 0) - Number(b.match?.id || 0)
                })

            const items = []
            const used = new Set()

            for (let i = 1; i <= expectedCount; i++) {
                // Preferimos matchNumber exacto si existe
                let foundIndex = realItems.findIndex((x, idx) => !used.has(idx) && (x.parsed?.matchNumber === i))
                if (foundIndex < 0) {
                    foundIndex = realItems.findIndex((x, idx) => !used.has(idx))
                }

                if (foundIndex >= 0) {
                    used.add(foundIndex)
                    items.push(realItems[foundIndex])
                } else {
                    const placeholder = {
                        id: `placeholder-${stage}-${i}`,
                        round: `ko:${stage}:${i}`,
                        team1Id: null,
                        team2Id: null,
                        team1: null,
                        team2: null,
                        score1: null,
                        score2: null,
                        __placeholder: true,
                    }
                    items.push({ match: placeholder, parsed: parseRoundKey(placeholder.round) })
                }
            }

            return {
                stage,
                label: STAGE_LABELS[stage] || stage,
                stageIndex,
                cellSpan: 2 ** (stageIndex + 1),
                items,
            }
        })

        return {
            ok: true,
            stages,
            totalRows,
            columns,
            connectorHalfGapPx: 34,
            rowHeightPx: 62,
        }
    }, [matches])

    const byRound = useMemo(() => {
        const map = new Map()
        for (const m of matches) {
            const key = m.round ?? ''
            if (!map.has(key)) map.set(key, [])
            map.get(key).push(m)
        }
        return Array.from(map.entries()).sort(([a], [b]) => compareRoundKeys(a, b))
    }, [matches])

    function labelFromTeam(team) {
        if (!team) return 'Pendiente'
        const a = String(team.player1Name || '').trim().toUpperCase()
        const b = String(team.player2Name || '').trim().toUpperCase()
        if (a && a === b && a === PENDING_TEAM_NAME) return 'Pendiente'
        return `${team.player1Name} / ${team.player2Name}`
    }

    function isPendingTeam(team) {
        if (!team) return false
        const a = String(team.player1Name || '').trim().toUpperCase()
        const b = String(team.player2Name || '').trim().toUpperCase()
        return !!a && a === b && a === PENDING_TEAM_NAME
    }

    function getMatchClickMode(m) {
        if (!isAdmin) return 'none'
        if (!m || m.__placeholder) return 'placeholder'
        if (isPendingTeam(m.team1) || isPendingTeam(m.team2)) return 'pendingOpponent'
        if (!m.team1 || !m.team2) return 'pendingOpponent'
        return 'editable'
    }

    function matchLabel(m) {
        return `${teamSideLabel(m, 'team1')} vs ${teamSideLabel(m, 'team2')}`
    }

    function teamSideLabel(m, side) {
        if (side === 'team1') {
            if (m?.team1) return labelFromTeam(m.team1)
            if (m?.team1Id != null) return `Equipo #${m.team1Id}`
            return 'Pendiente'
        }

        if (m?.team2) return labelFromTeam(m.team2)
        if (m?.team2Id != null) return `Equipo #${m.team2Id}`
        return 'Pendiente'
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

    function buildSetsPayload({ set1, set2, set3 }) {
        const s1 = String(set1 || '').trim()
        const s2 = String(set2 || '').trim()
        const s3 = String(set3 || '').trim()

        const any = s1 || s2 || s3
        if (!any) return { ok: false, message: 'Cargá al menos Set 1 y Set 2' }
        if (!s1 || !s2) return { ok: false, message: 'Debés cargar Set 1 y Set 2 (y Set 3 si hace falta)' }

        const sets = [s1, s2]
        if (s3) sets.push(s3)
        return { ok: true, sets }
    }

    function openEdit(m) {
        if (!m || !m.id || m.__placeholder) return
        const { set1, set2, set3 } = parseSetsJsonToInputs(m.setsJson)
        setEditMatch(m)
        setEditSet1(set1)
        setEditSet2(set2)
        setEditSet3(set3)
        setEditOpen(true)
    }

    function closeEdit() {
        if (editBusy) return
        setEditOpen(false)
        setEditMatch(null)
        setEditSet1('')
        setEditSet2('')
        setEditSet3('')
    }

    async function saveResult() {
        if (!editMatch?.id) return
        const payload = buildSetsPayload({ set1: editSet1, set2: editSet2, set3: editSet3 })
        if (!payload.ok) {
            toast.error(payload.message)
            return
        }

        setEditBusy(true)
        setError(null)
        try {
            await api.put(`/matches/${editMatch.id}`, { sets: payload.sets })

            // Intentamos avanzar el bracket (si ya están los ganadores del par)
            try {
                if (effectiveCategory) {
                    await api.post(`/tournaments/${encodeURIComponent(id)}/bracket/advance?category=${encodeURIComponent(effectiveCategory)}`, {
                        replaceExisting: false,
                    })
                } else {
                    await api.post(`/tournaments/${encodeURIComponent(id)}/bracket/advance`, { replaceExisting: false })
                }
            } catch (err) {
                const msg = err?.response?.data?.message || 'No se pudo avanzar el bracket'
                toast.error(msg)
            }

            await reload()
            toast.success('Resultado guardado')
            closeEdit()
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo guardar el resultado'
            setError(msg)
            toast.error(msg)
        } finally {
            setEditBusy(false)
        }
    }

    function matchResultLabel(m) {
        if (m?.score1 != null && m?.score2 != null) return `${m.score1}-${m.score2}`
        return 'Pendiente'
    }

    async function reload() {
        setError(null)
        try {
            const qs = effectiveCategory ? `?category=${encodeURIComponent(effectiveCategory)}` : ''
            const { data } = await api.get(`/tournaments/${encodeURIComponent(id)}/bracket${qs}`)
            setMatches(data?.matches || [])
            return true
        } catch (err) {
            const msg = err?.response?.data?.message || 'Error recargando eliminatorias'
            setError(msg)
            toast.error(msg)
            return false
        }
    }

    async function applyCategory(nextCategory) {
        const cat = String(nextCategory || '').trim()
        setSelectedCategory(cat)

        const next = new URLSearchParams(searchParams)
        if (cat) next.set('category', cat)
        else next.delete('category')
        setSearchParams(next, { replace: true })

        setError(null)
        setLoading(true)
        try {
            const qs = cat ? `?category=${encodeURIComponent(cat)}` : ''
            const { data } = await api.get(`/tournaments/${encodeURIComponent(id)}/bracket${qs}`)
            setMatches(data?.matches || [])
        } catch (err) {
            const msg = err?.response?.data?.message || 'Error cargando eliminatorias'
            setError(msg)
            toast.error(msg)
        } finally {
            setLoading(false)
        }
    }

    async function refresh() {
        toast.info('Recargando…', { durationMs: 1500 })
        const ok = await reload()
        if (ok) toast.success('Actualizado', { durationMs: 1800 })
    }

    async function generateBracket() {
        const ok = window.confirm('¿Generar eliminatorias? Esto reemplazará el bracket existente.')
        if (!ok) return
        if (!effectiveCategory) {
            toast.error('Seleccioná una categoría')
            return
        }
        setBusy(true)
        setError(null)
        try {
            await api.post(`/tournaments/${encodeURIComponent(id)}/bracket/generate?category=${encodeURIComponent(effectiveCategory)}`, {
                source: 'groups',
                replaceExisting: true,
            })
            await reload()
            toast.success('Eliminatorias generadas')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudieron generar las eliminatorias'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    async function advanceBracket() {
        const ok = window.confirm('¿Avanzar eliminatorias? Esto intentará crear la siguiente ronda con los ganadores.')
        if (!ok) return
        if (!effectiveCategory) {
            toast.error('Seleccioná una categoría')
            return
        }
        setBusy(true)
        setError(null)
        try {
            await api.post(`/tournaments/${encodeURIComponent(id)}/bracket/advance?category=${encodeURIComponent(effectiveCategory)}`, {
                replaceExisting: false,
            })
            await reload()
            toast.success('Eliminatorias avanzadas')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudieron avanzar las eliminatorias'
            setError(msg)
            toast.error(msg)
        } finally {
            setBusy(false)
        }
    }

    async function resetCategoryData() {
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

    return (
        <div className="container">
            <h1>Eliminatorias</h1>
            <p className="muted">Torneo #{id}</p>
            {error ? <p className="error">{error}</p> : null}

            {isAdmin ? (
                <div className="card mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                        {categoryOptions.length > 0 ? (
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
                        <button className="btn" onClick={generateBracket} disabled={busy}>
                            Generar Eliminatorias
                        </button>
                        <button className="btn" onClick={advanceBracket} disabled={busy}>
                            Avanzar Eliminatorias
                        </button>
                        <button className="btn" onClick={resetCategoryData} disabled={busy}>
                            Reset categoría
                        </button>
                        <button className="btn" onClick={refresh} disabled={busy}>
                            Recargar
                        </button>
                    </div>
                    <p className="muted mt-2 mb-0">
                        Sugerencia: “Avanzar” crea la siguiente ronda cuando los ganadores estén cargados.
                    </p>
                </div>
            ) : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && byRound.length === 0 ? (
                <div className="card">No hay eliminatorias generadas para este torneo.</div>
            ) : null}

            {!loading && byRound.length > 0 ? (
                koBracket.ok ? (
                    <div className="card" style={{ padding: 12 }}>
                        <div className="muted" style={{ marginBottom: 10 }}>
                            Deslizá horizontalmente para ver todas las rondas.
                        </div>

                        <div className="overflow-x-auto overflow-y-visible">
                            <div
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: `repeat(${koBracket.columns.length}, minmax(260px, 1fr))`,
                                    gridTemplateRows: `auto repeat(${koBracket.totalRows}, ${koBracket.rowHeightPx}px)`,
                                    columnGap: koBracket.connectorHalfGapPx * 2,
                                }}
                            >
                                {koBracket.columns.map((col, colIndex) => (
                                    <div
                                        key={`${col.stage}-h`}
                                        style={{ gridColumn: colIndex + 1, gridRow: 1 }}
                                        className="title"
                                    >
                                        {col.label}
                                    </div>
                                ))}

                                {koBracket.columns.map((col, colIndex) => {
                                    const isLast = colIndex === koBracket.columns.length - 1
                                    const isFirst = colIndex === 0

                                    return col.items.map(({ match: m }, idx) => {
                                        const cellSpan = col.cellSpan
                                        const start = idx * cellSpan + 1 // 1-based dentro del cuerpo
                                        const gridRowStart = start + 1 // +1 por la fila de header
                                        const isOdd = idx % 2 === 0

                                        return (
                                            <div
                                                key={`${col.stage}-${m.id}`}
                                                style={{ gridColumn: colIndex + 1, gridRow: `${gridRowStart} / span ${cellSpan}` }}
                                                className="relative flex items-center"
                                            >
                                                {/* Conector desde la ronda anterior */}
                                                {!isFirst ? (
                                                    <div
                                                        className="absolute bg-black/15"
                                                        style={{
                                                            left: -koBracket.connectorHalfGapPx,
                                                            top: '50%',
                                                            width: koBracket.connectorHalfGapPx,
                                                            height: 2,
                                                        }}
                                                    />
                                                ) : null}

                                                {/* Conector hacia la ronda siguiente */}
                                                {!isLast ? (
                                                    <>
                                                        <div
                                                            className="absolute bg-black/15"
                                                            style={{
                                                                right: -koBracket.connectorHalfGapPx,
                                                                top: '50%',
                                                                width: koBracket.connectorHalfGapPx,
                                                                height: 2,
                                                            }}
                                                        />

                                                        <div
                                                            className="absolute bg-black/15"
                                                            style={{
                                                                right: -koBracket.connectorHalfGapPx,
                                                                width: 2,
                                                                top: isOdd ? '50%' : 0,
                                                                bottom: isOdd ? 0 : '50%',
                                                            }}
                                                        />
                                                    </>
                                                ) : null}

                                                <button
                                                    type="button"
                                                    className="card shadow-sm"
                                                    style={{
                                                        width: '100%',
                                                        padding: 10,
                                                        textAlign: 'left',
                                                        cursor: getMatchClickMode(m) === 'editable' ? 'pointer' : 'default',
                                                        opacity: (m.__placeholder || getMatchClickMode(m) !== 'editable') ? 0.75 : 1,
                                                    }}
                                                    onClick={() => {
                                                        const mode = getMatchClickMode(m)
                                                        if (mode === 'none') return
                                                        if (mode === 'placeholder') {
                                                            toast.info('Este partido se crea cuando esté definido el cruce anterior.', { durationMs: 2200 })
                                                            return
                                                        }
                                                        if (mode === 'pendingOpponent') {
                                                            toast.info('Todavía falta definir un rival para este partido.', { durationMs: 2200 })
                                                            return
                                                        }
                                                        openEdit(m)
                                                    }}
                                                    disabled={!isAdmin}
                                                >
                                                    <div className="row" style={{ alignItems: 'flex-start' }}>
                                                        <div style={{ minWidth: 0 }}>
                                                            <div className="text-sm font-semibold truncate" title={teamSideLabel(m, 'team1')}>
                                                                {teamSideLabel(m, 'team1')}
                                                            </div>
                                                            <div className="text-sm font-semibold truncate" title={teamSideLabel(m, 'team2')}>
                                                                {teamSideLabel(m, 'team2')}
                                                            </div>
                                                            <div className="muted text-xs" style={{ marginTop: 2 }}>
                                                                {roundLabel(m.round)}
                                                            </div>
                                                        </div>
                                                        <div className="muted" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                                            {matchResultLabel(m)}
                                                        </div>
                                                    </div>
                                                </button>
                                            </div>
                                        )
                                    })
                                })}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="list">
                        {byRound.map(([round, items]) => (
                            <div key={round} className="card">
                                <div className="title mb-2">{roundLabel(round)}</div>
                                <div className="grid gap-2">
                                    {items.map((m) => (
                                        <div key={m.id} className="row">
                                            <div>{matchLabel(m)}</div>
                                            <div className="muted">{matchResultLabel(m)}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )
            ) : null}

            {editOpen ? (
                <div className="modalOverlay" role="dialog" aria-modal="true" onClick={closeEdit}>
                    <div className="card modalPanel" onClick={(e) => e.stopPropagation()}>
                        <div className="row" style={{ alignItems: 'flex-start' }}>
                            <div style={{ minWidth: 0 }}>
                                <div className="title">Cargar resultado</div>
                                <div className="muted">{editMatch ? roundLabel(editMatch.round) : ''}</div>
                                {editMatch ? (
                                    <div style={{ marginTop: 8 }}>
                                        <div className="text-sm font-semibold">{teamSideLabel(editMatch, 'team1')}</div>
                                        <div className="text-sm font-semibold">{teamSideLabel(editMatch, 'team2')}</div>
                                    </div>
                                ) : null}
                            </div>
                            <div className="actions">
                                <button className="btn" type="button" onClick={closeEdit} disabled={editBusy}>
                                    Cerrar
                                </button>
                            </div>
                        </div>

                        <div className="grid" style={{ marginTop: 12, gap: 10 }}>
                            <label>
                                Set 1 (ej: 6-4)
                                <input value={editSet1} onChange={(e) => setEditSet1(e.target.value)} disabled={editBusy} />
                            </label>
                            <label>
                                Set 2 (ej: 6-4)
                                <input value={editSet2} onChange={(e) => setEditSet2(e.target.value)} disabled={editBusy} />
                            </label>
                            <label>
                                Set 3 (si hace falta)
                                <input value={editSet3} onChange={(e) => setEditSet3(e.target.value)} disabled={editBusy} />
                            </label>
                        </div>

                        <div className="actions" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                            <button className="btn primary" type="button" onClick={saveResult} disabled={editBusy}>
                                {editBusy ? 'Guardando…' : 'Guardar'}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    )
}
