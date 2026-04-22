import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'

function normalizePhotosText(text) {
    const lines = String(text || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)

    // evita duplicados manteniendo orden
    const seen = new Set()
    const unique = []
    for (const url of lines) {
        if (seen.has(url)) continue
        seen.add(url)
        unique.push(url)
    }
    return unique
}

export function ClubPage() {
    const toast = useToast()
    const { user } = useAuth()

    const canEdit = useMemo(() => user?.role === 'admin' || user?.role === 'organizer', [user?.role])

    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState(null)

    const [org, setOrg] = useState(null)

    // Editor
    const [description, setDescription] = useState('')
    const [address, setAddress] = useState('')
    const [phone, setPhone] = useState('')
    const [locationUrl, setLocationUrl] = useState('')
    const [photosText, setPhotosText] = useState('')
    const [courtsCount, setCourtsCount] = useState('')

    useEffect(() => {
        let mounted = true

        async function load() {
            setLoading(true)
            setError(null)
            try {
                const { data } = await api.get('/organizations/me')
                if (!mounted) return

                setOrg(data || null)

                setDescription(data?.description || '')
                setAddress(data?.address || '')
                setPhone(data?.phone || '')
                setLocationUrl(data?.locationUrl || '')
                setCourtsCount(data?.courtsCount != null ? String(data.courtsCount) : '')

                const photos = Array.isArray(data?.photos) ? data.photos : []
                setPhotosText(photos.join('\n'))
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
    }, [])

    async function save() {
        if (!canEdit) return

        const photos = normalizePhotosText(photosText)

        const courtsValue = String(courtsCount || '').trim()
        const courtsParsed = courtsValue ? Number(courtsValue) : null
        if (courtsValue && (!Number.isFinite(courtsParsed) || !Number.isInteger(courtsParsed) || courtsParsed < 1)) {
            const msg = 'Cantidad de canchas inválida'
            setError(msg)
            toast.error(msg)
            return
        }

        setSaving(true)
        setError(null)
        try {
            const { data } = await api.patch('/organizations/me', {
                description,
                address,
                phone,
                locationUrl,
                photos,
                courtsCount: courtsParsed,
            })

            setOrg(data || null)
            toast.success('Información del club actualizada')
        } catch (err) {
            const msg = err?.response?.data?.message || 'No se pudo guardar'
            setError(msg)
            toast.error(msg)
        } finally {
            setSaving(false)
        }
    }

    const photos = Array.isArray(org?.photos) ? org.photos : []

    return (
        <div className="container">
            <h1>Club</h1>

            {error ? <p className="error">{error}</p> : null}

            {loading ? <div className="card muted">Cargando…</div> : null}

            {!loading && org ? (
                <div className="grid" style={{ alignItems: 'start' }}>
                    <div className="card">
                        <div className="title">{org.name}</div>

                        {org.description ? (
                            <p style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>{org.description}</p>
                        ) : (
                            <p className="muted" style={{ marginTop: 10 }}>
                                Aún no hay descripción del club.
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

                            {org.courtsCount != null ? (
                                <div style={{ marginBottom: 6 }}>
                                    <span className="muted">Canchas: </span>
                                    {org.courtsCount}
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
                                                style={{ width: '100%', height: 180, objectFit: 'cover', borderRadius: 10, display: 'block' }}
                                                loading="lazy"
                                            />
                                        </a>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div style={{ marginTop: 14 }} className="muted">
                                Aún no hay fotos cargadas.
                            </div>
                        )}
                    </div>

                    {canEdit ? (
                        <div className="card">
                            <div className="title">Editar información</div>
                            <p className="muted" style={{ marginTop: 6 }}>
                                Pegá URLs de fotos (una por línea). Se guardan para que todos las vean.
                            </p>

                            <label style={{ marginTop: 10 }}>
                                Descripción
                                <textarea
                                    rows={5}
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    disabled={saving}
                                />
                            </label>

                            <label>
                                Dirección
                                <input value={address} onChange={(e) => setAddress(e.target.value)} disabled={saving} />
                            </label>

                            <label>
                                Teléfono
                                <input value={phone} onChange={(e) => setPhone(e.target.value)} disabled={saving} />
                            </label>

                            <label>
                                Cantidad de canchas
                                <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={courtsCount}
                                    onChange={(e) => setCourtsCount(e.target.value)}
                                    disabled={saving}
                                    placeholder="Ej: 4"
                                />
                            </label>

                            <label>
                                Link de Maps (URL)
                                <input value={locationUrl} onChange={(e) => setLocationUrl(e.target.value)} disabled={saving} />
                            </label>

                            <label>
                                Fotos (URLs)
                                <textarea
                                    rows={6}
                                    value={photosText}
                                    onChange={(e) => setPhotosText(e.target.value)}
                                    disabled={saving}
                                    placeholder="https://...\nhttps://..."
                                />
                            </label>

                            <div className="actions" style={{ justifyContent: 'flex-end' }}>
                                <button className="btn primary" type="button" onClick={save} disabled={saving}>
                                    {saving ? 'Guardando…' : 'Guardar'}
                                </button>
                            </div>
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    )
}
