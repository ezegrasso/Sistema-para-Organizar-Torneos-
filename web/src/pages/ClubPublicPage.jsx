import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useToast } from '../contexts/ToastContext'

export function ClubPublicPage() {
    const { id } = useParams()
    const toast = useToast()

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [org, setOrg] = useState(null)

    useEffect(() => {
        let mounted = true

        async function load() {
            setLoading(true)
            setError(null)
            try {
                const { data } = await api.get(`/organizations/${encodeURIComponent(id)}/public`)
                if (!mounted) return
                setOrg(data || null)
            } catch (err) {
                const msg = err?.response?.data?.message || 'No se pudo cargar la información del club'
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
    }, [id])

    const photos = Array.isArray(org?.photos) ? org.photos : []

    return (
        <div className="container">
            <div className="row" style={{ alignItems: 'flex-start' }}>
                <div>
                    <h1 style={{ marginBottom: 0 }}>Club</h1>
                    <div className="muted">Información pública del club</div>
                </div>
                <div className="actions">
                    <Link className="btn" to="/tournaments">
                        Volver a torneos
                    </Link>
                </div>
            </div>

            {error ? <p className="error">{error}</p> : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && org ? (
                <div className="card">
                    <div className="title">{org.name}</div>

                    {org.description ? (
                        <p style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>{org.description}</p>
                    ) : (
                        <p className="muted" style={{ marginTop: 10 }}>
                            Este club aún no cargó una descripción.
                        </p>
                    )}

                    <div style={{ marginTop: 12 }}>
                        {org.address ? (
                            <div style={{ marginBottom: 6 }}>
                                <span className="muted">Ubicación: </span>
                                {org.address}
                            </div>
                        ) : null}

                        {org.phone ? (
                            <div style={{ marginBottom: 6 }}>
                                <span className="muted">Teléfono: </span>
                                {org.phone}
                            </div>
                        ) : null}

                        {org.locationUrl ? (
                            <div className="actions" style={{ marginTop: 10, justifyContent: 'flex-start' }}>
                                <a className="btn" href={org.locationUrl} target="_blank" rel="noreferrer">
                                    Ver en Maps
                                </a>
                            </div>
                        ) : null}
                    </div>

                    {photos.length > 0 ? (
                        <div style={{ marginTop: 14 }}>
                            <div className="title" style={{ marginBottom: 10 }}>
                                Fotos
                            </div>
                            <div
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                    gap: 10,
                                }}
                            >
                                {photos.map((url, idx) => (
                                    <a key={idx} href={url} target="_blank" rel="noreferrer" className="card link" style={{ padding: 0 }}>
                                        <img
                                            src={url}
                                            alt={`Foto ${idx + 1}`}
                                            style={{
                                                width: '100%',
                                                height: 180,
                                                objectFit: 'cover',
                                                borderRadius: 10,
                                                display: 'block',
                                            }}
                                            loading="lazy"
                                        />
                                    </a>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div style={{ marginTop: 14 }} className="muted">
                            Este club aún no cargó fotos.
                        </div>
                    )}
                </div>
            ) : null}

            {!loading && !org && !error ? <div className="card">Club no encontrado.</div> : null}
        </div>
    )
}
