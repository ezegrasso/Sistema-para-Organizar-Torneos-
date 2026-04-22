export const TOURNAMENT_STATUS_LABELS = {
    draft: 'borrador',
    open: 'abierto',
    in_progress: 'en progreso',
    completed: 'completado',
    cancelled: 'cancelado',
}

export function tournamentStatusLabel(status) {
    return TOURNAMENT_STATUS_LABELS[status] || status || ''
}
