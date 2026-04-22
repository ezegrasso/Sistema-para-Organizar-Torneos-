const express = require('express');
const { listUsers, getMe, createUser, updateUserRole } = require('../controllers/usersController');
const { authenticate, requireRole } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/me', authenticate, getMe);
router.get('/', authenticate, requireRole(['admin', 'organizer']), listUsers);

// Gestión de usuarios (solo admin)
router.post('/', authenticate, requireRole('admin'), createUser);
router.patch('/:id/role', authenticate, requireRole('admin'), updateUserRole);

module.exports = router;
