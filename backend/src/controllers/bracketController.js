const {
    generateAndPersistKnockoutFirstRound,
    listKnockoutMatches,
    advanceKnockoutBracket,
} = require('../services/bracketService');
const { resolveTournamentCategory } = require('../utils/tournamentCategory');
const { getModels } = require('../models');
const { Op } = require('sequelize');

async function getBracket(req, res, next) {
    try {
        const tournamentId = req.params.id;

        const { Registration } = getModels();

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const whereCategory = resolved.value
            ? (resolved.includeLegacyNull ? { [Op.or]: [{ category: resolved.value }, { category: null }] } : { category: resolved.value })
            : {};

        const regsCount = await Registration.count({ where: { tournamentId, ...whereCategory } });
        if (regsCount === 0) {
            return res.json({ matches: [] });
        }

        const matches = await listKnockoutMatches(tournamentId, {
            category: resolved.value,
            includeLegacyNull: resolved.includeLegacyNull,
        });
        return res.json({ matches });
    } catch (err) {
        return next(err);
    }
}

async function generateBracket(req, res, next) {
    try {
        const tournamentId = req.params.id;
        const source = req.body?.source;
        const replaceExisting = req.body?.replaceExisting !== false;

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category ?? req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const result = await generateAndPersistKnockoutFirstRound(tournamentId, {
            source,
            replaceExisting,
            category: resolved.value,
            includeLegacyNull: resolved.includeLegacyNull,
        });
        return res.status(201).json(result);
    } catch (err) {
        if (err && err.status) {
            return res.status(err.status).json({ message: err.message });
        }
        return next(err);
    }
}

async function advanceBracket(req, res, next) {
    try {
        const tournamentId = req.params.id;
        const replaceExisting = req.body?.replaceExisting === true;

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category ?? req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const result = await advanceKnockoutBracket(tournamentId, {
            replaceExisting,
            category: resolved.value,
            includeLegacyNull: resolved.includeLegacyNull,
        });
        return res.json(result);
    } catch (err) {
        if (err && err.status) {
            return res.status(err.status).json({ message: err.message });
        }
        return next(err);
    }
}

module.exports = { getBracket, generateBracket, advanceBracket };
