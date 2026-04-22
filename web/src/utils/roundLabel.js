function stageLabel(stage) {
    if (stage === 'final') return 'Final'
    if (stage === 'semifinal') return 'Semifinal'
    if (stage === 'quarterfinal') return 'Cuartos de final'
    if (stage === 'round_of_16') return 'Octavos de final'
    if (stage === 'round_of_32') return 'Ronda de 32'
    return stage
}

export function parseRoundKey(round) {
    if (typeof round !== 'string') return { kind: 'other', raw: String(round ?? '') }

    if (round.startsWith('group:')) {
        return { kind: 'group', groupName: round.slice('group:'.length) }
    }

    if (round.startsWith('ko:')) {
        const parts = round.split(':')
        const stage = parts[1]
        const matchNumber = Number.parseInt(parts[2], 10)

        return {
            kind: 'ko',
            stage,
            matchNumber: Number.isInteger(matchNumber) ? matchNumber : null,
        }
    }

    return { kind: 'other', raw: round }
}

export function roundLabel(round) {
    const parsed = parseRoundKey(round)

    if (parsed.kind === 'group') {
        const name = parsed.groupName || ''
        return name ? `Grupo ${name}` : 'Grupo'
    }

    if (parsed.kind === 'ko') {
        const label = stageLabel(parsed.stage)
        return parsed.matchNumber ? `${label} · Partido ${parsed.matchNumber}` : label
    }

    if (!round) return 'Ronda'
    return String(round)
}

export function compareRoundKeys(a, b) {
    const pa = parseRoundKey(a)
    const pb = parseRoundKey(b)

    const kindOrder = { group: 1, ko: 2, other: 3 }
    const aKind = kindOrder[pa.kind] ?? 99
    const bKind = kindOrder[pb.kind] ?? 99
    if (aKind !== bKind) return aKind - bKind

    if (pa.kind === 'group' && pb.kind === 'group') {
        const ga = (pa.groupName || '').toUpperCase()
        const gb = (pb.groupName || '').toUpperCase()
        return ga > gb ? 1 : ga < gb ? -1 : 0
    }

    if (pa.kind === 'ko' && pb.kind === 'ko') {
        const stageOrder = {
            round_of_32: 1,
            round_of_16: 2,
            quarterfinal: 3,
            semifinal: 4,
            final: 5,
        }

        const sa = stageOrder[pa.stage] ?? 99
        const sb = stageOrder[pb.stage] ?? 99
        if (sa !== sb) return sa - sb

        const ma = pa.matchNumber ?? 999
        const mb = pb.matchNumber ?? 999
        return ma - mb
    }

    const ra = pa.raw ?? String(a ?? '')
    const rb = pb.raw ?? String(b ?? '')
    return ra > rb ? 1 : ra < rb ? -1 : 0
}
