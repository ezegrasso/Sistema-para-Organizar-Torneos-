const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { getModels } = require('../models');
const { determineTournamentFormat, generateKnockoutBracket } = require('./tournamentLogic');
const { recalculateAndPersistTournamentStandings } = require('./standingsService');

const BYE_TEAM_NAME = 'BYE';
const PENDING_TEAM_NAME = 'PENDIENTE';

function knockoutRoundKey(stage, matchNumber) {
    return `ko:${stage}:${matchNumber}`;
}

function parseKnockoutRoundKey(round) {
    if (typeof round !== 'string') return null;
    if (!round.startsWith('ko:')) return null;

    const parts = round.split(':');
    if (parts.length < 3) return null;

    const stage = parts[1];
    const matchNumber = Number.parseInt(parts[2], 10);
    if (!stage || !Number.isInteger(matchNumber)) return null;

    return { stage, matchNumber };
}

function stagesForSize(size) {
    if (size === 4) return ['semifinal', 'final'];
    if (size === 8) return ['quarterfinal', 'semifinal', 'final'];
    if (size === 16) return ['round_of_16', 'quarterfinal', 'semifinal', 'final'];
    if (size === 32) return ['round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final'];
    return [];
}

function stageOrderIndex(stage) {
    const order = {
        round_of_32: 1,
        round_of_16: 2,
        quarterfinal: 3,
        semifinal: 4,
        final: 5,
    };
    return order[stage] ?? 999;
}

function bracketOrderSeedRanks(size) {
    // Devuelve un array de "seed ranks" (1..size) en el orden top-to-bottom del cuadro.
    // Importante: `advanceKnockoutBracket` empareja 1-2, 3-4, etc. según `matchNumber`.
    // Como `generateKnockoutBracket` asigna `matchNumber` incremental por posición, necesitamos
    // alimentar los equipos en este orden para que el árbol del bracket quede estándar.
    if (size === 4) return [1, 2, 3, 4]; // (1 vs 4), (2 vs 3)
    if (size === 8) return [1, 4, 3, 2, 7, 6, 5, 8]; // (1v8),(4v5),(3v6),(2v7)
    if (size === 16) return [1, 8, 5, 4, 3, 6, 7, 2, 15, 10, 11, 14, 13, 12, 9, 16];
    if (size === 32) {
        return [
            1, 16, 9, 8, 5, 12, 13, 4, 3, 14, 11, 6, 7, 10, 15, 2,
            31, 18, 23, 26, 27, 22, 19, 30, 29, 20, 21, 28, 25, 24, 17, 32,
        ];
    }
    return Array.from({ length: size }, (_, i) => i + 1);
}

function reorderTeamsToBracketOrder(teamsBySeedRank) {
    if (!Array.isArray(teamsBySeedRank)) return teamsBySeedRank;
    const size = teamsBySeedRank.length;
    const order = bracketOrderSeedRanks(size);
    if (!order || order.length !== size) return teamsBySeedRank;
    return order.map((seedRank) => teamsBySeedRank[seedRank - 1]);
}

function firstStageForSize(size) {
    if (size === 4) return 'semifinal';
    if (size === 8) return 'quarterfinal';
    if (size === 16) return 'round_of_16';
    if (size === 32) return 'round_of_32';
    return null;
}

function buildFirstRoundPairsTwoQualifiersPerGroup(orderedGroups) {
    // Cruces por reglamento típico en bloques de 4 zonas:
    // A1 vs D2, B1 vs C2, C1 vs B2, D1 vs A2 (y lo mismo en el bloque siguiente)
    const winners = orderedGroups.map((g) => g.standings[0].teamId);
    const runners = orderedGroups.map((g) => g.standings[1].teamId);

    const n = orderedGroups.length;
    if (![2, 4, 8].includes(n)) return null;

    const pairs = [];

    const buildBlock = (startIdx, blockSize) => {
        const w = winners.slice(startIdx, startIdx + blockSize);
        const r = runners.slice(startIdx, startIdx + blockSize);

        if (blockSize === 2) {
            // A/B
            pairs.push([w[0], r[1]]); // A1 vs B2
            pairs.push([w[1], r[0]]); // B1 vs A2
            return;
        }

        // A-D (o E-H)
        pairs.push([w[0], r[3]]);
        pairs.push([w[1], r[2]]);
        pairs.push([w[2], r[1]]);
        pairs.push([w[3], r[0]]);
    };

    if (n === 2) {
        buildBlock(0, 2);
    } else if (n === 4) {
        buildBlock(0, 4);
    } else if (n === 8) {
        buildBlock(0, 4);
        buildBlock(4, 4);
    }

    return pairs;
}

function inferBracketSizeFromStage(stage, matchCount) {
    // matchCount = size/2 en la primera ronda
    if (stage === 'semifinal' && matchCount === 2) return 4;
    if (stage === 'quarterfinal' && matchCount === 4) return 8;
    if (stage === 'round_of_16' && matchCount === 8) return 16;
    if (stage === 'round_of_32' && matchCount === 16) return 32;
    return null;
}

function compareStandingsRows(a, b) {
    // Ordena como calculateGroupStandings (lo relevante para seed)
    if ((b.points ?? 0) !== (a.points ?? 0)) return (b.points ?? 0) - (a.points ?? 0);
    if ((b.matchesWon ?? 0) !== (a.matchesWon ?? 0)) return (b.matchesWon ?? 0) - (a.matchesWon ?? 0);
    if ((b.gamesDiff ?? 0) !== (a.gamesDiff ?? 0)) return (b.gamesDiff ?? 0) - (a.gamesDiff ?? 0);
    if ((b.gamesWon ?? 0) !== (a.gamesWon ?? 0)) return (b.gamesWon ?? 0) - (a.gamesWon ?? 0);
    return (a.teamId ?? 0) > (b.teamId ?? 0) ? 1 : -1;
}

function normalizeGroupName(name) {
    return String(name || '').trim().toUpperCase();
}

function assertHasTopN(group, n) {
    const standings = Array.isArray(group?.standings) ? group.standings : [];
    if (!Number.isInteger(n) || n <= 0) return false;
    if (standings.length < n) return false;
    for (let i = 0; i < n; i += 1) {
        if (standings[i]?.teamId == null) return false;
    }
    return true;
}

async function getOrCreateByeTeamId(tournamentId, { transaction } = {}) {
    const { Tournament, Team } = getModels();

    const t = await Tournament.findByPk(tournamentId, { transaction });
    if (!t) {
        const err = new Error('Torneo no encontrado');
        err.status = 404;
        throw err;
    }

    const organizationId = t.organizationId ?? null;

    let bye = await Team.findOne({
        where: {
            player1Name: BYE_TEAM_NAME,
            player2Name: BYE_TEAM_NAME,
            organizationId,
        },
        transaction,
    });

    if (!bye) {
        bye = await Team.create(
            {
                player1Name: BYE_TEAM_NAME,
                player2Name: BYE_TEAM_NAME,
                organizationId,
                player1Phone: null,
                player2Phone: null,
            },
            { transaction }
        );
    }

    return bye.id;
}

async function getOrCreatePendingTeamId(tournamentId, { transaction } = {}) {
    const { Tournament, Team } = getModels();

    const t = await Tournament.findByPk(tournamentId, { transaction });
    if (!t) {
        const err = new Error('Torneo no encontrado');
        err.status = 404;
        throw err;
    }

    const organizationId = t.organizationId ?? null;

    let pending = await Team.findOne({
        where: {
            player1Name: PENDING_TEAM_NAME,
            player2Name: PENDING_TEAM_NAME,
            organizationId,
        },
        transaction,
    });

    if (!pending) {
        pending = await Team.create(
            {
                player1Name: PENDING_TEAM_NAME,
                player2Name: PENDING_TEAM_NAME,
                organizationId,
                player1Phone: null,
                player2Phone: null,
            },
            { transaction }
        );
    }

    return pending.id;
}

async function selectKnockoutTeamsFromGroups(tournamentId, desiredSize, { category, includeLegacyNull = false } = {}) {
    const groupsWithStandings = await recalculateAndPersistTournamentStandings(tournamentId, {
        category,
        includeLegacyNull,
    });

    if (!Array.isArray(groupsWithStandings) || groupsWithStandings.length === 0) {
        const err = new Error('No hay zonas para armar eliminatorias');
        err.status = 400;
        throw err;
    }

    const orderedGroups = [...groupsWithStandings].sort((ga, gb) => {
        const a = normalizeGroupName(ga?.name);
        const b = normalizeGroupName(gb?.name);
        if (a && b) return a.localeCompare(b, 'es', { numeric: true });
        return 0;
    });

    // Por reglamento (opción A confirmada): en 27-32 (9/10 zonas con cuadro de 32) clasifican SOLO 1º y 2º.
    // El resto del cuadro se completa con BYE.
    const wantsThirdPlace = false;

    if (!orderedGroups.every((g) => assertHasTopN(g, 2))) {
        const err = new Error('Faltan resultados de zona (1º/2º) para generar las llaves finales');
        err.status = 400;
        throw err;
    }

    const winnersRows = orderedGroups.map((g) => ({ ...g.standings[0], groupName: g.name }));
    const runnersRows = orderedGroups.map((g) => ({ ...g.standings[1], groupName: g.name }));
    const thirdRows = [];

    const winners = winnersRows.map((r) => r.teamId);
    const runnersUp = runnersRows.map((r) => r.teamId);
    const thirds = thirdRows.map((r) => r.teamId);

    // Caso exacto: 2 por zona calza con el cuadro.
    if (orderedGroups.length * 2 === desiredSize) {
        const seeded = [...winners, ...runnersUp].filter((x) => x != null);
        if (seeded.length === desiredSize) return seeded;
    }

    if (wantsThirdPlace) {
        // (reservado)
        return [...winners, ...runnersUp, ...thirds].filter((x) => x != null);
    }

    // Casos reglamentarios con BYEs (cuadro más grande que clasificados)
    // Nota: luego se completará con BYE al final de la lista de seeds.
    // 3 zonas (9-11 parejas): cuadro de 8 con 2 BYEs. Evita C1 vs C2.
    if (orderedGroups.length === 3 && desiredSize === 8) {
        const a1 = winners[0];
        const b1 = winners[1];
        const c1 = winners[2];
        const a2 = runnersUp[0];
        const b2 = runnersUp[1];
        const c2 = runnersUp[2];
        return [a1, b1, c1, b2, c2, a2].filter((x) => x != null);
    }

    // 5 zonas (15-17 parejas): 10 clasificados → cuadro de 16 con 6 BYEs.
    // Damos BYE a los 5 ganadores de zona + el mejor 2º.
    if (orderedGroups.length === 5 && desiredSize === 16) {
        const bestRunner = [...runnersRows].sort(compareStandingsRows)[0];
        const remainingRunners = runnersRows
            .filter((r) => r.teamId !== bestRunner?.teamId)
            .sort((ra, rb) => normalizeGroupName(ra.groupName).localeCompare(normalizeGroupName(rb.groupName), 'es'));

        const seeded = [
            ...winners,
            bestRunner?.teamId,
            ...remainingRunners.map((r) => r.teamId),
        ].filter((x) => x != null);

        // Debe dar 10 ids
        return seeded;
    }

    // 6 zonas (18-20 parejas): 12 clasificados → cuadro de 16 con 4 BYEs.
    // Priorizamos ganadores A-D como seeds 1-4 (BYE) y ordenamos el resto por letra para cruces limpios.
    if (orderedGroups.length === 6 && desiredSize === 16) {
        const seeded = [...winners, ...runnersUp].filter((x) => x != null);
        return seeded;
    }

    // Fallback: si llegamos acá, tomamos 1º/2º de zona en el orden natural.
    return [...winners, ...runnersUp].filter((x) => x != null);
}

async function selectKnockoutTeamsFromRegistrations(tournamentId, desiredSize, { category, includeLegacyNull = false } = {}) {
    const { Registration } = getModels();

    const whereCategory = category
        ? (includeLegacyNull ? { [Op.or]: [{ category }, { category: null }] } : { category })
        : {};

    const regs = await Registration.findAll({
        where: { tournamentId, ...whereCategory },
        order: [['id', 'ASC']],
    });

    return regs.map((r) => r.teamId).filter(Boolean).slice(0, desiredSize);
}

async function buildKnockoutParticipants(tournamentId, { source, category, includeLegacyNull = false } = {}) {
    const { Registration, Group } = getModels();

    const whereCategory = category
        ? (includeLegacyNull ? { [Op.or]: [{ category }, { category: null }] } : { category })
        : {};

    const teamCount = await Registration.count({ where: { tournamentId, ...whereCategory } });
    if (!teamCount) {
        const err = new Error('No hay equipos inscriptos para generar eliminatorias');
        err.status = 400;
        throw err;
    }

    const format = determineTournamentFormat(teamCount);
    const desiredSize = format.knockoutStageSize;

    if (!desiredSize || desiredSize <= 0) {
        const err = new Error('Este torneo no requiere eliminatorias');
        err.status = 400;
        throw err;
    }

    if (![4, 8, 16, 32].includes(desiredSize)) {
        const err = new Error('El tamaño de eliminatorias soportado es 4, 8, 16 o 32');
        err.status = 400;
        throw err;
    }

    const groupCount = await Group.count({ where: { tournamentId, ...whereCategory } });

    let teamIds;
    if (source === 'registrations') {
        teamIds = await selectKnockoutTeamsFromRegistrations(tournamentId, desiredSize, { category, includeLegacyNull });
    } else if (source === 'groups' || groupCount > 0) {
        teamIds = await selectKnockoutTeamsFromGroups(tournamentId, desiredSize, { category, includeLegacyNull });
    } else {
        teamIds = await selectKnockoutTeamsFromRegistrations(tournamentId, desiredSize, { category, includeLegacyNull });
    }

    if (!Array.isArray(teamIds) || teamIds.length < 2) {
        const err = new Error('No hay suficientes equipos clasificados para armar eliminatorias');
        err.status = 400;
        throw err;
    }

    return { desiredSize, teamIds, teamCount, groupCount };
}

async function listKnockoutMatches(tournamentId, { transaction, category, includeLegacyNull = false } = {}) {
    const { Match, Team } = getModels();

    const whereCategory = category
        ? (includeLegacyNull ? { [Op.or]: [{ category }, { category: null }] } : { category })
        : {};

    const matches = await Match.findAll({
        where: {
            tournamentId,
            ...whereCategory,
            round: { [Op.like]: 'ko:%' },
        },
        include: [
            { model: Team, as: 'team1' },
            { model: Team, as: 'team2' },
            { model: Team, as: 'winner' },
        ],
        transaction,
    });

    matches.sort((a, b) => {
        const pa = parseKnockoutRoundKey(a.round);
        const pb = parseKnockoutRoundKey(b.round);
        const sa = pa?.stage;
        const sb = pb?.stage;

        if (sa && sb) {
            const oa = stageOrderIndex(sa);
            const ob = stageOrderIndex(sb);
            if (oa !== ob) return oa - ob;
            return (pa.matchNumber ?? 0) - (pb.matchNumber ?? 0);
        }

        return (a.id ?? 0) - (b.id ?? 0);
    });

    return matches;
}

async function generateAndPersistKnockoutFirstRound(
    tournamentId,
    { source, replaceExisting = true, category, includeLegacyNull = false } = {}
) {
    const { Match, Team } = getModels();

    const { desiredSize, teamIds, groupCount } = await buildKnockoutParticipants(tournamentId, {
        source,
        category,
        includeLegacyNull,
    });

    return sequelize.transaction(async (transaction) => {
        const whereCategory = category
            ? (includeLegacyNull ? { [Op.or]: [{ category }, { category: null }] } : { category })
            : {};

        if (replaceExisting) {
            await Match.destroy({
                where: { tournamentId, round: { [Op.like]: 'ko:%' }, ...whereCategory },
                transaction,
            });
        } else {
            const existing = await Match.count({
                where: { tournamentId, round: { [Op.like]: 'ko:%' }, ...whereCategory },
                transaction,
            });
            if (existing > 0) {
                const err = new Error('Ya existen eliminatorias generadas para este torneo');
                err.status = 409;
                throw err;
            }
        }

        const createKoRows = async ({ stage, pairs, byeTeamId }) => {
            const rows = pairs.map(([team1Id, team2Id], idx) => {
                const isBye1 = byeTeamId != null && team1Id === byeTeamId;
                const isBye2 = byeTeamId != null && team2Id === byeTeamId;

                let winnerId = null;
                let score1 = null;
                let score2 = null;

                if (isBye1 && !isBye2) {
                    winnerId = team2Id;
                    score1 = 0;
                    score2 = 2;
                } else if (!isBye1 && isBye2) {
                    winnerId = team1Id;
                    score1 = 2;
                    score2 = 0;
                }

                return {
                    tournamentId,
                    category: category || null,
                    round: knockoutRoundKey(stage, idx + 1),
                    team1Id,
                    team2Id,
                    score1,
                    score2,
                    winnerId,
                };
            });

            await Match.bulkCreate(rows, { transaction });
            const matches = await listKnockoutMatches(tournamentId, { transaction, category, includeLegacyNull });
            return { desiredSize, createdCount: rows.length, matches };
        };

        const loadOrderedGroupsWithStandings = async () => {
            const groupsWithStandings = await recalculateAndPersistTournamentStandings(tournamentId, {
                transaction,
                category,
                includeLegacyNull,
            });

            const orderedGroups = [...groupsWithStandings].sort((ga, gb) => {
                const a = normalizeGroupName(ga?.name);
                const b = normalizeGroupName(gb?.name);
                if (a && b) return a.localeCompare(b, 'es', { numeric: true });
                return 0;
            });

            return orderedGroups;
        };

        // Template reglamentario (imagen): 21-23 parejas
        // 7 zonas (A-G), clasifican 1º/2º y hay BYE solo para 1º Zona A y 1º Zona B.
        // Se modela como cuadro de 16 con BYE, con matchNumbers ordenados para que el avance
        // genere QF: (A1 vs ganador(F2/G2)) y (B1 vs ganador(G1/E2)).
        if ((source === 'groups' || groupCount > 0) && groupCount === 7 && desiredSize === 16) {
            const orderedGroups = await loadOrderedGroupsWithStandings();
            if (orderedGroups.length === 7 && orderedGroups.every((g) => assertHasTopN(g, 2))) {
                const byName = new Map(orderedGroups.map((g) => [normalizeGroupName(g.name), g]));
                const A = byName.get('A');
                const B = byName.get('B');
                const C = byName.get('C');
                const D = byName.get('D');
                const E = byName.get('E');
                const F = byName.get('F');
                const G = byName.get('G');

                if (A && B && C && D && E && F && G) {
                    const byeTeamId = await getOrCreateByeTeamId(tournamentId, { transaction });
                    const stage = 'round_of_16';

                    const pairs = [
                        [A.standings[0].teamId, byeTeamId], // M1: A1 BYE
                        [F.standings[1].teamId, G.standings[1].teamId], // M2: F2 vs G2
                        [E.standings[0].teamId, C.standings[1].teamId], // M3: E1 vs C2
                        [B.standings[1].teamId, D.standings[0].teamId], // M4: B2 vs D1
                        [C.standings[0].teamId, A.standings[1].teamId], // M5: C1 vs A2
                        [D.standings[1].teamId, F.standings[0].teamId], // M6: D2 vs F1
                        [B.standings[0].teamId, byeTeamId], // M7: B1 BYE
                        [G.standings[0].teamId, E.standings[1].teamId], // M8: G1 vs E2
                    ];

                    return createKoRows({ stage, pairs, byeTeamId });
                }
            }
        }

        // Template reglamentario (imagen): 30-32 parejas
        // 10 zonas (A-J), clasifican 1º/2º; el cuadro se completa con BYEs.
        // Se modela como cuadro de 32 donde el primer stage es round_of_32.
        // MatchNumbers elegidos para que los octavos (round_of_16) queden como el gráfico:
        // A1 vs ganador(C2/F2), I1 vs H1, E1 vs J2, D1 vs ganador(G2/B2),
        // C1 vs ganador(A2/H2), I2 vs F1, J1 vs G1, B1 vs ganador(E2/D2).
        if ((source === 'groups' || groupCount > 0) && groupCount === 10 && desiredSize === 32) {
            const orderedGroups = await loadOrderedGroupsWithStandings();
            if (orderedGroups.length === 10 && orderedGroups.every((g) => assertHasTopN(g, 2))) {
                const byName = new Map(orderedGroups.map((g) => [normalizeGroupName(g.name), g]));
                const A = byName.get('A');
                const B = byName.get('B');
                const C = byName.get('C');
                const D = byName.get('D');
                const E = byName.get('E');
                const F = byName.get('F');
                const G = byName.get('G');
                const H = byName.get('H');
                const I = byName.get('I');
                const J = byName.get('J');

                if (A && B && C && D && E && F && G && H && I && J) {
                    const byeTeamId = await getOrCreateByeTeamId(tournamentId, { transaction });
                    const stage = 'round_of_32';

                    const pairs = [
                        [A.standings[0].teamId, byeTeamId], // M1: A1 BYE
                        [C.standings[1].teamId, F.standings[1].teamId], // M2: C2 vs F2
                        [I.standings[0].teamId, byeTeamId], // M3: I1 BYE
                        [H.standings[0].teamId, byeTeamId], // M4: H1 BYE
                        [E.standings[0].teamId, byeTeamId], // M5: E1 BYE
                        [J.standings[1].teamId, byeTeamId], // M6: J2 BYE
                        [D.standings[0].teamId, byeTeamId], // M7: D1 BYE
                        [G.standings[1].teamId, B.standings[1].teamId], // M8: G2 vs B2
                        [C.standings[0].teamId, byeTeamId], // M9: C1 BYE
                        [A.standings[1].teamId, H.standings[1].teamId], // M10: A2 vs H2
                        [I.standings[1].teamId, byeTeamId], // M11: I2 BYE
                        [F.standings[0].teamId, byeTeamId], // M12: F1 BYE
                        [J.standings[0].teamId, byeTeamId], // M13: J1 BYE
                        [G.standings[0].teamId, byeTeamId], // M14: G1 BYE
                        [B.standings[0].teamId, byeTeamId], // M15: B1 BYE
                        [E.standings[1].teamId, D.standings[1].teamId], // M16: E2 vs D2
                    ];

                    return createKoRows({ stage, pairs, byeTeamId });
                }
            }
        }

        // Template reglamentario (imagen): 27-29 parejas
        // 9 zonas (A-I), clasifican 1º/2º; el cuadro se completa con BYEs.
        // Queda: A1 vs ganador(B2/C2) y B1 vs ganador(D2/A2), y el resto de cruces directos en octavos.
        if ((source === 'groups' || groupCount > 0) && groupCount === 9 && desiredSize === 32) {
            const orderedGroups = await loadOrderedGroupsWithStandings();
            if (orderedGroups.length === 9 && orderedGroups.every((g) => assertHasTopN(g, 2))) {
                const byName = new Map(orderedGroups.map((g) => [normalizeGroupName(g.name), g]));
                const A = byName.get('A');
                const B = byName.get('B');
                const C = byName.get('C');
                const D = byName.get('D');
                const E = byName.get('E');
                const F = byName.get('F');
                const G = byName.get('G');
                const H = byName.get('H');
                const I = byName.get('I');

                if (A && B && C && D && E && F && G && H && I) {
                    const byeTeamId = await getOrCreateByeTeamId(tournamentId, { transaction });
                    const stage = 'round_of_32';

                    // Importante: matchNumbers elegidos para que el armado automático de round_of_16
                    // sea exactamente el del gráfico.
                    const pairs = [
                        [A.standings[0].teamId, byeTeamId], // M1: A1 BYE
                        [B.standings[1].teamId, C.standings[1].teamId], // M2: B2 vs C2

                        [I.standings[0].teamId, byeTeamId], // M3: I1 BYE
                        [H.standings[0].teamId, byeTeamId], // M4: H1 BYE

                        [E.standings[0].teamId, byeTeamId], // M5: E1 BYE
                        [G.standings[1].teamId, byeTeamId], // M6: G2 BYE

                        [D.standings[0].teamId, byeTeamId], // M7: D1 BYE
                        [F.standings[1].teamId, byeTeamId], // M8: F2 BYE

                        [C.standings[0].teamId, byeTeamId], // M9: C1 BYE
                        [E.standings[1].teamId, byeTeamId], // M10: E2 BYE

                        [H.standings[1].teamId, byeTeamId], // M11: H2 BYE
                        [F.standings[0].teamId, byeTeamId], // M12: F1 BYE

                        [G.standings[0].teamId, byeTeamId], // M13: G1 BYE
                        [I.standings[1].teamId, byeTeamId], // M14: I2 BYE

                        [B.standings[0].teamId, byeTeamId], // M15: B1 BYE
                        [D.standings[1].teamId, A.standings[1].teamId], // M16: D2 vs A2
                    ];

                    return createKoRows({ stage, pairs, byeTeamId });
                }
            }
        }

        // Caso reglamentario: 2 clasificados por zona y calza exacto con el cuadro.
        // Para 21-23 suele ser 8 zonas -> 16 (y puede haber una zona de 2 equipos, igual define 1º/2º).
        if ((source === 'groups' || groupCount > 0) && groupCount * 2 === desiredSize && [2, 4, 8].includes(groupCount)) {
            const groupsWithStandings = await recalculateAndPersistTournamentStandings(tournamentId, {
                transaction,
                category,
                includeLegacyNull,
            });

            const orderedGroups = [...groupsWithStandings].sort((ga, gb) => {
                const a = normalizeGroupName(ga?.name);
                const b = normalizeGroupName(gb?.name);
                if (a && b) return a.localeCompare(b, 'es', { numeric: true });
                return 0;
            });

            if (orderedGroups.length === groupCount && orderedGroups.every((g) => assertHasTopN(g, 2))) {
                const pairs = buildFirstRoundPairsTwoQualifiersPerGroup(orderedGroups);
                const stage = firstStageForSize(desiredSize);

                if (pairs && stage) {
                    const rows = pairs.map(([team1Id, team2Id], idx) => ({
                        tournamentId,
                        category: category || null,
                        round: knockoutRoundKey(stage, idx + 1),
                        team1Id,
                        team2Id,
                        score1: null,
                        score2: null,
                        winnerId: null,
                    }));

                    await Match.bulkCreate(rows, { transaction });
                    const matches = await listKnockoutMatches(tournamentId, { transaction, category, includeLegacyNull });
                    return { desiredSize, createdCount: rows.length, matches };
                }
            }
        }

        const seededIds = [...teamIds];
        let byeTeamId = null;
        if (seededIds.length < desiredSize) {
            byeTeamId = await getOrCreateByeTeamId(tournamentId, { transaction });
            while (seededIds.length < desiredSize) seededIds.push(byeTeamId);
        }

        const uniqueIds = Array.from(new Set(seededIds));
        const teams = await Team.findAll({ where: { id: uniqueIds }, transaction });

        const byId = new Map(teams.map((t) => [t.id, t]));
        const teamsBySeedRank = seededIds.map((id) => byId.get(id)).filter(Boolean);

        if (teamsBySeedRank.length !== desiredSize) {
            const err = new Error('No se pudieron cargar los equipos para generar las eliminatorias');
            err.status = 400;
            throw err;
        }

        const teamsInBracketOrder = reorderTeamsToBracketOrder(teamsBySeedRank);
        const bracket = generateKnockoutBracket(teamsInBracketOrder);
        const firstRound = bracket.filter((m) => typeof m.team1 === 'object' && typeof m.team2 === 'object');

        const rows = firstRound.map((m) => {
            const team1Id = m.team1.id;
            const team2Id = m.team2.id;
            const isBye1 = byeTeamId != null && team1Id === byeTeamId;
            const isBye2 = byeTeamId != null && team2Id === byeTeamId;

            let winnerId = null;
            let score1 = null;
            let score2 = null;

            // Auto-advance: si uno es BYE, gana el otro.
            if (isBye1 && !isBye2) {
                winnerId = team2Id;
                score1 = 0;
                score2 = 2;
            } else if (!isBye1 && isBye2) {
                winnerId = team1Id;
                score1 = 2;
                score2 = 0;
            }

            return {
                tournamentId,
                category: category || null,
                round: knockoutRoundKey(m.round, m.matchNumber),
                team1Id,
                team2Id,
                score1,
                score2,
                winnerId,
            };
        });

        const created = await Match.bulkCreate(rows, { transaction });

        const matches = await listKnockoutMatches(tournamentId, { transaction, category, includeLegacyNull });
        return { desiredSize, createdCount: created.length, matches };
    });
}

async function advanceKnockoutBracket(
    tournamentId,
    { replaceExisting = false, category, includeLegacyNull = false } = {}
) {
    const { Match } = getModels();

    const whereCategory = category
        ? (includeLegacyNull ? { [Op.or]: [{ category }, { category: null }] } : { category })
        : {};

    return sequelize.transaction(async (transaction) => {
        const pendingTeamId = await getOrCreatePendingTeamId(tournamentId, { transaction });

        const existing = await Match.findAll({
            where: { tournamentId, round: { [Op.like]: 'ko:%' }, ...whereCategory },
            order: [['id', 'ASC']],
            transaction,
        });

        const byStage = new Map();
        for (const m of existing) {
            const parsed = parseKnockoutRoundKey(m.round);
            if (!parsed) continue;
            if (!byStage.has(parsed.stage)) byStage.set(parsed.stage, new Map());
            byStage.get(parsed.stage).set(parsed.matchNumber, m);
        }

        // Detecta size a partir de la primera ronda existente
        const firstStage = ['round_of_32', 'round_of_16', 'quarterfinal', 'semifinal'].find((s) => byStage.has(s));
        if (!firstStage) {
            const err = new Error('No hay partidos de eliminatorias para avanzar');
            err.status = 400;
            throw err;
        }

        const firstStageMatches = byStage.get(firstStage);
        const size = inferBracketSizeFromStage(firstStage, firstStageMatches.size);
        if (!size) {
            const err = new Error('No se pudo inferir el tamaño de las eliminatorias');
            err.status = 400;
            throw err;
        }

        const stages = stagesForSize(size);
        const created = [];

        const hasResult = (m) => {
            if (!m) return false;
            if (m.winnerId != null) return true;
            if (m.score1 != null || m.score2 != null) return true;
            if (m.setsJson != null && String(m.setsJson).trim() !== '') return true;
            return false;
        };

        for (let i = 0; i < stages.length - 1; i += 1) {
            const stage = stages[i];
            const nextStage = stages[i + 1];

            const stageMap = byStage.get(stage);
            if (!stageMap) continue;

            const expectedNextCount = Math.max(1, Math.floor(size / (2 ** (i + 2))));
            for (let matchNumber = 1; matchNumber <= expectedNextCount; matchNumber += 1) {
                const left = stageMap.get(matchNumber * 2 - 1) || null;
                const right = stageMap.get(matchNumber * 2) || null;

                if (!left && !right) continue;
                const leftWinnerId = left?.winnerId ?? null;
                const rightWinnerId = right?.winnerId ?? null;
                if (!leftWinnerId && !rightWinnerId) continue;

                const nextKey = knockoutRoundKey(nextStage, matchNumber);
                const existingNext = await Match.findOne({
                    where: { tournamentId, round: nextKey, ...whereCategory },
                    transaction,
                });

                const desiredTeam1Id = leftWinnerId || pendingTeamId;
                const desiredTeam2Id = rightWinnerId || pendingTeamId;

                if (!existingNext) {
                    // eslint-disable-next-line no-await-in-loop
                    const m = await Match.create(
                        {
                            tournamentId,
                            category: category || null,
                            round: nextKey,
                            team1Id: desiredTeam1Id,
                            team2Id: desiredTeam2Id,
                            score1: null,
                            score2: null,
                            setsJson: null,
                            winnerId: null,
                        },
                        { transaction }
                    );

                    created.push(m);

                    if (!byStage.has(nextStage)) byStage.set(nextStage, new Map());
                    byStage.get(nextStage).set(matchNumber, m);
                    continue;
                }

                if (replaceExisting) {
                    // Reset de la llave siguiente para recalcular con los ganadores actuales
                    // eslint-disable-next-line no-await-in-loop
                    await existingNext.update(
                        {
                            team1Id: desiredTeam1Id,
                            team2Id: desiredTeam2Id,
                            score1: null,
                            score2: null,
                            setsJson: null,
                            winnerId: null,
                        },
                        { transaction }
                    );

                    if (!byStage.has(nextStage)) byStage.set(nextStage, new Map());
                    byStage.get(nextStage).set(matchNumber, existingNext);
                    continue;
                }

                // Avance parcial: completamos/actualizamos solo los lados disponibles
                const updates = {};
                if (leftWinnerId && existingNext.team1Id !== leftWinnerId) updates.team1Id = leftWinnerId;
                if (rightWinnerId && existingNext.team2Id !== rightWinnerId) updates.team2Id = rightWinnerId;

                if (Object.keys(updates).length > 0) {
                    if (hasResult(existingNext)) {
                        const err = new Error('No se puede avanzar: el partido de la siguiente ronda ya tiene resultado');
                        err.status = 409;
                        throw err;
                    }

                    // eslint-disable-next-line no-await-in-loop
                    await existingNext.update(updates, { transaction });
                }

                if (!byStage.has(nextStage)) byStage.set(nextStage, new Map());
                byStage.get(nextStage).set(matchNumber, existingNext);
            }
        }

        const matches = await listKnockoutMatches(tournamentId, { transaction, category, includeLegacyNull });
        return { createdCount: created.length, matches };
    });
}

module.exports = {
    knockoutRoundKey,
    parseKnockoutRoundKey,
    stagesForSize,
    listKnockoutMatches,
    generateAndPersistKnockoutFirstRound,
    advanceKnockoutBracket,
};
