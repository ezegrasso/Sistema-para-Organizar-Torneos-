const { DataTypes } = require('sequelize');

function UserModel(sequelize) {
    return sequelize.define(
        'User',
        {
            id: {
                type: DataTypes.BIGINT.UNSIGNED,
                autoIncrement: true,
                primaryKey: true,
            },
            name: {
                type: DataTypes.STRING(120),
                allowNull: false,
            },
            email: {
                type: DataTypes.STRING(191),
                allowNull: false,
                validate: {
                    isEmail: true,
                },
            },
            password: {
                type: DataTypes.STRING(255),
                allowNull: false,
            },
            role: {
                type: DataTypes.ENUM('admin', 'organizer', 'player'),
                allowNull: false,
                defaultValue: 'player',
            },
            organizationId: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: true,
                field: 'organization_id',
            },
        },
        {
            tableName: 'users',
            indexes: [{ unique: true, name: 'email', fields: ['email'] }],
        }
    );
}

module.exports = UserModel;
