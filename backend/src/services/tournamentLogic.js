function determineTournamentFormat(teamCount) {
    if (!Number.isInteger(teamCount) || teamCount <= 0) {
        throw new Error('La cantidad de equipos debe ser un entero positivo');
    }

    // Formatos por reglamento (draws del club)
    if (teamCount >= 6 && teamCount <= 8) {
        return { groups: 2, teamsPerGroup: Math.ceil(teamCount / 2), knockoutStageSize: 4 };
    }

    if (teamCount >= 9 && teamCount <= 11) {
        return { groups: 3, teamsPerGroup: Math.ceil(teamCount / 3), knockoutStageSize: 8 };
    }

    if (teamCount >= 12 && teamCount <= 14) {
        return { groups: 4, teamsPerGroup: Math.ceil(teamCount / 4), knockoutStageSize: 8 };
    }

    if (teamCount >= 15 && teamCount <= 17) {
        return { groups: 5, teamsPerGroup: Math.ceil(teamCount / 5), knockoutStageSize: 16 };
    }

    if (teamCount >= 18 && teamCount <= 20) {
        return { groups: 6, teamsPerGroup: Math.ceil(teamCount / 6), knockoutStageSize: 16 };
    }

    if (teamCount >= 21 && teamCount <= 23) {
        // Reglamento: 7 zonas (A-G) y cuadro final de 16 con BYEs para 1º Zona A y 1º Zona B.
        return { groups: 7, teamsPerGroup: Math.ceil(teamCount / 7), knockoutStageSize: 16 };
    }

    if (teamCount >= 27 && teamCount <= 29) {
        return { groups: 9, teamsPerGroup: Math.ceil(teamCount / 9), knockoutStageSize: 32 };
    }

    if (teamCount >= 30 && teamCount <= 32) {
        return { groups: 10, teamsPerGroup: Math.ceil(teamCount / 10), knockoutStageSize: 32 };
    }

    if (teamCount === 8) {
        return { groups: 2, teamsPerGroup: 4, knockoutStageSize: 4 };
    }

    if (teamCount === 12) {
        return { groups: 4, teamsPerGroup: 3, knockoutStageSize: 8 };
    }

    if (teamCount === 16) {
        return { groups: 0, teamsPerGroup: 0, knockoutStageSize: 16 };
    }

    if (teamCount > 16) {
        const teamsPerGroup = 4;
        const groups = Math.ceil(teamCount / teamsPerGroup);
        const knockoutStageSize = teamCount >= 32 ? 32 : 16;
        return { groups, teamsPerGroup, knockoutStageSize };
    }

    // Para valores no contemplados (ej.: 6, 10, 14) usamos criterio simple.
    const teamsPerGroup = teamCount <= 10 ? 3 : 4;
    const groups = Math.ceil(teamCount / teamsPerGroup);
    const knockoutStageSize = teamCount >= 8 ? 8 : 0;

    return { groups, teamsPerGroup, knockoutStageSize };
}

function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function toMinutes(time) {
    if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h, m] = time.split(':').map((x) => Number.parseInt(x, 10));
    if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
}

function canonicalDay(day) {
    if (day == null) return '';
    const raw = String(day).trim();
    if (!raw) return '';

    const normalized = raw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\./g, '')
        .trim();

    // Español (abreviado o completo)
    const es = {
        lun: 'mon',
        lunes: 'mon',
        mar: 'tue',
        martes: 'tue',
        mie: 'wed',
        mier: 'wed',
        miercoles: 'wed',
        jue: 'thu',
        jueves: 'thu',
        vie: 'fri',
        viernes: 'fri',
        sab: 'sat',
        sabado: 'sat',
        dom: 'sun',
        domingo: 'sun',
    };

    if (es[normalized]) return es[normalized];

    // Inglés (por si llega)
    const en = {
        mon: 'mon',
        monday: 'mon',
        tue: 'tue',
        tues: 'tue',
        tuesday: 'tue',
        wed: 'wed',
        wednesday: 'wed',
        thu: 'thu',
        thur: 'thu',
        thurs: 'thu',
        thursday: 'thu',
        fri: 'fri',
        friday: 'fri',
        sat: 'sat',
        saturday: 'sat',
        sun: 'sun',
        sunday: 'sun',
    };

    return en[normalized] || normalized;
}

function overlapMinutesForBlocks(a, b) {
    if (!a || !b) return 0;
    if (canonicalDay(a.day) !== canonicalDay(b.day)) return 0;
    const aStart = toMinutes(a.start);
    const aEnd = toMinutes(a.end);
    const bStart = toMinutes(b.start);
    const bEnd = toMinutes(b.end);
    if (aStart == null || aEnd == null || bStart == null || bEnd == null) return 0;
    const start = Math.max(aStart, bStart);
    const end = Math.min(aEnd, bEnd);
    return Math.max(0, end - start);
}

function overlapMinutes(aBlocks, bBlocks) {
    const a = Array.isArray(aBlocks) ? aBlocks : [];
    const b = Array.isArray(bBlocks) ? bBlocks : [];
    if (!a.length || !b.length) return 0;

    let total = 0;
    for (const ba of a) {
        for (const bb of b) {
            total += overlapMinutesForBlocks(ba, bb);
        }
    }
    return total;
}

function calculateAvailabilityConflictsForGroup(teamIds, availabilityByTeamId) {
    const ids = Array.isArray(teamIds)
        ? teamIds.filter((x) => x !== undefined && x !== null && String(x).trim() !== '')
        : [];

    const getBlocksById = (teamId) => {
        if (!availabilityByTeamId) return [];
        if (availabilityByTeamId instanceof Map) {
            const byRaw = availabilityByTeamId.get(teamId);
            if (byRaw) return byRaw;
            const byString = availabilityByTeamId.get(String(teamId));
            if (byString) return byString;
            const asNumber = Number(teamId);
            if (Number.isFinite(asNumber)) {
                const byNumber = availabilityByTeamId.get(asNumber);
                if (byNumber) return byNumber;
            }
            return [];
        }
        return availabilityByTeamId[teamId] || availabilityByTeamId[String(teamId)] || [];
    };

    const hasBlocks = (blocks) => Array.isArray(blocks) && blocks.length > 0;

    let conflictsCount = 0;
    const pairs = [];

    for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
            const aId = ids[i];
            const bId = ids[j];
            const aBlocks = getBlocksById(aId);
            const bBlocks = getBlocksById(bId);

            // Solo contamos conflicto si ambos declararon disponibilidad.
            if (!hasBlocks(aBlocks) || !hasBlocks(bBlocks)) continue;

            const overlap = overlapMinutes(aBlocks, bBlocks);
            if (overlap === 0) {
                conflictsCount += 1;
                pairs.push({ aTeamId: String(aId), bTeamId: String(bId) });
            }
        }
    }

    return { conflictsCount, pairs };
}

function assignTeamsToGroupsByAvailability(teams, numberOfGroups, availabilityByTeamId) {
    if (!Array.isArray(teams)) {
        throw new Error('Los equipos deben ser un array');
    }

    if (!Number.isInteger(numberOfGroups) || numberOfGroups <= 0) {
        throw new Error('La cantidad de grupos debe ser un entero positivo');
    }

    const shuffled = shuffleArray(teams);
    const maxSize = Math.ceil(shuffled.length / numberOfGroups);

    const groups = Array.from({ length: numberOfGroups }, (_, idx) => ({
        index: idx,
        teams: [],
        maxSize,
    }));

    const getBlocks = (team) => {
        const key = team?.id;
        if (!availabilityByTeamId) return [];
        if (availabilityByTeamId instanceof Map) {
            return availabilityByTeamId.get(key) || availabilityByTeamId.get(String(key)) || [];
        }
        return availabilityByTeamId[key] || availabilityByTeamId[String(key)] || [];
    };

    const hasBlocks = (blocks) => Array.isArray(blocks) && blocks.length > 0;

    // Seed: elegimos equipos con muchas disponibilidades pero tratando de que las "semillas"
    // sean lo más disímiles posibles (para separar, por ejemplo, viernes vs sábado cuando se pueda).
    const pool = shuffled
        .map((t) => ({ team: t, blocks: getBlocks(t) }))
        .sort((a, b) => (b.blocks?.length ?? 0) - (a.blocks?.length ?? 0));

    const seeds = [];
    const seedCount = Math.min(numberOfGroups, pool.length);
    if (seedCount > 0) {
        seeds.push(pool.shift());
    }

    while (seeds.length < seedCount && pool.length) {
        let bestIdx = 0;
        let bestScore = Number.POSITIVE_INFINITY;

        for (let i = 0; i < pool.length; i += 1) {
            const candidate = pool[i];
            let score = 0;
            for (const s of seeds) {
                score += overlapMinutes(candidate.blocks, s.blocks);
            }
            if (score < bestScore) {
                bestScore = score;
                bestIdx = i;
            }
        }

        seeds.push(pool.splice(bestIdx, 1)[0]);
    }

    for (let i = 0; i < seeds.length; i += 1) {
        groups[i].teams.push(seeds[i].team);
    }

    const totalMinutes = (blocks) => {
        const arr = Array.isArray(blocks) ? blocks : [];
        let sum = 0;
        for (const b of arr) {
            const start = toMinutes(b?.start);
            const end = toMinutes(b?.end);
            if (start == null || end == null) continue;
            if (canonicalDay(b?.day) === '') continue;
            sum += Math.max(0, end - start);
        }
        return sum;
    };

    // Colocamos primero a las parejas más restrictivas (menos minutos/menos bloques).
    // Esto reduce la probabilidad de terminar forzando un "solo sábado" dentro de un grupo "solo viernes".
    const remaining = pool
        .map((x) => ({ ...x, minutes: totalMinutes(x.blocks) }))
        .sort((a, b) => {
            const aHas = hasBlocks(a.blocks);
            const bHas = hasBlocks(b.blocks);
            if (aHas !== bHas) return aHas ? -1 : 1; // con disponibilidad primero

            // Más restrictivo primero
            if (a.minutes !== b.minutes) return a.minutes - b.minutes;
            const aLen = a.blocks?.length ?? 0;
            const bLen = b.blocks?.length ?? 0;
            if (aLen !== bLen) return aLen - bLen;
            return String(a.team?.id ?? '').localeCompare(String(b.team?.id ?? ''));
        });

    let tieCursor = 0;

    for (const item of remaining) {
        const team = item.team;
        const tBlocks = item.blocks;

        let bestGroupIdx = -1;
        let bestScore = -1;
        let bestConflicts = Number.POSITIVE_INFINITY;
        let bestSize = Number.POSITIVE_INFINITY;

        for (const g of groups) {
            if (g.teams.length >= g.maxSize) continue;

            let score = 0;
            let conflicts = 0;
            if (tBlocks && tBlocks.length) {
                for (const existing of g.teams) {
                    const eBlocks = getBlocks(existing);
                    const pairOverlap = overlapMinutes(tBlocks, eBlocks);
                    score += pairOverlap;
                    // Si ambos declararon disponibilidad y no hay solapamiento, contamos conflicto.
                    if (hasBlocks(tBlocks) && hasBlocks(eBlocks) && pairOverlap === 0) {
                        conflicts += 1;
                    }
                }
            }

            // Prioridad:
            // 1) Minimizar conflictos (parejas que no se pisan en horarios/día)
            // 2) Maximizar minutos de solapamiento
            // 3) Grupo más chico
            // 4) Rotación para desempatar
            // Si sigue empatado, rotar para evitar sesgo al primer grupo cuando score=0.
            const isBetter =
                conflicts < bestConflicts ||
                (conflicts === bestConflicts && score > bestScore) ||
                (conflicts === bestConflicts && score === bestScore && g.teams.length < bestSize) ||
                (conflicts === bestConflicts && score === bestScore && g.teams.length === bestSize && bestGroupIdx !== -1 && g.index === (tieCursor % numberOfGroups));

            if (isBetter) {
                bestScore = score;
                bestConflicts = conflicts;
                bestSize = g.teams.length;
                bestGroupIdx = g.index;
            }
        }

        if (bestGroupIdx === -1) {
            throw new Error('No se pudo asignar equipos sin exceder el tamaño máximo del grupo');
        }
        groups[bestGroupIdx].teams.push(team);
        tieCursor += 1;
    }

    return groups.map((g) => ({ index: g.index, teams: g.teams }));
}

function assignTeamsToGroups(teams, numberOfGroups) {
    if (!Array.isArray(teams)) {
        throw new Error('Los equipos deben ser un array');
    }

    if (!Number.isInteger(numberOfGroups) || numberOfGroups <= 0) {
        throw new Error('La cantidad de grupos debe ser un entero positivo');
    }

    const shuffled = shuffleArray(teams);
    const maxSize = Math.ceil(shuffled.length / numberOfGroups);

    const groups = Array.from({ length: numberOfGroups }, (_, idx) => ({
        index: idx,
        teams: [],
        maxSize,
    }));

    let cursor = 0;
    for (const team of shuffled) {
        let placed = false;
        for (let tries = 0; tries < numberOfGroups; tries += 1) {
            const g = groups[cursor % numberOfGroups];
            cursor += 1;

            if (g.teams.length < maxSize) {
                g.teams.push(team);
                placed = true;
                break;
            }
        }

        if (!placed) {
            throw new Error('No se pudo asignar equipos sin exceder el tamaño máximo del grupo');
        }
    }

    return groups.map((g) => ({ index: g.index, teams: g.teams }));
}

function roundNameForSize(size, stageIndex) {
    // stageIndex 0 = primera ronda
    if (size === 4) {
        return ['semifinal', 'final'][stageIndex];
    }
    if (size === 8) {
        return ['quarterfinal', 'semifinal', 'final'][stageIndex];
    }
    if (size === 16) {
        return ['round_of_16', 'quarterfinal', 'semifinal', 'final'][stageIndex];
    }
    if (size === 32) {
        return ['round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final'][stageIndex];
    }
    return `round_${stageIndex + 1}`;
}

function generateKnockoutBracket(teamsBySeed) {
    if (!Array.isArray(teamsBySeed)) {
        throw new Error('Los equipos deben ser un array');
    }

    const size = teamsBySeed.length;
    if (![4, 8, 16, 32].includes(size)) {
        throw new Error('Soporta solo eliminatorias de 4, 8, 16 o 32 equipos');
    }

    const firstRound = [];
    for (let i = 0; i < size / 2; i += 1) {
        const team1 = teamsBySeed[i];
        const team2 = teamsBySeed[size - 1 - i];
        firstRound.push({
            round: roundNameForSize(size, 0),
            matchNumber: i + 1,
            team1,
            team2,
        });
    }

    const rounds = [firstRound];

    // Genera rondas siguientes con placeholders tipo W<round><matchNumber>
    let currentSize = size;
    let stageIndex = 1;
    while (currentSize > 2) {
        const prevRound = rounds[rounds.length - 1];
        const nextRound = [];

        for (let i = 0; i < prevRound.length; i += 2) {
            const left = prevRound[i];
            const right = prevRound[i + 1];
            const matchNumber = i / 2 + 1;
            nextRound.push({
                round: roundNameForSize(size, stageIndex),
                matchNumber,
                team1: `W_${left.round}_${left.matchNumber}`,
                team2: `W_${right.round}_${right.matchNumber}`,
            });
        }

        rounds.push(nextRound);
        currentSize = currentSize / 2;
        stageIndex += 1;
    }

    return rounds.flat();
}

function calculateGroupStandings(teams, matches) {
    if (!Array.isArray(teams) || !Array.isArray(matches)) {
        throw new Error('Equipos y partidos deben ser arrays');
    }

    const table = new Map();

    for (const t of teams) {
        const key = t.id ?? t;
        table.set(key, {
            teamId: key,
            points: 0,
            matchesWon: 0,
            matchesLost: 0,
            gamesWon: 0,
            gamesLost: 0,
        });
    }

    for (const m of matches) {
        const team1Id = m.team1Id ?? m.team1_id;
        const team2Id = m.team2Id ?? m.team2_id;
        const score1 = m.score1;
        const score2 = m.score2;

        if (team1Id == null || team2Id == null) {
            continue;
        }
        if (score1 == null || score2 == null) {
            continue;
        }

        if (!table.has(team1Id) || !table.has(team2Id)) {
            continue;
        }

        const t1 = table.get(team1Id);
        const t2 = table.get(team2Id);

        t1.gamesWon += score1;
        t1.gamesLost += score2;
        t2.gamesWon += score2;
        t2.gamesLost += score1;

        if (score1 > score2) {
            t1.points += 2;
            t2.points += 1;
            t1.matchesWon += 1;
            t2.matchesLost += 1;
        } else if (score2 > score1) {
            t2.points += 2;
            t1.points += 1;
            t2.matchesWon += 1;
            t1.matchesLost += 1;
        }
    }

    const standings = Array.from(table.values()).map((row) => ({
        ...row,
        gamesDiff: row.gamesWon - row.gamesLost,
    }));

    standings.sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.matchesWon !== a.matchesWon) return b.matchesWon - a.matchesWon;
        if (b.gamesDiff !== a.gamesDiff) return b.gamesDiff - a.gamesDiff;
        if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
        return a.teamId > b.teamId ? 1 : -1;
    });

    return standings;
}

module.exports = {
    determineTournamentFormat,
    assignTeamsToGroups,
    assignTeamsToGroupsByAvailability,
    generateKnockoutBracket,
    calculateGroupStandings,
    calculateAvailabilityConflictsForGroup,
};
