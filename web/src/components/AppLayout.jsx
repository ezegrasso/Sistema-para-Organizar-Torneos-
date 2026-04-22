import React from 'react'
import { useMatch } from 'react-router-dom'
import { Navbar } from './Navbar'
import { TournamentTabs } from './TournamentTabs'
import { useAuth } from '../contexts/AuthContext'

export function AppLayout({ children }) {
    const { user } = useAuth()
    const matchNested = useMatch('/tournaments/:id/*')
    const matchRoot = useMatch('/tournaments/:id')
    const match = matchNested || matchRoot
    const rawTournamentId = match?.params?.id
    const tournamentId = /^[1-9]\d*$/.test(String(rawTournamentId || '')) ? String(rawTournamentId) : null

    const isPlayer = user?.role === 'player'

    return (
        <div className="min-h-screen">
            <Navbar />
            {tournamentId && !isPlayer ? <TournamentTabs tournamentId={tournamentId} /> : null}
            <main className="main">{children}</main>
        </div>
    )
}
