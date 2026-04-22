const express = require('express');
const { getMyOrganization, getPublicOrganization, updateMyOrganization, rotateJoinCode } = require('../controllers/organizationsController');
const { authenticate, requireRole } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/me', authenticate, getMyOrganization);
router.get('/:id/public', authenticate, getPublicOrganization);
router.patch('/me', authenticate, requireRole(['admin', 'organizer']), updateMyOrganization);
router.post('/me/join-code/rotate', authenticate, requireRole(['admin', 'organizer']), rotateJoinCode);

module.exports = router;
