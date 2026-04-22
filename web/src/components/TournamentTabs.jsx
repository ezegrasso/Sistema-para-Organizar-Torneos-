import React, { useMemo } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'

function tabClassName(active) {
    return ['appTab', active ? 'active' : ''].join(' ').trim()
}

export function TournamentTabs({ tournamentId }) {
    const location = useLocation()

    const category = useMemo(() => {
        const params = new URLSearchParams(location.search)
        return String(params.get('category') || '').trim()
    }, [location.search])

    const categoryQuery = useMemo(() => {
        if (!category) return ''
        const params = new URLSearchParams()
        params.set('category', category)
        return `?${params.toString()}`
    }, [category])

    const groupsQuery = useMemo(() => {
        return (tab) => {
            const params = new URLSearchParams()
            params.set('tab', tab)
            if (category) params.set('category', category)
            return `?${params.toString()}`
        }
    }, [category])

    const groupsTab = useMemo(() => {
        const params = new URLSearchParams(location.search)
        return params.get('tab') || 'groups'
    }, [location.search])

    const isOnGroups = location.pathname === `/tournaments/${tournamentId}/groups`

    return (
        <div className="appTabs">
            <div className="container flex items-center gap-2 overflow-x-auto">
                <Link
                    to={`/tournaments/${tournamentId}/groups${groupsQuery('registration')}`}
                    className={tabClassName(isOnGroups && groupsTab === 'registration')}
                >
                    Inscripción
                </Link>
                <Link
                    to={`/tournaments/${tournamentId}/groups${groupsQuery('groups')}`}
                    className={tabClassName(isOnGroups && groupsTab === 'groups')}
                >
                    Fase de grupos
                </Link>
                <NavLink
                    to={`/tournaments/${tournamentId}/bracket${categoryQuery}`}
                    className={({ isActive }) => tabClassName(isActive)}
                >
                    Cuadro principal
                </NavLink>

                <NavLink
                    to={`/tournaments/${tournamentId}/matches${categoryQuery}`}
                    className={({ isActive }) => tabClassName(isActive)}
                >
                    Todos los partidos
                </NavLink>
                <Link
                    to={`/tournaments/${tournamentId}/groups${groupsQuery('ranking')}`}
                    className={tabClassName(isOnGroups && groupsTab === 'ranking')}
                >
                    Ranking
                </Link>
            </div>
        </div>
    )
}
