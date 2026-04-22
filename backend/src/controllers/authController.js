const { getModels } = require('../models');
const { hashPassword, verifyPassword, signToken } = require('../services/authService');
const { ensureDefaultOrganization } = require('../services/tenantBootstrap');
const crypto = require('crypto');

function generateJoinCode() {
    return crypto.randomBytes(16).toString('hex');
}

function toPublicUser(user) {
    if (!user) return null;
    const { password, ...rest } = user;
    return rest;
}

async function register(req, res, next) {
    try {
        const { name, email, password, organizationName, inviteCode } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Nombre, email y contraseña son requeridos' });
        }

        const trimmedInviteCode = inviteCode ? String(inviteCode).trim() : '';
        const trimmedOrgName = organizationName ? String(organizationName).trim() : '';

        const { User, Organization } = getModels();
        const existing = await User.findOne({ where: { email } });
        if (existing) {
            return res.status(409).json({ message: 'Email ya registrado' });
        }

        const { user } = await Organization.sequelize.transaction(async (transaction) => {
            let org;
            let role = 'player';

            if (trimmedOrgName) {
                // Organizer: crear nueva organización
                role = 'organizer';
                for (let i = 0; i < 5; i++) {
                    try {
                        org = await Organization.create({ name: trimmedOrgName, joinCode: generateJoinCode() }, { transaction });
                        break;
                    } catch (err) {
                        if (err?.name === 'SequelizeUniqueConstraintError') continue;
                        throw err;
                    }
                }
                if (!org) {
                    const err = new Error('No se pudo generar un código único');
                    err.statusCode = 500;
                    throw err;
                }
            } else if (trimmedInviteCode) {
                // Compatibilidad: unirse por código
                org = await Organization.findOne({ where: { joinCode: trimmedInviteCode }, transaction });
                if (!org) {
                    const err = new Error('Código de invitación inválido');
                    err.statusCode = 400;
                    throw err;
                }
                role = 'player';
            } else {
                // Player por defecto: org Default
                org = await ensureDefaultOrganization({ transaction });
                role = 'player';
            }

            const passwordHash = await hashPassword(password);
            const createdUser = await User.create(
                {
                    name,
                    email,
                    password: passwordHash,
                    role,
                    organizationId: org.id,
                },
                { transaction }
            );

            return { user: createdUser };
        });

        const token = signToken({ userId: user.id });

        return res.status(201).json({
            token,
            user: toPublicUser(user.toJSON()),
        });
    } catch (err) {
        if (err?.statusCode) {
            return res.status(err.statusCode).json({ message: err.message });
        }
        return next(err);
    }
}

async function login(req, res, next) {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ message: 'Email y contraseña son requeridos' });
        }

        const { User } = getModels();
        const user = await User.findOne({ where: { email } });
        if (!user) {
            return res.status(401).json({ message: 'Credenciales inválidas' });
        }

        const ok = await verifyPassword(password, user.password);
        if (!ok) {
            return res.status(401).json({ message: 'Credenciales inválidas' });
        }

        // Backfill defensivo: si el usuario es viejo y quedó sin org, lo mandamos a Default
        if (!user.organizationId) {
            const defaultOrg = await ensureDefaultOrganization();
            user.organizationId = defaultOrg.id;
            await user.save();
        }

        const token = signToken({ userId: user.id });

        return res.json({
            token,
            user: toPublicUser(user.toJSON()),
        });
    } catch (err) {
        return next(err);
    }
}

module.exports = { register, login };
