const { DataTypes } = require('sequelize');

function GroupTeamModel(sequelize) {
    return sequelize.define(
        'GroupTeam',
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
        },
        {
            tableName: 'group_teams',
            indexes: [{ unique: true, fields: ['group_id', 'team_id'] }],
        }
    );
}

module.exports = GroupTeamModel;
