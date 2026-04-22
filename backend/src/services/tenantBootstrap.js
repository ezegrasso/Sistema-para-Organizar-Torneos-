const { getModels } = require('../models');
const crypto = require('crypto');

function generateJoinCode() {
    // 16 bytes -> 32 hex chars
    return crypto.randomBytes(16).toString('hex');
}

async function ensureDefaultOrganization({ transaction } = {}) {
    const { Organization } = getModels();

    const existing = await Organization.findOne({ where: { name: 'Default' }, transaction });
    if (existing) {
        if (!existing.joinCode) {
            existing.joinCode = generateJoinCode();
            await existing.save({ transaction });
        }
        return existing;
    }

    return Organization.create({ name: 'Default', joinCode: generateJoinCode() }, { transaction });
}

async function bootstrapTenancy() {
    const { User, Tournament, Team, Organization } = getModels();

    const defaultOrg = await ensureDefaultOrganization();

    // Backfill joinCode for existing orgs (si existieran antes del cambio)
    const orgs = await Organization.findAll();
    for (const org of orgs) {
        if (!org.joinCode) {
            for (let i = 0; i < 5; i++) {
                try {
                    org.joinCode = generateJoinCode();
                    await org.save();
                    break;
                } catch (err) {
                    if (err?.name === 'SequelizeUniqueConstraintError') continue;
                    throw err;
                }
            }
        }
    }

    await User.update(
        { organizationId: defaultOrg.id },
        { where: { organizationId: null } }
    );

    await Tournament.update(
        { organizationId: defaultOrg.id },
        { where: { organizationId: null } }
    );

    await Team.update(
        { organizationId: defaultOrg.id },
        { where: { organizationId: null } }
    );

    return { defaultOrgId: defaultOrg.id };
}

module.exports = { bootstrapTenancy, ensureDefaultOrganization };
