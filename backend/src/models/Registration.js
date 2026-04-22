const { DataTypes } = require('sequelize');

function RegistrationModel(sequelize) {
    return sequelize.define(
        'Registration',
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
            teamId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                field: 'team_id',
            },
            createdByUserId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: true,
                field: 'created_by_user_id',
            },
            category: {
                type: DataTypes.STRING(50),
                allowNull: true,
            },
            availabilityJson: {
                // JSON serializado con bloques [{ day, start, end }]
                type: DataTypes.TEXT,
                allowNull: true,
                field: 'availability_json',
            },
            paidPlayer1: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
                field: 'paid_player1',
            },
            paidPlayer2: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
                field: 'paid_player2',
            },
        },
        {
            tableName: 'registrations',
            indexes: [
                { fields: ['tournament_id', 'category'] },
                { unique: true, fields: ['tournament_id', 'team_id'] },
                // MySQL permite múltiples NULL en índices únicos, así que no rompe inscripciones creadas por admin
                { unique: true, fields: ['tournament_id', 'created_by_user_id'] },
            ],
        }
    );
}

module.exports = RegistrationModel;
