const express = require('express');

const authRoutes = require('./authRoutes');
const usersRoutes = require('./usersRoutes');
const tournamentsRoutes = require('./tournamentsRoutes');
const teamsRoutes = require('./teamsRoutes');
const matchesRoutes = require('./matchesRoutes');
const organizationsRoutes = require('./organizationsRoutes');
const registrationsRoutes = require('./registrationsRoutes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/tournaments', tournamentsRoutes);
router.use('/teams', teamsRoutes);
router.use('/matches', matchesRoutes);
router.use('/organizations', organizationsRoutes);
router.use('/registrations', registrationsRoutes);

module.exports = router;
