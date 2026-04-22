const { getModels } = require('../models');
const { Op } = require('sequelize');
const { parseTournamentCategories, resolveTournamentCategory } = require('../utils/tournamentCategory');

const PENDING_TEAM_NAME = 'PENDIENTE';

function computeWinnerId(team1Id, team2Id, score1, score2) {
    if (score1 == null || score2 == null) return null;
    if (score1 === score2) return null;
    return score1 > score2 ? team1Id : team2Id;
}

function validateBestOfThreeSets(score1, score2) {
    const s1 = score1;
    const s2 = score2;

    if (s1 == null && s2 == null) return { ok: true };
    if (s1 == null || s2 == null) return { ok: false, message: 'Debés ingresar sets para ambos equipos' };

    if (!Number.isInteger(s1) || !Number.isInteger(s2)) {
        return { ok: false, message: 'Los sets deben ser números enteros' };
    }
    if (s1 < 0 || s1 > 2 || s2 < 0 || s2 > 2) {
        return { ok: false, message: 'Sets inválidos (rango 0 a 2)' };
    }

    const valid =
        (s1 === 2 && (s2 === 0 || s2 === 1)) ||
        (s2 === 2 && (s1 === 0 || s1 === 1));

    if (!valid) {
        return { ok: false, message: 'Resultado inválido: pádel es al mejor de 3 sets (2-0, 2-1, 0-2, 1-2)' };
    }

    return { ok: true };
}

function parseSetScoreString(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;

    // formatos: "6-4" o "6/4"
    const m = /^\s*(\d{1,2})\s*[-\/]\s*(\d{1,2})\s*$/.exec(raw);
    if (!m) return { error: 'Formato de set inválido (ej: 6-4)' };
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) {
        return { error: 'Valores de set inválidos' };
    }
    if (a === b) return { error: 'Un set no puede terminar empatado' };
    return { a, b };
}

function isValidPadelSet(a, b) {
    // Regla simplificada:
    // 6-x con x 0..4, o 7-5, o 7-6. Simétrico.
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    if (hi === 6) return lo >= 0 && lo <= 4;
    if (hi === 7) return lo === 5 || lo === 6;
    return false;
}

function parseAndValidateMatchSets(payload) {
    const rawSets = payload?.sets;
    if (!Array.isArray(rawSets)) return { ok: false, message: 'sets debe ser un array' };

    const trimmed = rawSets
        .map((s) => (s == null ? '' : String(s).trim()))
        .filter((s) => s !== '');

    if (trimmed.length === 0) {
        return { ok: true, sets: [], score1: null, score2: null, setsJson: null };
    }

    if (trimmed.length < 2 || trimmed.length > 3) {
        return { ok: false, message: 'Debés cargar 2 o 3 sets' };
    }

    const sets = [];
    let w1 = 0;
    let w2 = 0;
    for (const s of trimmed) {
        const parsed = parseSetScoreString(s);
        if (!parsed || parsed.error) {
            return { ok: false, message: parsed?.error || 'Set inválido' };
        }
        if (!isValidPadelSet(parsed.a, parsed.b)) {
            return { ok: false, message: 'Set inválido: usá 6-0..6-4, 7-5 o 7-6' };
        }
        if (parsed.a > parsed.b) w1 += 1;
        else w2 += 1;
        sets.push({ a: parsed.a, b: parsed.b });
    }

    if (trimmed.length === 3) {
        let w1First2 = 0;
        let w2First2 = 0;
        for (let i = 0; i < 2; i += 1) {
            if (sets[i].a > sets[i].b) w1First2 += 1;
            else w2First2 += 1;
        }
        if (!(w1First2 === 1 && w2First2 === 1)) {
            return { ok: false, message: 'El 3er set solo se carga si van 1-1 tras los dos primeros sets' };
        }
    }

    if (!((w1 === 2 && (w2 === 0 || w2 === 1)) || (w2 === 2 && (w1 === 0 || w1 === 1)))) {
        return { ok: false, message: 'Resultado inválido: pádel es al mejor de 3 sets (2-0 o 2-1)' };
    }

    if (trimmed.length === 2 && (w1 === 1 && w2 === 1)) {
        return { ok: false, message: 'Si van 1-1 en sets, debés cargar el 3er set' };
    }

    if (trimmed.length === 3 && (w1 !== 2 && w2 !== 2)) {
        return { ok: false, message: 'El partido debe terminar 2-1 en sets si se cargan 3 sets' };
    }

    return {
        ok: true,
        sets,
        score1: w1,
        score2: w2,
        setsJson: JSON.stringify(sets),
    };
}

async function listMatches(req, res, next) {
    try {
        const { Match, Tournament } = getModels();
        const sequelize = Match.sequelize;
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const where = {};
        const include = [];

        if (req.query.tournamentId) {
            where.tournamentId = req.query.tournamentId;

            // Filtro por categoría: si el torneo tiene múltiples categorías, es obligatorio.
            // Si el torneo tiene 1 categoría, se aplica por defecto (incluyendo legacy NULL).
            const tournament = await Tournament.findOne({
                where: isAdmin ? { id: where.tournamentId } : { id: where.tournamentId, organizationId: orgId },
            });
            if (!tournament) {
                return res.status(404).json({ message: 'Torneo no encontrado' });
            }

            const allowed = parseTournamentCategories(tournament?.category);
            const requestedCategory = req.query.category;

            if (allowed.length > 0) {
                const resolved = resolveTournamentCategory(tournament, requestedCategory);
                if (!resolved.ok) {
                    return res.status(400).json({ message: resolved.message });
                }

                const whereCategory = resolved.includeLegacyNull
                    ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
                    : { category: resolved.value };
                Object.assign(where, whereCategory);
            }

            if (!isAdmin) {
                include.push({ model: Tournament, where: { organizationId: orgId }, attributes: [] });
            }
        } else if (!isAdmin) {
            include.push({ model: Tournament, where: { organizationId: orgId }, attributes: [] });
        }

        const order = [
            // NOT NULL primero, luego por hora, luego por cancha
            [sequelize.literal('scheduled_at IS NULL'), 'ASC'],
            ['scheduledAt', 'ASC'],
            ['court', 'ASC'],
            ['id', 'ASC'],
        ];

        const matches = await Match.findAll({ where, include, order });
        return res.json(matches);
    } catch (err) {
        return next(err);
    }
}

async function getMatch(req, res, next) {
    try {
        const { Match, Tournament } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const include = isAdmin ? [] : [{ model: Tournament, where: { organizationId: orgId }, attributes: [] }];
        const match = await Match.findByPk(req.params.id, { include });
        if (!match) {
            return res.status(404).json({ message: 'Partido no encontrado' });
        }
        return res.json(match);
    } catch (err) {
        return next(err);
    }
}

async function createMatch(req, res, next) {
    try {
        const { tournamentId, round, team1Id, team2Id, score1, score2, scheduledAt, court } = req.body;

        if (!tournamentId || !round || !team1Id || !team2Id) {
            return res.status(400).json({ message: 'tournamentId, round, team1Id y team2Id son requeridos' });
        }

        let computedScore1 = score1 ?? null;
        let computedScore2 = score2 ?? null;
        let setsJson = null;

        if (Array.isArray(req.body?.sets)) {
            const parsed = parseAndValidateMatchSets(req.body);
            if (!parsed.ok) {
                return res.status(400).json({ message: parsed.message });
            }
            computedScore1 = parsed.score1;
            computedScore2 = parsed.score2;
            setsJson = parsed.setsJson;
        } else {
            const scoreValidation = validateBestOfThreeSets(computedScore1, computedScore2);
            if (!scoreValidation.ok) {
                return res.status(400).json({ message: scoreValidation.message });
            }
        }

        const winnerId = computeWinnerId(team1Id, team2Id, computedScore1, computedScore2);

        const { Match, Tournament, Team } = getModels();

        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;
        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        if (!isAdmin) {
            const tournament = await Tournament.findOne({ where: { id: tournamentId, organizationId: orgId } });
            if (!tournament) {
                return res.status(404).json({ message: 'Torneo no encontrado' });
            }

            const teamsCount = await Team.count({ where: { id: { [Op.in]: [team1Id, team2Id] }, organizationId: orgId } });
            if (teamsCount !== 2) {
                return res.status(400).json({ message: 'Los equipos no pertenecen a la organización' });
            }
        }

        const created = await Match.create({
            tournamentId,
            round,
            team1Id,
            team2Id,
            score1: computedScore1,
            score2: computedScore2,
            setsJson,
            winnerId,
            scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
            court: court ? String(court) : null,
        });

        return res.status(201).json(created);
    } catch (err) {
        return next(err);
    }
}

async function updateMatch(req, res, next) {
    try {
        const { Match, Tournament, Team } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const include = isAdmin ? [] : [{ model: Tournament, where: { organizationId: orgId }, attributes: [] }];
        const match = await Match.findByPk(req.params.id, { include });
        if (!match) {
            return res.status(404).json({ message: 'Partido no encontrado' });
        }

        const { round, score1, score2, scheduledAt, court } = req.body;

        const intendsToUpdateResult = Array.isArray(req.body?.sets) || score1 !== undefined || score2 !== undefined;
        if (intendsToUpdateResult && typeof match.round === 'string' && match.round.startsWith('ko:')) {
            const tournament = await Tournament.findByPk(match.tournamentId, { attributes: ['id', 'organizationId'] });
            const organizationId = tournament?.organizationId ?? null;

            const pending = await Team.findOne({
                where: {
                    player1Name: PENDING_TEAM_NAME,
                    player2Name: PENDING_TEAM_NAME,
                    organizationId,
                },
                attributes: ['id'],
            });

            if (pending && (match.team1Id === pending.id || match.team2Id === pending.id)) {
                return res.status(400).json({ message: 'No se puede cargar resultado hasta que estén definidos ambos equipos' });
            }
        }

        const isAdminOrOrganizer = role === 'admin' || role === 'organizer';

        let nextScore1 = score1 ?? match.score1;
        let nextScore2 = score2 ?? match.score2;
        let nextSetsJson = match.setsJson;

        if (Array.isArray(req.body?.sets)) {
            const parsed = parseAndValidateMatchSets(req.body);
            if (!parsed.ok) {
                return res.status(400).json({ message: parsed.message });
            }
            nextScore1 = parsed.score1;
            nextScore2 = parsed.score2;
            nextSetsJson = parsed.setsJson;
        } else {
            const scoreValidation = validateBestOfThreeSets(nextScore1 ?? null, nextScore2 ?? null);
            if (!scoreValidation.ok) {
                return res.status(400).json({ message: scoreValidation.message });
            }
        }

        const winnerId = computeWinnerId(match.team1Id, match.team2Id, nextScore1, nextScore2);

        const scheduledAtUpdate =
            scheduledAt === undefined
                ? match.scheduledAt
                : (scheduledAt ? new Date(scheduledAt) : null);

        const courtUpdate =
            court === undefined
                ? match.court
                : (court ? String(court) : null);

        await match.update({
            round: isAdminOrOrganizer ? (round ?? match.round) : match.round,
            score1: nextScore1,
            score2: nextScore2,
            setsJson: nextSetsJson,
            winnerId,
            scheduledAt: isAdminOrOrganizer ? scheduledAtUpdate : match.scheduledAt,
            court: isAdminOrOrganizer ? courtUpdate : match.court,
        });

        return res.json(match);
    } catch (err) {
        return next(err);
    }
}

async function deleteMatch(req, res, next) {
    try {
        const { Match, Tournament } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const include = isAdmin ? [] : [{ model: Tournament, where: { organizationId: orgId }, attributes: [] }];
        const match = await Match.findByPk(req.params.id, { include });
        if (!match) {
            return res.status(404).json({ message: 'Partido no encontrado' });
        }

        await match.destroy();
        return res.status(204).send();
    } catch (err) {
        return next(err);
    }
}

module.exports = { listMatches, getMatch, createMatch, updateMatch, deleteMatch };
