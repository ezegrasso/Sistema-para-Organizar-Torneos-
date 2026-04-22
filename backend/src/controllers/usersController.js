const { getModels } = require('../models');
const { hashPassword } = require('../services/authService');

const ALLOWED_ROLES = new Set(['admin', 'organizer', 'player']);

async function listUsers(req, res, next) {
    try {
        const { User } = getModels();
        const orgId = req.user?.organizationId;

        if (!orgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        const where = { organizationId: orgId };
        const users = await User.findAll({ where, attributes: { exclude: ['password'] } });
        return res.json(users);
    } catch (err) {
        return next(err);
    }
}

async function getMe(req, res, next) {
    try {
        const { userId } = req.user || {};
        if (!userId) {
            return res.status(401).json({ message: 'No autenticado' });
        }

        const { User } = getModels();
        const user = await User.findByPk(userId, { attributes: { exclude: ['password'] } });
        if (!user) {
            return res.status(404).json({ message: 'Usuario no encontrado' });
        }

        return res.json(user);
    } catch (err) {
        return next(err);
    }
}

async function createUser(req, res, next) {
    try {
        const { name, email, password, role, organizationId } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Nombre, email y contraseña son requeridos' });
        }

        const normalizedRole = role || 'player';
        if (!ALLOWED_ROLES.has(normalizedRole)) {
            return res.status(400).json({ message: 'Rol inválido' });
        }

        const { User } = getModels();

        const existing = await User.findOne({ where: { email } });
        if (existing) {
            return res.status(409).json({ message: 'Email ya registrado' });
        }

        const passwordHash = await hashPassword(password);

        const requesterOrgId = req.user?.organizationId;
        const normalizedOrgId = requesterOrgId ?? null;

        if (!normalizedOrgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        if (organizationId !== undefined && organizationId !== null && String(organizationId) !== String(normalizedOrgId)) {
            return res.status(403).json({ message: 'No autorizado para crear usuarios en otra organización' });
        }

        const user = await User.create({
            name,
            email,
            password: passwordHash,
            role: normalizedRole,
            organizationId: normalizedOrgId,
        });

        const publicUser = await User.findByPk(user.id, { attributes: { exclude: ['password'] } });
        return res.status(201).json(publicUser);
    } catch (err) {
        return next(err);
    }
}

async function updateUserRole(req, res, next) {
    try {
        const { id } = req.params;
        const { role } = req.body;

        if (!role) {
            return res.status(400).json({ message: 'El campo role es requerido' });
        }
        if (!ALLOWED_ROLES.has(role)) {
            return res.status(400).json({ message: 'Rol inválido' });
        }

        const { User } = getModels();
        const user = await User.findByPk(id);
        if (!user) {
            return res.status(404).json({ message: 'Usuario no encontrado' });
        }

        const requesterOrgId = req.user?.organizationId;
        if (!requesterOrgId) {
            return res.status(403).json({ message: 'Organización no configurada' });
        }

        if (String(user.organizationId) !== String(requesterOrgId)) {
            return res.status(404).json({ message: 'Usuario no encontrado' });
        }

        user.role = role;
        await user.save();

        const publicUser = await User.findByPk(user.id, { attributes: { exclude: ['password'] } });
        return res.json(publicUser);
    } catch (err) {
        return next(err);
    }
}

module.exports = { listUsers, getMe, createUser, updateUserRole };
