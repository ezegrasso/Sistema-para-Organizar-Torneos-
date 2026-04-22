import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useToast } from '../contexts/ToastContext'
import { tournamentStatusLabel } from '../utils/tournamentStatus'

export function MyRegistrationsPage() {
    const toast = useToast()

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [items, setItems] = useState([])

    useEffect(() => {
        let mounted = true

        async function load() {
            setLoading(true)
            setError(null)
            try {
                const { data } = await api.get('/registrations/mine')
                if (!mounted) return

                const regs = Array.isArray(data) ? data : []
                const tournaments = regs
                    .map((r) => r?.tournament)
                    .filter(Boolean)

                setItems(tournaments)
            } catch (err) {
                const msg = err?.response?.data?.message || 'No se pudieron cargar tus inscripciones'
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
            <div className="row" style={{ alignItems: 'flex-start' }}>
                <div>
                    <h1 style={{ marginBottom: 0 }}>Mis inscripciones</h1>
                    <div className="muted">Torneos en los que ya estás inscripto</div>
                </div>
                <div className="actions">
                    <Link className="btn" to="/tournaments">
                        Ver torneos
                    </Link>
                </div>
            </div>

            {error ? <p className="error">{error}</p> : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && items.length === 0 ? (
                <div className="card">Todavía no estás inscripto en ningún torneo.</div>
            ) : null}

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
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    )
}
