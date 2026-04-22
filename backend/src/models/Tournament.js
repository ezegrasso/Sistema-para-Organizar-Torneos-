const { DataTypes } = require('sequelize');

function TournamentModel(sequelize) {
    return sequelize.define(
        'Tournament',
        {
            id: {
                type: DataTypes.BIGINT.UNSIGNED,
                autoIncrement: true,
                primaryKey: true,
            },
            name: {
                type: DataTypes.STRING(150),
                allowNull: false,
            },
            date: {
                type: DataTypes.DATEONLY,
                allowNull: false,
            },
            category: {
                type: DataTypes.STRING(50),
                allowNull: false,
            },
            organizationId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: true,
                field: 'organization_id',
            },
            format: {
                type: DataTypes.STRING(50),
                allowNull: true,
            },
            status: {
                type: DataTypes.ENUM('draft', 'open', 'in_progress', 'completed', 'cancelled'),
                allowNull: false,
                defaultValue: 'draft',
            },
            courtsCount: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true,
                field: 'courts_count',
            },
            startTime: {
                type: DataTypes.STRING(5),
                allowNull: true,
                field: 'start_time',
            },
            slotMinutes: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true,
                field: 'slot_minutes',
            },
        },
        {
            tableName: 'tournaments',
            indexes: [{ fields: ['date'] }],
        }
    );
}

module.exports = TournamentModel;
