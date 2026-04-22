const express = require('express');
const { listTeams, getTeam, createTeam, updateTeam, deleteTeam } = require('../controllers/teamsController');
const { authenticate, requireRole } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/', authenticate, listTeams);
router.get('/:id', authenticate, getTeam);
router.post('/', authenticate, requireRole(['admin', 'organizer']), createTeam);
router.put('/:id', authenticate, requireRole(['admin', 'organizer']), updateTeam);
router.delete('/:id', authenticate, requireRole(['admin', 'organizer']), deleteTeam);

module.exports = router;
