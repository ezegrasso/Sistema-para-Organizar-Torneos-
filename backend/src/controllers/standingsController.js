const { sequelize } = require('../config/database');
const { recalculateAndPersistTournamentStandings } = require('../services/standingsService');
const { resolveTournamentCategory } = require('../utils/tournamentCategory');

async function recalculateTournamentStandings(req, res, next) {
    try {
        const tournamentId = req.params.id;

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category ?? req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const groups = await sequelize.transaction(async (transaction) => {
            return recalculateAndPersistTournamentStandings(tournamentId, {
                transaction,
                category: resolved.value,
                includeLegacyNull: resolved.includeLegacyNull,
            });
        });

        return res.json(groups);
    } catch (err) {
        return next(err);
    }
}

module.exports = { recalculateTournamentStandings };
