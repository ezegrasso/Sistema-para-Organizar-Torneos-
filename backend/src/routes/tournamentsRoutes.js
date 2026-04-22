const express = require('express');
const {
    listTournaments,
    getTournament,
    createTournament,
    updateTournament,
    deleteTournament,
    resetTournamentCategoryData,
} = require('../controllers/tournamentsController');
const {
    listRegistrations,
    createRegistration,
    deleteRegistration,
    createSelfRegistration,
    createRegistrationWithTeam,
    updateRegistration,
    updateRegistrationDetails,
} = require('../controllers/registrationsController');
const { listGroups, generateGroups, scheduleGroupMatches } = require('../controllers/groupsController');
const { recalculateTournamentStandings } = require('../controllers/standingsController');
const { getBracket, generateBracket, advanceBracket } = require('../controllers/bracketController');
const { authenticate, requireRole } = require('../middlewares/authMiddleware');
const { getModels } = require('../models');

const router = express.Router();

router.get('/', authenticate, listTournaments);
router.post('/', authenticate, requireRole(['admin', 'organizer']), createTournament);

async function loadTournament(req, res, next) {
    try {
        const { Tournament } = getModels();
        const tournament = await Tournament.findByPk(req.params.id);
        if (!tournament) {
            return res.status(404).json({ message: 'Torneo no encontrado' });
        }

        req.tournament = tournament;
        return next();
    } catch (err) {
        return next(err);
    }
}

function requireTournamentOrgAccess(req, res, next) {
    const tournament = req.tournament;
    const orgId = req.user?.organizationId;
    if (!orgId) {
        return res.status(403).json({ message: 'Organización no configurada' });
    }

    if (String(tournament.organizationId) !== String(orgId)) {
        // 404 para no filtrar existencia
        return res.status(404).json({ message: 'Torneo no encontrado' });
    }

    return next();
}

function requireTournamentPublicReadAccess(req, res, next) {
    const tournament = req.tournament;
    const role = req.user?.role;

    const orgId = req.user?.organizationId;
    // Player: solo torneos abiertos (marketplace), sin importar la org.
    if (role === 'player') {
        if (tournament.status === 'open') return next();
        return res.status(404).json({ message: 'Torneo no encontrado' });
    }

    // Organizer/admin: solo torneos de su org.
    if (orgId && String(tournament.organizationId) === String(orgId)) {
        return next();
    }

    return res.status(404).json({ message: 'Torneo no encontrado' });
}

// --- Rutas por torneo ---

// Public read (según rol/estado)
router.get('/:id', authenticate, loadTournament, requireTournamentPublicReadAccess, getTournament);

// Admin/organizer CRUD (aislado por org)
router.put('/:id', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), updateTournament);
router.delete('/:id', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), deleteTournament);

// Reset manual por categoría (borra zonas/partidos, no toca inscripciones)
router.post('/:id/reset', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), resetTournamentCategoryData);

// Registrations (admin)
router.get('/:id/registrations', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), listRegistrations);
router.post('/:id/registrations', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), createRegistration);
router.post('/:id/registrations/with-team', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), createRegistrationWithTeam);
router.patch('/:id/registrations/:registrationId', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), updateRegistration);
router.patch('/:id/registrations/:registrationId/details', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), updateRegistrationDetails);
router.delete('/:id/registrations/:registrationId', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), deleteRegistration);

// Player self registration (marketplace)
router.post('/:id/registrations/self', authenticate, loadTournament, requireTournamentPublicReadAccess, requireRole(['player']), createSelfRegistration);

// Groups (solo dentro de la org)
router.get('/:id/groups', authenticate, loadTournament, requireTournamentOrgAccess, listGroups);
router.post('/:id/groups/generate', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), generateGroups);
router.post('/:id/groups/schedule', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), scheduleGroupMatches);

// Eliminatorias (KO)
router.get('/:id/bracket', authenticate, loadTournament, requireTournamentOrgAccess, getBracket);
router.post('/:id/bracket/generate', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), generateBracket);
router.post('/:id/bracket/advance', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), advanceBracket);

// Standings
router.post('/:id/standings/recalculate', authenticate, loadTournament, requireTournamentOrgAccess, requireRole(['admin', 'organizer']), recalculateTournamentStandings);

module.exports = router;
