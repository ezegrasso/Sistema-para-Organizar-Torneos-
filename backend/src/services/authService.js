const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

function hashPassword(password) {
    return bcrypt.hash(password, 10);
}

function verifyPassword(password, passwordHash) {
    return bcrypt.compare(password, passwordHash);
}

function signToken(payload) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('Falta JWT_SECRET en .env');
    }

    return jwt.sign(payload, secret, {
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    });
}

function verifyToken(token) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('Falta JWT_SECRET en .env');
    }

    return jwt.verify(token, secret);
}

module.exports = {
    hashPassword,
    verifyPassword,
    signToken,
    verifyToken,
};
