import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export function RoleRoute({ roles, children }) {
    const { user } = useAuth()
    const allowed = Array.isArray(roles) ? roles : [roles]

    if (!user || !allowed.includes(user.role)) {
        return <Navigate to="/tournaments" replace />
    }

    return children
}
