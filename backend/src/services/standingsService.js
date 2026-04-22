const { getModels } = require('../models');
const { calculateGroupStandings } = require('./tournamentLogic');
const { Op } = require('sequelize');

function groupRoundKey(groupName) {
    return `group:${groupName}`;
}

async function recalculateAndPersistTournamentStandings(
    tournamentId,
    { transaction, category, includeLegacyNull = false } = {}
) {
    const { Group, Match, Standing, Team } = getModels();

    const whereCategory = category
        ? (includeLegacyNull ? { [Op.or]: [{ category }, { category: null }] } : { category })
        : {};

    const groups = await Group.findAll({
        where: { tournamentId, ...whereCategory },
        include: [{ model: Team, as: 'teams', through: { attributes: [] } }],
        order: [['id', 'ASC']],
        transaction,
    });

    const roundsToFetch = groups.map((g) => groupRoundKey(g.name));

    const matches = await Match.findAll({
        where: {
            tournamentId,
            ...(roundsToFetch.length ? { round: roundsToFetch } : {}),
            ...whereCategory,
        },
        transaction,
    });

    const result = [];

    for (const group of groups) {
        const roundKey = groupRoundKey(group.name);
        const matchesForGroup = matches.filter((m) => m.round === roundKey);
        const standings = calculateGroupStandings(group.teams, matchesForGroup);

        for (const row of standings) {
            const [record, created] = await Standing.findOrCreate({
                where: { groupId: group.id, teamId: row.teamId },
                defaults: {
                    groupId: group.id,
                    teamId: row.teamId,
                    points: row.points,
                    gamesWon: row.gamesWon,
                    gamesLost: row.gamesLost,
                },
                transaction,
            });

            if (!created) {
                await record.update(
                    {
                        points: row.points,
                        gamesWon: row.gamesWon,
                        gamesLost: row.gamesLost,
                    },
                    { transaction }
                );
            }
        }

        result.push({
            id: group.id,
            tournamentId: group.tournamentId,
            category: group.category ?? category ?? null,
            name: group.name,
            teams: group.teams,
            standings,
        });
    }

    return result;
}

module.exports = {
    recalculateAndPersistTournamentStandings,
    groupRoundKey,
};
