const { sequelize } = require('../config/database');
const { getModels } = require('../models');
const { Op } = require('sequelize');
const { resolveTournamentCategory } = require('../utils/tournamentCategory');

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

function toTournamentResponse(tInstance) {
    if (!tInstance) return null;
    const t = typeof tInstance.toJSON === 'function' ? tInstance.toJSON() : tInstance;

    // Sequelize agrega Organization según include
    const org = t.Organization || t.organization || null;
    delete t.Organization;

    return {
        ...t,
        organization: toPublicOrganization(org),
    };
}

function normalizeCategoryInput(category) {
    if (Array.isArray(category)) {
        const parts = category.map((v) => String(v).trim()).filter(Boolean);
        return parts.join(' - ');
    }
    if (typeof category === 'string') return category.trim();
    return '';
}

function validateCategory(categoryValue) {
    if (!categoryValue) return 'Nombre, fecha y categoría son requeridos';
    if (categoryValue.length > 50) return 'La categoría es demasiado larga';
    return null;
}

function normalizeCourtsCount(value) {
    if (value === undefined) return { provided: false };
    if (value === null || value === '') return { provided: true, courtsCount: null };
    const n = Number(value);
    if (!Number.isInteger(n)) return { error: 'Cantidad de canchas inválida' };
    if (n < 1) return { error: 'Cantidad de canchas debe ser al menos 1' };
    if (n > 50) return { error: 'Cantidad de canchas demasiado alta (máx 50)' };
    return { provided: true, courtsCount: n };
}

function normalizeSlotMinutes(value) {
    if (value === undefined) return { provided: false };
    if (value === null || value === '') return { provided: true, slotMinutes: null };
    const n = Number(value);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { error: 'Duración por partido inválida' };
    if (n < 1) return { error: 'Duración por partido debe ser al menos 1 minuto' };
    if (n > 24 * 60) return { error: 'Duración por partido demasiado alta' };
    return { provided: true, slotMinutes: n };
}

function normalizeStartTime(value) {
    if (value === undefined) return { provided: false };
    if (value === null || value === '') return { provided: true, startTime: null };
    const t = String(value).trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return { error: 'Hora de inicio inválida (formato HH:MM)' };
    return { provided: true, startTime: t };
}

async function listTournaments(req, res, next) {
    try {
        const { Tournament, Organization } = getModels();
        const role = req.user?.role;
        const orgId = req.user?.organizationId;

        const isPlayer = role === 'player';

        if (!isPlayer && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        // Marketplace: el jugador ve todos los torneos disponibles (abiertos)
        const where = isPlayer ? { status: 'open' } : { organizationId: orgId };
        const tournaments = await Tournament.findAll({
            where,
            include: [
                {
                    model: Organization,
                    attributes: ['id', 'name', 'description', 'address', 'phone', 'locationUrl', 'photosJson'],
                },
            ],
            order: [['date', 'DESC'], ['id', 'DESC']],
        });

        return res.json(tournaments.map(toTournamentResponse));
    } catch (err) {
        return next(err);
    }
}

async function getTournament(req, res, next) {
    try {
        const { Tournament, Organization } = getModels();
        const tournamentId = req.tournament?.id || req.params.id;

        const t = await Tournament.findByPk(tournamentId, {
            include: [
                {
                    model: Organization,
                    attributes: ['id', 'name', 'description', 'address', 'phone', 'locationUrl', 'photosJson'],
                },
            ],
        });

        return res.json(toTournamentResponse(t));
    } catch (err) {
        return next(err);
    }
}

async function createTournament(req, res, next) {
    try {
        const { name, date, category, format, status } = req.body;
        const normalizedCategory = normalizeCategoryInput(category);
        if (!name || !date || !normalizedCategory) {
            return res.status(400).json({ message: 'Nombre, fecha y categoría son requeridos' });
        }

        const categoryValidationMessage = validateCategory(normalizedCategory);
        if (categoryValidationMessage) {
            return res.status(400).json({ message: categoryValidationMessage });
        }

        const { Tournament } = getModels();

        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;
        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const courtsNorm = normalizeCourtsCount(req.body?.courtsCount);
        if (courtsNorm?.error) {
            return res.status(400).json({ message: courtsNorm.error });
        }
        const slotNorm = normalizeSlotMinutes(req.body?.slotMinutes);
        if (slotNorm?.error) {
            return res.status(400).json({ message: slotNorm.error });
        }
        const startNorm = normalizeStartTime(req.body?.startTime);
        if (startNorm?.error) {
            return res.status(400).json({ message: startNorm.error });
        }

        const created = await Tournament.create({
            name,
            date,
            category: normalizedCategory,
            organizationId: isAdmin ? (orgId ?? null) : orgId,
            format: format || null,
            status: status || 'draft',
            courtsCount: courtsNorm.provided ? courtsNorm.courtsCount : null,
            slotMinutes: slotNorm.provided ? slotNorm.slotMinutes : 80,
            startTime: startNorm.provided ? startNorm.startTime : '09:00',
        });
        return res.status(201).json(created);
    } catch (err) {
        return next(err);
    }
}

async function updateTournament(req, res, next) {
    try {
        const tournament = req.tournament;

        const { name, date, category, format, status } = req.body;
        const normalizedCategory = category === undefined || category === null ? undefined : normalizeCategoryInput(category);

        if (normalizedCategory !== undefined) {
            if (!normalizedCategory) {
                return res.status(400).json({ message: 'La categoría no puede estar vacía' });
            }
            const categoryValidationMessage = validateCategory(normalizedCategory);
            if (categoryValidationMessage) {
                return res.status(400).json({ message: categoryValidationMessage });
            }
        }

        const courtsNorm = normalizeCourtsCount(req.body?.courtsCount);
        if (courtsNorm?.error) {
            return res.status(400).json({ message: courtsNorm.error });
        }
        const slotNorm = normalizeSlotMinutes(req.body?.slotMinutes);
        if (slotNorm?.error) {
            return res.status(400).json({ message: slotNorm.error });
        }
        const startNorm = normalizeStartTime(req.body?.startTime);
        if (startNorm?.error) {
            return res.status(400).json({ message: startNorm.error });
        }

        await tournament.update({
            name: name ?? tournament.name,
            date: date ?? tournament.date,
            category: normalizedCategory ?? tournament.category,
            format: format ?? tournament.format,
            status: status ?? tournament.status,
            courtsCount: courtsNorm.provided ? courtsNorm.courtsCount : tournament.courtsCount,
            slotMinutes: slotNorm.provided ? slotNorm.slotMinutes : tournament.slotMinutes,
            startTime: startNorm.provided ? startNorm.startTime : tournament.startTime,
        });

        return res.json(tournament);
    } catch (err) {
        return next(err);
    }
}

async function deleteTournament(req, res, next) {
    try {
        const tournament = req.tournament;

        await tournament.destroy();
        return res.status(204).send();
    } catch (err) {
        return next(err);
    }
}

async function resetTournamentCategoryData(req, res, next) {
    try {
        const tournamentId = req.tournament?.id || req.params.id;

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category ?? req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const { Group, GroupTeam, Standing, Match } = getModels();

        const whereCategory = resolved.includeLegacyNull
            ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
            : { category: resolved.value };

        const result = await sequelize.transaction(async (transaction) => {
            const groups = await Group.findAll({
                where: { tournamentId, ...whereCategory },
                attributes: ['id'],
                transaction,
            });
            const groupIds = (groups || []).map((g) => g.id).filter(Boolean);

            let deletedGroupTeams = 0;
            let deletedStandings = 0;
            let deletedGroups = 0;

            if (groupIds.length) {
                deletedGroupTeams = await GroupTeam.destroy({ where: { groupId: groupIds }, transaction });
                deletedStandings = await Standing.destroy({ where: { groupId: groupIds }, transaction });
                deletedGroups = await Group.destroy({ where: { id: groupIds }, transaction });
            }

            const deletedMatches = await Match.destroy({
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

            return {
                category: resolved.value,
                includeLegacyNull: resolved.includeLegacyNull,
                deleted: {
                    matches: deletedMatches,
                    groupTeams: deletedGroupTeams,
                    standings: deletedStandings,
                    groups: deletedGroups,
                },
            };
        });

        return res.json(result);
    } catch (err) {
        return next(err);
    }
}

module.exports = {
    listTournaments,
    getTournament,
    createTournament,
    updateTournament,
    deleteTournament,
    resetTournamentCategoryData,
};
