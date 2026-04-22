const { getModels } = require('../models');

function isSystemTeam(team) {
    const a = String(team?.player1Name || '').trim().toUpperCase();
    const b = String(team?.player2Name || '').trim().toUpperCase();
    if (!a || !b) return false;
    if (a !== b) return false;
    return a === 'BYE' || a === 'PENDIENTE';
}

async function listTeams(req, res, next) {
    try {
        const { Team } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const where = isAdmin ? {} : { organizationId: orgId };
        const teams = await Team.findAll({ where, order: [['id', 'DESC']] });
        return res.json((teams || []).filter((t) => !isSystemTeam(t)));
    } catch (err) {
        return next(err);
    }
}

async function getTeam(req, res, next) {
    try {
        const { Team } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const where = { id: req.params.id };
        if (!isAdmin) where.organizationId = orgId;

        const team = await Team.findOne({ where });
        if (!team) {
            return res.status(404).json({ message: 'Equipo no encontrado' });
        }
        return res.json(team);
    } catch (err) {
        return next(err);
    }
}

async function createTeam(req, res, next) {
    try {
        const { player1Name, player2Name } = req.body;
        if (!player1Name || !player2Name) {
            return res.status(400).json({ message: 'Nombre del jugador 1 y nombre del jugador 2 son requeridos' });
        }

        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;
        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const { Team } = getModels();
        const created = await Team.create({ player1Name, player2Name, organizationId: isAdmin ? (orgId ?? null) : orgId });
        return res.status(201).json(created);
    } catch (err) {
        return next(err);
    }
}

async function updateTeam(req, res, next) {
    try {
        const { Team } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const where = { id: req.params.id };
        if (!isAdmin) where.organizationId = orgId;

        const team = await Team.findOne({ where });
        if (!team) {
            return res.status(404).json({ message: 'Equipo no encontrado' });
        }

        const { player1Name, player2Name } = req.body;
        await team.update({
            player1Name: player1Name ?? team.player1Name,
            player2Name: player2Name ?? team.player2Name,
        });

        return res.json(team);
    } catch (err) {
        return next(err);
    }
}

async function deleteTeam(req, res, next) {
    try {
        const { Team } = getModels();
        const role = req.user?.role;
        const isAdmin = role === 'admin';
        const orgId = req.user?.organizationId;

        if (!isAdmin && !orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const where = { id: req.params.id };
        if (!isAdmin) where.organizationId = orgId;

        const team = await Team.findOne({ where });
        if (!team) {
            return res.status(404).json({ message: 'Equipo no encontrado' });
        }

        await team.destroy();
        return res.status(204).send();
    } catch (err) {
        return next(err);
    }
}

module.exports = { listTeams, getTeam, createTeam, updateTeam, deleteTeam };
