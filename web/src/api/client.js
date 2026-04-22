import axios from 'axios'

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export const api = axios.create({
    baseURL,
})

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token')
    if (token && token !== 'null' && token !== 'undefined') {
        config.headers = config.headers || {}
        config.headers.Authorization = `Bearer ${token}`
    }
    return config
})

let handlingUnauthorized = false

api.interceptors.response.use(
    (res) => res,
    (err) => {
        const status = err?.response?.status
        const url = String(err?.config?.url || '')

        const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/register')

        if (!handlingUnauthorized && status === 401 && !isAuthEndpoint) {
            handlingUnauthorized = true
            try {
                localStorage.removeItem('token')
                localStorage.removeItem('user')
            } finally {
                // Recarga dura para sincronizar estado del AuthProvider y cortar llamadas en cascada.
                window.location.replace('/login')
            }
        }

        return Promise.reject(err)
    }
)
