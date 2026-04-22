#!/usr/bin/env node

require('dotenv').config();

const { sequelize } = require('../src/config/database');

const APPLY = process.argv.includes('--apply');

function pickIndexToKeep(indexNames) {
    const sorted = [...indexNames].sort();
    const preferred = sorted.find((n) => !/_\d+$/.test(n));
    return preferred || sorted[0];
}

async function main() {
    await sequelize.authenticate();

    const sql =
        'SELECT TABLE_NAME AS tableName, INDEX_NAME AS indexName, NON_UNIQUE AS nonUnique, ' +
        'GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols, ' +
        "GROUP_CONCAT(IFNULL(SUB_PART,'') ORDER BY SEQ_IN_INDEX) AS subParts " +
        'FROM information_schema.statistics ' +
        'WHERE TABLE_SCHEMA = DATABASE() ' +
        'GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE';

    const [rows] = await sequelize.query(sql);

    const targetTables = new Set(['users', 'organizations']);

    const byTable = new Map();
    for (const r of rows) {
        if (!targetTables.has(r.tableName)) continue;
        const arr = byTable.get(r.tableName) || [];
        arr.push(r);
        byTable.set(r.tableName, arr);
    }

    const plan = [];

    for (const [tableName, idxRows] of byTable.entries()) {
        const bySig = new Map();

        for (const r of idxRows) {
            if (r.indexName === 'PRIMARY') continue;
            const sig = `${r.nonUnique}|${r.cols}|${r.subParts}`;
            const arr = bySig.get(sig) || [];
            arr.push(r.indexName);
            bySig.set(sig, arr);
        }

        for (const [sig, names] of bySig.entries()) {
            if (names.length <= 1) continue;
            const keep = pickIndexToKeep(names);
            const drop = names.filter((n) => n !== keep);
            plan.push({ tableName, sig, keep, drop });
        }
    }

    if (!plan.length) {
        console.log('No se detectaron índices duplicados por firma en users/organizations.');
        return;
    }

    console.log(`Encontrados ${plan.length} grupos de índices duplicados.`);
    for (const p of plan) {
        console.log(`\nTabla: ${p.tableName}`);
        console.log(`Firma: ${p.sig}`);
        console.log(`Mantener: ${p.keep}`);
        console.log(`Eliminar (${p.drop.length}): ${p.drop.slice(0, 25).join(', ')}${p.drop.length > 25 ? ', ...' : ''}`);
    }

    if (!APPLY) {
        console.log('\nDry-run: no se eliminó nada. Ejecutá con --apply para aplicar los drops.');
        return;
    }

    const qi = sequelize.getQueryInterface();

    for (const p of plan) {
        for (const indexName of p.drop) {
            try {
                await qi.removeIndex(p.tableName, indexName);
                console.log(`DROP OK: ${p.tableName}.${indexName}`);
            } catch (err) {
                console.warn(
                    `DROP FAIL: ${p.tableName}.${indexName} -> ` +
                    (err?.original?.sqlMessage || err?.message || String(err))
                );
            }
        }
    }

    console.log('\nListo. Recomendación: re-ejecutar el reporte de índices para verificar que bajó de 64.');
}

main()
    .catch((err) => {
        console.error(err?.original?.sqlMessage || err?.message || err);
        process.exit(1);
    })
    .finally(async () => {
        try {
            await sequelize.close();
        } catch {
            // ignore
        }
    });
