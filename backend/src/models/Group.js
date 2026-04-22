const { DataTypes } = require('sequelize');

function GroupModel(sequelize) {
    return sequelize.define(
        'Group',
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
            name: {
                type: DataTypes.STRING(50),
                allowNull: false,
            },
        },
        {
            tableName: 'groups',
            indexes: [
                { fields: ['tournament_id', 'category'] },
                { unique: true, fields: ['tournament_id', 'category', 'name'] },
            ],
        }
    );
}

module.exports = GroupModel;
