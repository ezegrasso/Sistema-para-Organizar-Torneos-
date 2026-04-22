/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

const ToastContext = createContext(null)

let nextToastId = 1

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([])
    const timeoutsById = useRef(new Map())

    const dismiss = useCallback((id) => {
        const t = timeoutsById.current.get(id)
        if (t) {
            clearTimeout(t)
            timeoutsById.current.delete(id)
        }
        setToasts((prev) => prev.filter((x) => x.id !== id))
    }, [])

    const push = useCallback(
        (message, options = {}) => {
            const { variant = 'info', durationMs = 3500 } = options

            const id = nextToastId++
            const toast = {
                id,
                message: String(message ?? ''),
                variant,
            }

            setToasts((prev) => [...prev, toast])

            const t = setTimeout(() => dismiss(id), durationMs)
            timeoutsById.current.set(id, t)

            return id
        },
        [dismiss],
    )

    const api = useMemo(() => {
        return {
            push,
            dismiss,
            success: (message, options) => push(message, { ...(options || {}), variant: 'success' }),
            error: (message, options) => push(message, { ...(options || {}), variant: 'error' }),
            info: (message, options) => push(message, { ...(options || {}), variant: 'info' }),
        }
    }, [dismiss, push])

    useEffect(() => {
        return () => {
            for (const t of timeoutsById.current.values()) clearTimeout(t)
            timeoutsById.current.clear()
        }
    }, [])

    return (
        <ToastContext.Provider value={api}>
            {children}

            <div
                className="fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-32px)] flex-col gap-2"
                aria-live="polite"
                aria-relevant="additions"
            >
                {toasts.map((t) => {
                    const title = t.variant === 'success' ? 'Listo' : t.variant === 'error' ? 'Error' : 'Info'
                    const base =
                        'pointer-events-auto w-[360px] max-w-[calc(100vw-32px)] rounded-lg border bg-white p-3 shadow-sm'
                    const border =
                        t.variant === 'success'
                            ? 'border-black/10'
                            : t.variant === 'error'
                                ? 'border-black/20'
                                : 'border-black/10'
                    const titleClass = t.variant === 'error' ? 'text-sm font-semibold text-[#b00020]' : 'text-sm font-semibold'

                    return (
                        <div key={t.id} className={`${base} ${border}`} role="status">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <div className={titleClass}>{title}</div>
                                    <div className="text-sm opacity-80 break-words">{t.message}</div>
                                </div>
                                <button className="btn" type="button" onClick={() => dismiss(t.id)}>
                                    Cerrar
                                </button>
                            </div>
                        </div>
                    )
                })}
            </div>
        </ToastContext.Provider>
    )
}

export function useToast() {
    const ctx = useContext(ToastContext)
    if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>')
    return ctx
}
