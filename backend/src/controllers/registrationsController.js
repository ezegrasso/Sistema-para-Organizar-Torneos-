const { sequelize } = require('../config/database');
const { getModels } = require('../models');
const { Op } = require('sequelize');
const { resolveTournamentCategory } = require('../utils/tournamentCategory');

const ALLOWED_DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

function isValidTimeString(value) {
    // HH:mm
    if (typeof value !== 'string') return false;
    if (!/^\d{2}:\d{2}$/.test(value)) return false;
    const [h, m] = value.split(':').map((x) => Number.parseInt(x, 10));
    if (!Number.isInteger(h) || !Number.isInteger(m)) return false;
    if (h < 0 || h > 23) return false;
    if (m < 0 || m > 59) return false;
    return true;
}

function timeToMinutes(value) {
    const [h, m] = value.split(':').map((x) => Number.parseInt(x, 10));
    return h * 60 + m;
}

function normalizeAvailabilityBlocks(value) {
    if (!Array.isArray(value)) return { ok: false, message: 'availability debe ser un array' };
    if (value.length === 0) return { ok: false, message: 'Debés cargar al menos una disponibilidad horaria' };

    const blocks = [];
    for (const raw of value) {
        const day = raw?.day;
        const start = raw?.start;
        const end = raw?.end;

        if (!ALLOWED_DAYS.has(day)) {
            return { ok: false, message: 'Día inválido en disponibilidad' };
        }
        if (!isValidTimeString(start) || !isValidTimeString(end)) {
            return { ok: false, message: 'Hora inválida en disponibilidad' };
        }

        const startMin = timeToMinutes(start);
        const endMin = timeToMinutes(end);
        if (endMin <= startMin) {
            return { ok: false, message: 'La hora "hasta" debe ser mayor que la hora "desde"' };
        }

        blocks.push({ day, start, end });
    }

    return { ok: true, blocks };
}

function parsePhotosJson(value) {
    if (!value) return [];
    try {
        const parsed = JSON.parse(value);
        if (!Array.isArray(parsed)) return [];
        return parsed.map((x) => String(x || '').trim()).filter(Boolean);
    } catch {
        return [];
    }
}

function toPublicOrganization(orgInstance) {
    if (!orgInstance) return null;
    const org = typeof orgInstance.toJSON === 'function' ? orgInstance.toJSON() : orgInstance;
    return {
        id: org.id,
        name: org.name,
        description: org.description || null,
        address: org.address || null,
        phone: org.phone || null,
        locationUrl: org.locationUrl || null,
        photos: parsePhotosJson(org.photosJson),
    };
}

async function listMyRegistrations(req, res, next) {
    try {
        const role = req.user?.role;
        if (role !== 'player') {
            return res.status(403).json({ message: 'Solo jugadores' });
        }

        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ message: 'Usuario no autenticado' });
        }

        const { Registration, Tournament, Organization } = getModels();

        const regs = await Registration.findAll({
            where: { createdByUserId: userId },
            include: [
                {
                    model: Tournament,
                    attributes: ['id', 'name', 'date', 'category', 'status', 'organizationId'],
                    include: [
                        {
                            model: Organization,
                            attributes: ['id', 'name', 'description', 'address', 'phone', 'locationUrl', 'photosJson'],
                        },
                    ],
                },
            ],
            order: [[{ model: Tournament }, 'date', 'DESC'], ['id', 'DESC']],
        });

        // 1 por torneo (por si hubiera duplicados históricos)
        const byTournament = new Map();
        for (const r of regs) {
            const json = typeof r.toJSON === 'function' ? r.toJSON() : r;
            const t = json.Tournament || null;
            const org = t?.Organization || null;
            if (t) delete t.Organization;

            const tid = json.tournamentId;
            if (byTournament.has(tid)) continue;

            byTournament.set(tid, {
                id: json.id,
                tournamentId: json.tournamentId,
                tournament: t
                    ? {
                        ...t,
                        organization: toPublicOrganization(org),
                    }
                    : null,
            });
        }

        return res.json(Array.from(byTournament.values()));
    } catch (err) {
        return next(err);
    }
}

async function listRegistrations(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;
        const { Registration, Team } = getModels();

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const whereCategory = resolved.includeLegacyNull
            ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
            : { category: resolved.value };

        const regs = await Registration.findAll({
            where: { tournamentId, ...whereCategory },
            include: [{ model: Team }],
            order: [['id', 'DESC']],
        });

        return res.json(regs);
    } catch (err) {
        return next(err);
    }
}

async function createRegistration(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;
        const { teamId } = req.body;

        if (!teamId) {
            return res.status(400).json({ message: 'teamId es requerido' });
        }

        const resolved = resolveTournamentCategory(req.tournament, req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const { Registration, Team } = getModels();

        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;
        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        if (!isAdmin) {
            const team = await Team.findOne({ where: { id: teamId, organizationId: orgId } });
            if (!team) {
                return res.status(400).json({ message: 'El equipo no pertenece a la organización' });
            }
        }

        try {
            const created = await Registration.create({ tournamentId, teamId, category: resolved.value });
            return res.status(201).json(created);
        } catch (err) {
            if (err && err.name === 'SequelizeUniqueConstraintError') {
                return res.status(409).json({ message: 'El equipo ya está inscripto en este torneo' });
            }
            throw err;
        }
    } catch (err) {
        return next(err);
    }
}

async function deleteRegistration(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;
        const registrationId = req.params.registrationId;

        const { Registration, Group, GroupTeam, Standing, Match } = getModels();

        const reg = await Registration.findOne({ where: { id: registrationId, tournamentId } });
        if (!reg) {
            return res.status(404).json({ message: 'Inscripción no encontrada' });
        }

        const resolved = resolveTournamentCategory(req.tournament, reg.category ?? req.query?.category);
        if (!resolved.ok) {
            // Si no podemos resolver categoría (caso raro), al menos borramos la inscripción.
            await reg.destroy();
            return res.status(204).send();
        }

        const whereCategory = resolved.includeLegacyNull
            ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
            : { category: resolved.value };

        await sequelize.transaction(async (transaction) => {
            await reg.destroy({ transaction });

            const remaining = await Registration.count({ where: { tournamentId, ...whereCategory }, transaction });
            if (remaining > 0) return;

            // Si ya no queda nadie inscripto en esta categoría, limpiamos data vieja:
            // zonas, standings y partidos (grupos + KO).
            const groups = await Group.findAll({
                where: { tournamentId, ...whereCategory },
                attributes: ['id'],
                transaction,
            });
            const groupIds = (groups || []).map((g) => g.id).filter(Boolean);

            if (groupIds.length) {
                await GroupTeam.destroy({ where: { groupId: groupIds }, transaction });
                await Standing.destroy({ where: { groupId: groupIds }, transaction });
                await Group.destroy({ where: { id: groupIds }, transaction });
            }

            await Match.destroy({
                where: {
                    tournamentId,
                    ...whereCategory,
                    [Op.or]: [
                        { round: { [Op.like]: 'group:%' } },
                        { round: { [Op.like]: 'ko:%' } },
                    ],
                },
                transaction,
            });
        });

        return res.status(204).send();
    } catch (err) {
        return next(err);
    }
}

async function createSelfRegistration(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;

        const role = req.user?.role;
        if (role !== 'player') {
            return res.status(403).json({ message: 'Solo un jugador puede usar esta inscripción' });
        }

        if (req.tournament?.status && req.tournament.status !== 'open') {
            return res.status(409).json({ message: 'La inscripción a este torneo está cerrada' });
        }

        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ message: 'Usuario no autenticado' });
        }

        const tournamentOrgId = req.tournament?.organizationId ?? null;
        if (!tournamentOrgId) {
            return res.status(400).json({ message: 'Este torneo no tiene club asignado' });
        }

        const { player1Name, player2Name, player1Phone, player2Phone, availability, category } = req.body || {};

        const resolved = resolveTournamentCategory(req.tournament, category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        if (!player1Name || !player2Name) {
            return res.status(400).json({ message: 'Tu nombre y el de tu pareja son requeridos' });
        }
        if (!player1Phone || !player2Phone) {
            return res.status(400).json({ message: 'Los teléfonos de ambos jugadores son requeridos' });
        }

        const normalized = normalizeAvailabilityBlocks(availability);
        if (!normalized.ok) {
            return res.status(400).json({ message: normalized.message });
        }

        const { Registration, Team } = getModels();

        // Refuerzo: evita crear equipos al pedo si ya está inscripto.
        const existing = await Registration.findOne({ where: { tournamentId, createdByUserId: userId } });
        if (existing) {
            return res.status(409).json({ message: 'Ya estás inscripto en este torneo' });
        }

        const created = await sequelize.transaction(async (transaction) => {
            const team = await Team.create(
                {
                    player1Name,
                    player2Name,
                    player1Phone,
                    player2Phone,
                    organizationId: tournamentOrgId,
                },
                { transaction }
            );

            try {
                const reg = await Registration.create(
                    {
                        tournamentId,
                        teamId: team.id,
                        createdByUserId: userId,
                        category: resolved.value,
                        availabilityJson: JSON.stringify(normalized.blocks),
                    },
                    { transaction }
                );
                return { reg, team };
            } catch (err) {
                if (err && err.name === 'SequelizeUniqueConstraintError') {
                    const msg = 'Ya estás inscripto en este torneo';
                    const e = new Error(msg);
                    e.status = 409;
                    throw e;
                }
                throw err;
            }
        });

        return res.status(201).json({
            id: created.reg.id,
            tournamentId: created.reg.tournamentId,
            teamId: created.reg.teamId,
            createdByUserId: created.reg.createdByUserId,
            category: created.reg.category,
            availabilityJson: created.reg.availabilityJson,
            Team: created.team,
        });
    } catch (err) {
        if (err && err.status) {
            return res.status(err.status).json({ message: err.message });
        }
        return next(err);
    }
}

async function createRegistrationWithTeam(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;

        const role = req.user?.role;
        const isAdmin = role === 'admin' || role === 'organizer';
        if (!isAdmin) {
            return res.status(403).json({ message: 'No autorizado' });
        }

        const orgId = req.user?.organizationId;
        if (role !== 'admin' && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const tournamentOrgId = req.tournament?.organizationId ?? null;
        const teamOrgId = role === 'admin' ? tournamentOrgId : orgId;

        const { player1Name, player2Name, player1Phone, player2Phone, availability, category } = req.body || {};

        const resolved = resolveTournamentCategory(req.tournament, category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        if (!player1Name || !player2Name) {
            return res.status(400).json({ message: 'Nombre del jugador 1 y del jugador 2 son requeridos' });
        }

        let availabilityJson = null;
        if (availability !== undefined && availability !== null) {
            const normalized = normalizeAvailabilityBlocks(availability);
            if (!normalized.ok) {
                return res.status(400).json({ message: normalized.message });
            }
            availabilityJson = JSON.stringify(normalized.blocks);
        }

        const { Registration, Team } = getModels();

        const created = await sequelize.transaction(async (transaction) => {
            const team = await Team.create(
                {
                    player1Name,
                    player2Name,
                    player1Phone: player1Phone || null,
                    player2Phone: player2Phone || null,
                    organizationId: teamOrgId,
                },
                { transaction }
            );

            try {
                const reg = await Registration.create(
                    {
                        tournamentId,
                        teamId: team.id,
                        createdByUserId: null,
                        category: resolved.value,
                        availabilityJson,
                        paidPlayer1: false,
                        paidPlayer2: false,
                    },
                    { transaction }
                );
                return { reg, team };
            } catch (err) {
                if (err && err.name === 'SequelizeUniqueConstraintError') {
                    const msg = 'El equipo ya está inscripto en este torneo';
                    const e = new Error(msg);
                    e.status = 409;
                    throw e;
                }
                throw err;
            }
        });

        return res.status(201).json({
            id: created.reg.id,
            tournamentId: created.reg.tournamentId,
            teamId: created.reg.teamId,
            createdByUserId: created.reg.createdByUserId,
            category: created.reg.category,
            availabilityJson: created.reg.availabilityJson,
            paidPlayer1: created.reg.paidPlayer1,
            paidPlayer2: created.reg.paidPlayer2,
            Team: created.team,
        });
    } catch (err) {
        if (err && err.status) {
            return res.status(err.status).json({ message: err.message });
        }
        return next(err);
    }
}

async function updateRegistration(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;
        const registrationId = req.params.registrationId;

        const { Registration } = getModels();

        const reg = await Registration.findOne({ where: { id: registrationId, tournamentId } });
        if (!reg) {
            return res.status(404).json({ message: 'Inscripción no encontrada' });
        }

        const { paidPlayer1, paidPlayer2 } = req.body || {};

        const patch = {};
        if (paidPlayer1 !== undefined) patch.paidPlayer1 = Boolean(paidPlayer1);
        if (paidPlayer2 !== undefined) patch.paidPlayer2 = Boolean(paidPlayer2);

        if (Object.keys(patch).length === 0) {
            return res.status(400).json({ message: 'No hay cambios para actualizar' });
        }

        await reg.update(patch);
        return res.json(reg);
    } catch (err) {
        return next(err);
    }
}

async function updateRegistrationDetails(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;
        const registrationId = req.params.registrationId;

        const { Registration, Team } = getModels();

        const reg = await Registration.findOne({
            where: { id: registrationId, tournamentId },
            include: [{ model: Team }],
        });

        if (!reg) {
            return res.status(404).json({ message: 'Inscripción no encontrada' });
        }

        const body = req.body || {};
        const teamPatch = {};

        if (body.player1Name !== undefined) teamPatch.player1Name = String(body.player1Name || '').trim();
        if (body.player2Name !== undefined) teamPatch.player2Name = String(body.player2Name || '').trim();

        if (body.player1Phone !== undefined) {
            const value = String(body.player1Phone || '').trim();
            teamPatch.player1Phone = value ? value : null;
        }
        if (body.player2Phone !== undefined) {
            const value = String(body.player2Phone || '').trim();
            teamPatch.player2Phone = value ? value : null;
        }

        if (teamPatch.player1Name !== undefined && !teamPatch.player1Name) {
            return res.status(400).json({ message: 'Nombre del jugador 1 es requerido' });
        }
        if (teamPatch.player2Name !== undefined && !teamPatch.player2Name) {
            return res.status(400).json({ message: 'Nombre del jugador 2 es requerido' });
        }

        const regPatch = {};

        if (body.category !== undefined) {
            const resolved = resolveTournamentCategory(req.tournament, body.category);
            if (!resolved.ok) {
                return res.status(400).json({ message: resolved.message });
            }
            regPatch.category = resolved.value;
        }

        if (body.availability !== undefined) {
            if (body.availability === null) {
                regPatch.availabilityJson = null;
            } else if (Array.isArray(body.availability) && body.availability.length === 0) {
                regPatch.availabilityJson = null;
            } else {
                const normalized = normalizeAvailabilityBlocks(body.availability);
                if (!normalized.ok) {
                    return res.status(400).json({ message: normalized.message });
                }
                regPatch.availabilityJson = JSON.stringify(normalized.blocks);
            }
        }

        const updated = await sequelize.transaction(async (transaction) => {
            if (Object.keys(teamPatch).length > 0) {
                if (!reg.Team) {
                    const msg = 'Equipo no encontrado para la inscripción';
                    const e = new Error(msg);
                    e.status = 500;
                    throw e;
                }
                await reg.Team.update(teamPatch, { transaction });
            }

            if (Object.keys(regPatch).length > 0) {
                await reg.update(regPatch, { transaction });
            }

            const refreshed = await Registration.findOne({
                where: { id: reg.id },
                include: [{ model: Team }],
                transaction,
            });
            return refreshed;
        });

        return res.json(updated);
    } catch (err) {
        if (err && err.status) {
            return res.status(err.status).json({ message: err.message });
        }
        return next(err);
    }
}

module.exports = {
    listRegistrations,
    listMyRegistrations,
    createRegistration,
    deleteRegistration,
    createSelfRegistration,
    createRegistrationWithTeam,
    updateRegistration,
    updateRegistrationDetails,
};
