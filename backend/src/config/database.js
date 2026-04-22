const { Sequelize } = require('sequelize');

require('dotenv').config();

function requiredEnv(key) {
    const value = process.env[key];
    if (value == null || value === '') {
        throw new Error(
            `Falta configurar ${key}. Creá backend/.env copiando backend/.env.example y completá los valores.`
        );
    }
    return value;
}

const sequelize = new Sequelize(
    requiredEnv('DB_NAME'),
    requiredEnv('DB_USER'),
    process.env.DB_PASSWORD ?? '',
    {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
        dialect: 'mysql',
        dialectModule: require('mysql2'),
        logging: process.env.DB_LOGGING === 'true' ? console.log : false,
        define: {
            underscored: true,
            timestamps: true,
        },
    }
);

module.exports = { sequelize };
