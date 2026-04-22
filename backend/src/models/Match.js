const { DataTypes } = require('sequelize');

function MatchModel(sequelize) {
    return sequelize.define(
        'Match',
        {
            id: {
                type: DataTypes.BIGINT.UNSIGNED,
                autoIncrement: true,
                primaryKey: true,
            },
            tournamentId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                field: 'tournament_id',
            },
            category: {
                type: DataTypes.STRING(50),
                allowNull: true,
            },
            round: {
                type: DataTypes.STRING(50),
                allowNull: false,
            },
            team1Id: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                field: 'team1_id',
            },
            team2Id: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                field: 'team2_id',
            },
            score1: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            score2: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            setsJson: {
                // JSON serializado con sets, ej: [{ a: 6, b: 1 }, { a: 1, b: 6 }, { a: 6, b: 4 }]
                type: DataTypes.TEXT,
                allowNull: true,
                field: 'sets_json',
            },
            winnerId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: true,
                field: 'winner_id',
            },
            scheduledAt: {
                type: DataTypes.DATE,
                allowNull: true,
                field: 'scheduled_at',
            },
            court: {
                type: DataTypes.STRING(50),
                allowNull: true,
            },
        },
        {
            tableName: 'matches',
            indexes: [
                { fields: ['tournament_id'] },
                { fields: ['tournament_id', 'category'] },
                { fields: ['round'] },
                { fields: ['tournament_id', 'category', 'round'] },
                { fields: ['team1_id'] },
                { fields: ['team2_id'] },
                { fields: ['winner_id'] },
            ],
        }
    );
}

module.exports = MatchModel;
