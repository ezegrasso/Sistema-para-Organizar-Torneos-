require('dotenv').config();

const { DataTypes } = require('sequelize');

const app = require('./app');
const { sequelize } = require('./config/database');
const { initModels } = require('./models');
const { bootstrapTenancy } = require('./services/tenantBootstrap');

const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

async function ensureCategoryColumns() {
    const qi = sequelize.getQueryInterface();
    const tables = ['matches', 'registrations', 'groups'];

    for (const tableName of tables) {
        try {
            const desc = await qi.describeTable(tableName);
            if (!desc || desc.category) continue;

            await qi.addColumn(tableName, 'category', {
                type: DataTypes.STRING(50),
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log(`DB: agregada columna ${tableName}.category`);
        } catch (err) {
            // Si la tabla no existe todavía, sync() la creará con la columna incluida.
            // eslint-disable-next-line no-console
            const code = err?.original?.code;
            if (code === 'ER_NO_SUCH_TABLE') continue;
            // eslint-disable-next-line no-console
            console.warn(`DB: no se pudo verificar/agregar ${tableName}.category:`, err?.original?.sqlMessage || err?.message);
        }
    }
}

async function ensureMatchScheduleColumns() {
    const qi = sequelize.getQueryInterface();
    const tableName = 'matches';

    try {
        const desc = await qi.describeTable(tableName);
        if (!desc) return;

        if (!desc.scheduled_at) {
            await qi.addColumn(tableName, 'scheduled_at', {
                type: DataTypes.DATE,
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna matches.scheduled_at');
        }

        if (!desc.court) {
            await qi.addColumn(tableName, 'court', {
                type: DataTypes.STRING(50),
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna matches.court');
        }

        if (!desc.sets_json) {
            await qi.addColumn(tableName, 'sets_json', {
                type: DataTypes.TEXT,
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna matches.sets_json');
        }
    } catch (err) {
        // Si la tabla no existe todavía, sync() la creará con las columnas incluidas.
        const code = err?.original?.code;
        if (code === 'ER_NO_SUCH_TABLE') return;
        // eslint-disable-next-line no-console
        console.warn('DB: no se pudo verificar/agregar matches.scheduled_at/court/sets_json:', err?.original?.sqlMessage || err?.message);
    }
}

async function ensureOrganizationCourtsColumn() {
    const qi = sequelize.getQueryInterface();
    const tableName = 'organizations';

    try {
        const desc = await qi.describeTable(tableName);
        if (!desc) return;

        if (!desc.courts_count) {
            await qi.addColumn(tableName, 'courts_count', {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna organizations.courts_count');
        }
    } catch (err) {
        const code = err?.original?.code;
        if (code === 'ER_NO_SUCH_TABLE') return;
        // eslint-disable-next-line no-console
        console.warn('DB: no se pudo verificar/agregar organizations.courts_count:', err?.original?.sqlMessage || err?.message);
    }
}

async function ensureTournamentScheduleColumns() {
    const qi = sequelize.getQueryInterface();
    const tableName = 'tournaments';

    try {
        const desc = await qi.describeTable(tableName);
        if (!desc) return;

        if (!desc.courts_count) {
            await qi.addColumn(tableName, 'courts_count', {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna tournaments.courts_count');
        }

        if (!desc.start_time) {
            await qi.addColumn(tableName, 'start_time', {
                type: DataTypes.STRING(5),
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna tournaments.start_time');
        }

        if (!desc.slot_minutes) {
            await qi.addColumn(tableName, 'slot_minutes', {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true,
            });
            // eslint-disable-next-line no-console
            console.log('DB: agregada columna tournaments.slot_minutes');
        }
    } catch (err) {
        const code = err?.original?.code;
        if (code === 'ER_NO_SUCH_TABLE') return;
        // eslint-disable-next-line no-console
        console.warn('DB: no se pudo verificar/agregar tournaments scheduling columns:', err?.original?.sqlMessage || err?.message);
    }
}

async function start() {
    initModels(sequelize);

    await sequelize.authenticate();

    // Migración mínima para bases existentes (previo a la feature por categoría).
    await ensureCategoryColumns();
    await ensureMatchScheduleColumns();
    await ensureOrganizationCourtsColumn();
    await ensureTournamentScheduleColumns();
    // Crea tablas si no existen. Para prod, usá migraciones.
    // IMPORTANTE: `alter: true` puede acumular índices en MySQL en algunos escenarios.
    // Por seguridad, solo se habilita si se pide explícitamente.
    const shouldAlter = process.env.DB_SYNC_ALTER === 'true';
    if (shouldAlter) {
        try {
            await sequelize.sync({ alter: true });
        } catch (err) {
            const msg = err?.original?.sqlMessage || err?.message || '';
            const code = err?.original?.code;
            if (code === 'ER_TOO_MANY_KEYS' || String(msg).includes('Too many keys specified')) {
                // eslint-disable-next-line no-console
                console.warn(
                    'Sync con alter falló por exceso de índices (MySQL max 64 keys). Continuando sin alter. ' +
                    'Recomendación: recrear la DB o borrar índices duplicados, o deshabilitar DB_SYNC_ALTER.'
                );
                await sequelize.sync();
            } else {
                throw err;
            }
        }
    } else {
        await sequelize.sync();
    }

    await bootstrapTenancy();

    app.listen(PORT, () => {
        // eslint-disable-next-line no-console
        console.log(`API escuchando en http://localhost:${PORT}`);
    });
}

start().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Error iniciando servidor:', err?.original?.sqlMessage || err?.message || err);

    if (err?.name === 'SequelizeAccessDeniedError') {
        // eslint-disable-next-line no-console
        console.error('Revisá DB_USER/DB_PASSWORD en backend/.env y que el usuario tenga permisos.');
    }

    if (err?.name === 'SequelizeDatabaseError' && err?.original?.code === 'ER_BAD_DB_ERROR') {
        // eslint-disable-next-line no-console
        console.error('La base indicada en DB_NAME no existe. Creala en MySQL antes de iniciar el backend.');
    }
    process.exit(1);
});
