import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { tournamentStatusLabel } from '../utils/tournamentStatus'
import { useToast } from '../contexts/ToastContext'

export function CreateTournamentPage() {
    const navigate = useNavigate()
    const toast = useToast()

    const CATEGORY_OPTIONS = ['2da', '3ra', '4ta', '5ta', '6ta', '7ma', '8va']

    const [name, setName] = useState('')
    const [date, setDate] = useState('')
    const [category, setCategory] = useState([])
    const [format, setFormat] = useState('')
    const [status, setStatus] = useState('draft')

    const [courtsCount, setCourtsCount] = useState('')
    const [slotMinutes, setSlotMinutes] = useState('80')

    const [error, setError] = useState(null)
    const [submitting, setSubmitting] = useState(false)

    function toggleCategory(value) {
        setCategory((prev) => {
            const next = new Set(prev)
            if (next.has(value)) next.delete(value)
            else next.add(value)
            return CATEGORY_OPTIONS.filter((opt) => next.has(opt))
        })
    }

    async function onSubmit(e) {
        e.preventDefault()
        if (submitting) return
        setError(null)

        if (!Array.isArray(category) || category.length === 0) {
            const msg = 'Seleccioná al menos una categoría'
            setError(msg)
            toast.error(msg)
            return
        }

        setSubmitting(true)

        try {
            const ccRaw = String(courtsCount || '').trim()
            const courtsCountValue = ccRaw === '' ? null : Number(ccRaw)
            if (ccRaw !== '' && (!Number.isInteger(courtsCountValue) || courtsCountValue < 1 || courtsCountValue > 50)) {
                const msg = 'Cantidad de canchas inválida (1 a 50, o vacío para usar las del club)'
                setError(msg)
                toast.error(msg)
                return
            }

            const smRaw = String(slotMinutes || '').trim()
            const slotMinutesValue = Number(smRaw)
            if (!Number.isInteger(slotMinutesValue) || slotMinutesValue < 1 || slotMinutesValue > 24 * 60) {
                const msg = 'Duración por partido inválida (en minutos)'
                setError(msg)
                toast.error(msg)
                return
            }

            await api.post('/tournaments', {
                name,
                date,
                category,
                format: format || null,
                status,
                courtsCount: courtsCountValue,
                startTime: '09:00',
                slotMinutes: slotMinutesValue,
            })
            toast.success('Torneo creado')
            navigate('/tournaments')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo crear el torneo'
            setError(msg)
            toast.error(msg)
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="container">
            <h1>Crear Torneo</h1>
            <form className="card" onSubmit={onSubmit} aria-busy={submitting}>
                <label>
                    Nombre
                    <input value={name} onChange={(e) => setName(e.target.value)} disabled={submitting} />
                </label>
                <label>
                    Fecha
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={submitting} />
                </label>
                <label>
                    Categoría
                    <details className="categoryDropdown" data-disabled={submitting ? 'true' : 'false'}>
                        <summary className="categorySummary" aria-disabled={submitting}>
                            <span className="categorySummaryText">
                                {category.length ? category.join(' - ') : 'Seleccioná categorías'}
                            </span>
                            <span className="categoryCaret" aria-hidden="true">
                                ▾
                            </span>
                        </summary>
                        <div className="categoryMenu" role="group" aria-label="Categorías">
                            {CATEGORY_OPTIONS.map((opt) => (
                                <label key={opt} className="categoryOption">
                                    <input
                                        type="checkbox"
                                        checked={category.includes(opt)}
                                        onChange={() => toggleCategory(opt)}
                                        disabled={submitting}
                                    />
                                    <span>{opt}</span>
                                </label>
                            ))}
                        </div>
                    </details>
                </label>
                <label>
                    Formato (texto)
                    <input value={format} onChange={(e) => setFormat(e.target.value)} disabled={submitting} />
                </label>
                <label>
                    Estado
                    <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={submitting}>
                        <option value="draft">{tournamentStatusLabel('draft')}</option>
                        <option value="open">{tournamentStatusLabel('open')}</option>
                        <option value="in_progress">{tournamentStatusLabel('in_progress')}</option>
                        <option value="completed">{tournamentStatusLabel('completed')}</option>
                        <option value="cancelled">{tournamentStatusLabel('cancelled')}</option>
                    </select>
                </label>

                <div className="title" style={{ marginTop: 8 }}>
                    Programación de partidos
                </div>
                <div className="muted" style={{ marginTop: -6 }}>
                    Se usa al tocar “Programar partidos” en Zonas. Inicio fijo: 09:00.
                </div>

                <label>
                    Cantidad de canchas (opcional)
                    <input
                        type="number"
                        min={1}
                        max={50}
                        inputMode="numeric"
                        placeholder="Vacío = usar las del club"
                        value={courtsCount}
                        onChange={(e) => setCourtsCount(e.target.value)}
                        disabled={submitting}
                    />
                </label>
                <label>
                    Duración por partido (min)
                    <input
                        type="number"
                        min={1}
                        max={24 * 60}
                        inputMode="numeric"
                        value={slotMinutes}
                        onChange={(e) => setSlotMinutes(e.target.value)}
                        disabled={submitting}
                    />
                </label>

                {error ? (
                    <p className="error" role="alert">
                        {error}
                    </p>
                ) : null}
                <button className="btn primary" type="submit" disabled={submitting}>
                    {submitting ? 'Creando…' : 'Crear Torneo'}
                </button>
            </form>
        </div>
    )
}
