const express = require('express');
const { listMyRegistrations } = require('../controllers/registrationsController');
const { authenticate, requireRole } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/mine', authenticate, requireRole(['player']), listMyRegistrations);

module.exports = router;
