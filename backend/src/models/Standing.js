const { DataTypes } = require('sequelize');

function StandingModel(sequelize) {
    return sequelize.define(
        'Standing',
        {
            id: {
                type: DataTypes.BIGINT.UNSIGNED,
                autoIncrement: true,
                primaryKey: true,
            },
            groupId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                field: 'group_id',
            },
            teamId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                field: 'team_id',
            },
            points: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 0,
            },
            gamesWon: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 0,
                field: 'games_won',
            },
            gamesLost: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 0,
                field: 'games_lost',
            },
        },
        {
            tableName: 'standings',
            indexes: [{ unique: true, fields: ['group_id', 'team_id'] }],
        }
    );
}

module.exports = StandingModel;
