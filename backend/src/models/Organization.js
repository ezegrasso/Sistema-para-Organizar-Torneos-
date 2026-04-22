const { DataTypes } = require('sequelize');

function OrganizationModel(sequelize) {
    return sequelize.define(
        'Organization',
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
            description: {
                type: DataTypes.TEXT,
                allowNull: true,
            },
            address: {
                type: DataTypes.STRING(250),
                allowNull: true,
            },
            phone: {
                type: DataTypes.STRING(40),
                allowNull: true,
            },
            locationUrl: {
                type: DataTypes.STRING(600),
                allowNull: true,
                field: 'location_url',
            },
            photosJson: {
                type: DataTypes.TEXT,
                allowNull: true,
                field: 'photos_json',
            },
            joinCode: {
                type: DataTypes.STRING(32),
                allowNull: true,
                field: 'join_code',
            },
            courtsCount: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true,
                field: 'courts_count',
            },
        },
        {
            tableName: 'organizations',
            indexes: [{ fields: ['name'] }, { unique: true, name: 'join_code', fields: ['join_code'] }],
        }
    );
}

module.exports = OrganizationModel;
