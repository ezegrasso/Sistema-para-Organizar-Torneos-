const { verifyToken } = require('../services/authService');
const { getModels } = require('../models');

function authenticate(req, res, next) {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'No autenticado' });
    }

    const token = header.slice('Bearer '.length);

    (async () => {
        try {
            const payload = verifyToken(token);
            const { userId } = payload || {};

            if (!userId) {
                return res.status(401).json({ message: 'Token inválido o expirado' });
            }

            const { User } = getModels();
            const user = await User.findByPk(userId, { attributes: ['id', 'role', 'organizationId'] });
            if (!user) {
                return res.status(401).json({ message: 'Usuario no encontrado' });
            }

            req.user = {
                userId: user.id,
                role: user.role,
                organizationId: user.organizationId,
            };

            return next();
        } catch (err) {
            return res.status(401).json({ message: 'Token inválido o expirado' });
        }
    })();
}

function requireRole(roles) {
    const allowed = Array.isArray(roles) ? roles : [roles];

    return (req, res, next) => {
        if (!req.user || !req.user.role) {
            return res.status(403).json({ message: 'No autorizado' });
        }

        if (!allowed.includes(req.user.role)) {
            return res.status(403).json({ message: 'No autorizado' });
        }

        return next();
    };
}

module.exports = { authenticate, requireRole };
