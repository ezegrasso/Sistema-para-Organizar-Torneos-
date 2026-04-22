const express = require('express');
const { listMatches, getMatch, createMatch, updateMatch, deleteMatch } = require('../controllers/matchesController');
const { authenticate, requireRole } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/', authenticate, listMatches);
router.get('/:id', authenticate, getMatch);
router.post('/', authenticate, requireRole(['admin', 'organizer']), createMatch);
router.put('/:id', authenticate, updateMatch);
router.delete('/:id', authenticate, requireRole(['admin', 'organizer']), deleteMatch);

module.exports = router;
