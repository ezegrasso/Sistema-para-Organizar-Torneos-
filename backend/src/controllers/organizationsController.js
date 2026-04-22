const crypto = require('crypto');
const { getModels } = require('../models');

function generateJoinCode() {
    return crypto.randomBytes(16).toString('hex');
}

function safeTrim(value, maxLen) {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const str = String(value).trim();
    if (!str) return null;
    if (typeof maxLen === 'number' && str.length > maxLen) {
        return str.slice(0, maxLen);
    }
    return str;
}

function parsePhotosJson(value) {
    if (!value) return [];
    try {
        const parsed = JSON.parse(value);
        if (!Array.isArray(parsed)) return [];
        return parsed.map((x) => String(x || '').trim()).filter(Boolean);
    } catch {
        return [];
    }
}

function serializePublicOrganization(org) {
    return {
        id: org.id,
        name: org.name,
        description: org.description || null,
        address: org.address || null,
        phone: org.phone || null,
        locationUrl: org.locationUrl || null,
        photos: parsePhotosJson(org.photosJson),
        courtsCount: org.courtsCount ?? null,
    };
}

function normalizeCourtsCount(value) {
    if (value === undefined) return { provided: false };
    if (value === null || value === '') return { provided: true, courtsCount: null };
    const n = Number(value);
    if (!Number.isInteger(n)) return { error: 'Cantidad de canchas inválida' };
    if (n < 1) return { error: 'Cantidad de canchas debe ser al menos 1' };
    if (n > 50) return { error: 'Cantidad de canchas demasiado alta (máx 50)' };
    return { provided: true, courtsCount: n };
}

function normalizePhotosInput(value) {
    if (value === undefined) return { provided: false };
    const arr = Array.isArray(value) ? value : [];
    const photos = arr.map((x) => String(x || '').trim()).filter(Boolean);
    if (photos.length > 20) {
        return { error: 'Máximo 20 fotos' };
    }
    for (const url of photos) {
        if (url.length > 600) return { error: 'URL de foto demasiado larga' };
    }
    return { provided: true, photos };
}

async function getMyOrganization(req, res, next) {
    try {
        const orgId = req.user?.organizationId;
        if (!orgId) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        const { Organization } = getModels();
        const org = await Organization.findByPk(orgId);
        if (!org) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        const role = req.user?.role;
        const canSeeCode = role === 'admin' || role === 'organizer';

        return res.json({
            ...serializePublicOrganization(org),
            ...(canSeeCode ? { joinCode: org.joinCode } : {}),
        });
    } catch (err) {
        return next(err);
    }
}

async function getPublicOrganization(req, res, next) {
    try {
        const rawId = req.params?.id;
        const id = Number(rawId);
        if (!rawId || !Number.isFinite(id) || id <= 0) {
            return res.status(400).json({ message: 'ID de organización inválido' });
        }

        const { Organization } = getModels();
        const org = await Organization.findByPk(id);
        if (!org) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        return res.json(serializePublicOrganization(org));
    } catch (err) {
        return next(err);
    }
}

async function updateMyOrganization(req, res, next) {
    try {
        const orgId = req.user?.organizationId;
        if (!orgId) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        const { Organization } = getModels();
        const org = await Organization.findByPk(orgId);
        if (!org) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        const description = safeTrim(req.body?.description, 5000);
        const address = safeTrim(req.body?.address, 250);
        const phone = safeTrim(req.body?.phone, 40);
        const locationUrl = safeTrim(req.body?.locationUrl, 600);

        const courtsNorm = normalizeCourtsCount(req.body?.courtsCount);
        if (courtsNorm?.error) {
            return res.status(400).json({ message: courtsNorm.error });
        }

        const photosNorm = normalizePhotosInput(req.body?.photos);
        if (photosNorm?.error) {
            return res.status(400).json({ message: photosNorm.error });
        }

        const patch = {};
        if (req.body?.description !== undefined) patch.description = description;
        if (req.body?.address !== undefined) patch.address = address;
        if (req.body?.phone !== undefined) patch.phone = phone;
        if (req.body?.locationUrl !== undefined) patch.locationUrl = locationUrl;
        if (photosNorm.provided) patch.photosJson = JSON.stringify(photosNorm.photos);
        if (courtsNorm.provided) patch.courtsCount = courtsNorm.courtsCount;

        if (Object.keys(patch).length === 0) {
            return res.status(400).json({ message: 'No hay cambios para actualizar' });
        }

        await org.update(patch);

        return res.json({
            id: org.id,
            name: org.name,
            description: org.description || null,
            address: org.address || null,
            phone: org.phone || null,
            locationUrl: org.locationUrl || null,
            photos: parsePhotosJson(org.photosJson),
            courtsCount: org.courtsCount ?? null,
            joinCode: org.joinCode,
        });
    } catch (err) {
        return next(err);
    }
}

async function rotateJoinCode(req, res, next) {
    try {
        const orgId = req.user?.organizationId;
        if (!orgId) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        const { Organization } = getModels();
        const org = await Organization.findByPk(orgId);
        if (!org) {
            return res.status(404).json({ message: 'Organización no encontrada' });
        }

        // Retry básico por si choca el unique
        for (let i = 0; i < 5; i++) {
            try {
                org.joinCode = generateJoinCode();
                await org.save();
                return res.json({ id: org.id, name: org.name, joinCode: org.joinCode });
            } catch (err) {
                if (err?.name === 'SequelizeUniqueConstraintError') continue;
                throw err;
            }
        }

        return res.status(500).json({ message: 'No se pudo generar un código único' });
    } catch (err) {
        return next(err);
    }
}

module.exports = { getMyOrganization, getPublicOrganization, updateMyOrganization, rotateJoinCode };
