const { DataTypes } = require('sequelize');

function TeamModel(sequelize) {
    return sequelize.define(
        'Team',
        {
            id: {
                type: DataTypes.BIGINT.UNSIGNED,
                autoIncrement: true,
                primaryKey: true,
            },
            player1Name: {
                type: DataTypes.STRING(120),
                allowNull: false,
                field: 'player1_name',
            },
            player1Phone: {
                type: DataTypes.STRING(40),
                allowNull: true,
                field: 'player1_phone',
            },
            player2Name: {
                type: DataTypes.STRING(120),
                allowNull: false,
                field: 'player2_name',
            },
            player2Phone: {
                type: DataTypes.STRING(40),
                allowNull: true,
                field: 'player2_phone',
            },
            organizationId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: true,
                field: 'organization_id',
            },
        },
        {
            tableName: 'teams',
        }
    );
}

module.exports = TeamModel;
