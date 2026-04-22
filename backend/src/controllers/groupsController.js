const { sequelize } = require('../config/database');
const { getModels } = require('../models');
const { Op } = require('sequelize');
const { assignTeamsToGroups, assignTeamsToGroupsByAvailability, determineTournamentFormat, calculateAvailabilityConflictsForGroup } = require('../services/tournamentLogic');
const { recalculateAndPersistTournamentStandings } = require('../services/standingsService');
const { resolveTournamentCategory } = require('../utils/tournamentCategory');

function groupRoundKey(groupName) {
    return `group:${groupName}`;
}

function groupNameByIndex(index) {
    // A, B, C, ...
    return String.fromCharCode('A'.charCodeAt(0) + index);
}

async function listGroups(req, res, next) {
    try {
        const tournamentId = req.params.id;
        const { Group, Team, Registration } = getModels();

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const whereCategory = resolved.includeLegacyNull
            ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
            : { category: resolved.value };

        const regsCount = await Registration.count({ where: { tournamentId, ...whereCategory } });
        if (regsCount === 0) {
            // Si no hay inscriptos, no tiene sentido mostrar grupos viejos.
            return res.json([]);
        }

        const groups = await Group.findAll({
            where: { tournamentId, ...whereCategory },
            include: [{ model: Team, as: 'teams', through: { attributes: [] } }],
            order: [['id', 'ASC']],
        });

        // Disponibilidad por equipo (para detectar conflictos dentro del grupo)
        const teamIds = [];
        for (const g of groups) {
            for (const t of g.teams || []) {
                if (!t?.id) continue;
                const id = Number(t.id);
                if (!Number.isFinite(id)) continue;
                if (!teamIds.includes(id)) teamIds.push(id);
            }
        }

        const availabilityByTeamId = new Map();
        if (teamIds.length > 0) {
            const regs = await Registration.findAll({
                where: {
                    tournamentId,
                    teamId: teamIds,
                    ...whereCategory,
                },
                attributes: ['teamId', 'availabilityJson'],
            });

            for (const r of regs) {
                const tid = r?.teamId;
                if (!tid) continue;
                if (!r.availabilityJson) continue;
                try {
                    const parsed = JSON.parse(r.availabilityJson);
                    if (Array.isArray(parsed)) {
                        availabilityByTeamId.set(String(tid), parsed);
                    }
                } catch (_) {
                    // ignore
                }
            }
        }

        // Recalcula y persiste para devolver standings ordenados
        const groupsWithStandings = await recalculateAndPersistTournamentStandings(tournamentId, {
            category: resolved.value,
            includeLegacyNull: resolved.includeLegacyNull,
        });

        const byId = new Map(groupsWithStandings.map((g) => [g.id, g]));
        const response = groups.map((g) => {
            const ids = (g.teams || []).map((t) => t?.id).filter(Boolean);
            const conflicts = calculateAvailabilityConflictsForGroup(ids, availabilityByTeamId);
            return {
                id: g.id,
                tournamentId: g.tournamentId,
                category: g.category ?? resolved.value,
                name: g.name,
                teams: g.teams,
                standings: byId.get(g.id)?.standings || [],
                availabilityConflicts: conflicts.conflictsCount,
                availabilityConflictsPairs: conflicts.pairs,
            };
        });

        return res.json(response);
    } catch (err) {
        return next(err);
    }
}

async function generateGroups(req, res, next) {
    const tournamentId = req.params.id;

    try {
        const { Group, GroupTeam, Registration, Team, Standing } = getModels();

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category ?? req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const whereCategory = resolved.includeLegacyNull
            ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
            : { category: resolved.value };

        const numberOfGroupsFromBody = req.body?.numberOfGroups;

        const regs = await Registration.findAll({
            where: { tournamentId, ...whereCategory },
            include: [{ model: Team }],
            order: [['id', 'ASC']],
        });

        const teams = regs.map((r) => r.Team).filter(Boolean);
        if (teams.length === 0) {
            return res.status(400).json({ message: 'No hay equipos inscriptos para generar grupos' });
        }

        const format = determineTournamentFormat(teams.length);
        const numberOfGroups =
            (Number.isInteger(numberOfGroupsFromBody) && numberOfGroupsFromBody > 0)
                ? numberOfGroupsFromBody
                : format.groups;

        if (!Number.isInteger(numberOfGroups) || numberOfGroups <= 0) {
            return res.status(400).json({ message: 'Este torneo no requiere fase de grupos' });
        }

        if (numberOfGroups > teams.length) {
            return res.status(400).json({ message: 'La cantidad de grupos no puede ser mayor que la cantidad de equipos' });
        }

        const txResult = await sequelize.transaction(async (transaction) => {
            const existingGroups = await Group.findAll({ where: { tournamentId, ...whereCategory }, transaction });
            const existingGroupIds = existingGroups.map((g) => g.id);

            if (existingGroupIds.length) {
                await GroupTeam.destroy({ where: { groupId: existingGroupIds }, transaction });
                await Standing.destroy({ where: { groupId: existingGroupIds }, transaction });
                await Group.destroy({ where: { id: existingGroupIds }, transaction });
            }

            const createdGroups = [];
            for (let i = 0; i < numberOfGroups; i += 1) {
                // name unique per tournament
                // eslint-disable-next-line no-await-in-loop
                const g = await Group.create(
                    { tournamentId, category: resolved.value, name: groupNameByIndex(i) },
                    { transaction }
                );
                createdGroups.push(g);
            }

            const availabilityByTeamId = new Map();
            for (const r of regs) {
                if (!r?.Team?.id) continue;
                if (!r.availabilityJson) continue;
                try {
                    const parsed = JSON.parse(r.availabilityJson);
                    if (Array.isArray(parsed)) {
                        availabilityByTeamId.set(r.Team.id, parsed);
                    }
                } catch (_) {
                    // ignore
                }
            }

            const assignment = availabilityByTeamId.size > 0
                ? assignTeamsToGroupsByAvailability(teams, numberOfGroups, availabilityByTeamId)
                : assignTeamsToGroups(teams, numberOfGroups);

            for (const bucket of assignment) {
                const group = createdGroups[bucket.index];
                for (const team of bucket.teams) {
                    // eslint-disable-next-line no-await-in-loop
                    await GroupTeam.create({ groupId: group.id, teamId: team.id }, { transaction });
                    // eslint-disable-next-line no-await-in-loop
                    await Standing.create(
                        { groupId: group.id, teamId: team.id, points: 0, gamesWon: 0, gamesLost: 0 },
                        { transaction }
                    );
                }
            }

            const withStandings = await recalculateAndPersistTournamentStandings(tournamentId, {
                transaction,
                category: resolved.value,
                includeLegacyNull: resolved.includeLegacyNull,
            });
            return withStandings;
        });

        return res.status(201).json(txResult);
    } catch (err) {
        return next(err);
    }
}

async function scheduleGroupMatches(req, res, next) {
    const tournamentId = req.params.id;

    try {
        const { Group, Team, Match, Organization, Registration } = getModels();
        const replaceExisting = req.body?.replaceExisting !== false;

        function computeScheduledAtWithDailyStart(baseStartAt, slotIndex, slotMinutes, endAtInclusive) {
            if (!baseStartAt) return null;
            if (!Number.isFinite(baseStartAt.getTime())) return null;
            if (!Number.isInteger(slotIndex) || slotIndex < 0) return null;
            if (!Number.isFinite(slotMinutes) || slotMinutes <= 0) return null;

            const startMinutesOfDay = baseStartAt.getHours() * 60 + baseStartAt.getMinutes();
            const dayWindowMinutes = Math.max(1, 24 * 60 - startMinutesOfDay);
            const totalMinutes = slotIndex * slotMinutes;
            const dayOffset = Math.floor(totalMinutes / dayWindowMinutes);
            const withinDayMinutes = totalMinutes % dayWindowMinutes;

            const d = new Date(baseStartAt.getTime());
            d.setDate(d.getDate() + dayOffset);
            d.setHours(baseStartAt.getHours(), baseStartAt.getMinutes(), 0, 0);

            const when = new Date(d.getTime() + withinDayMinutes * 60 * 1000);
            if (endAtInclusive && Number.isFinite(endAtInclusive.getTime())) {
                if (when.getTime() > endAtInclusive.getTime()) return null;
            }
            return when;
        }

        function normalizeDayKey(day) {
            if (day == null) return '';
            const raw = String(day).trim();
            if (!raw) return '';

            const normalized = raw
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/\./g, '')
                .trim();

            const es = {
                lun: 'mon',
                lunes: 'mon',
                mar: 'tue',
                martes: 'tue',
                mie: 'wed',
                mier: 'wed',
                miercoles: 'wed',
                jue: 'thu',
                jueves: 'thu',
                vie: 'fri',
                viernes: 'fri',
                sab: 'sat',
                sabado: 'sat',
                dom: 'sun',
                domingo: 'sun',
            };
            if (es[normalized]) return es[normalized];

            const en = {
                mon: 'mon',
                monday: 'mon',
                tue: 'tue',
                tues: 'tue',
                tuesday: 'tue',
                wed: 'wed',
                wednesday: 'wed',
                thu: 'thu',
                thur: 'thu',
                thurs: 'thu',
                thursday: 'thu',
                fri: 'fri',
                friday: 'fri',
                sat: 'sat',
                saturday: 'sat',
                sun: 'sun',
                sunday: 'sun',
            };
            return en[normalized] || normalized;
        }

        function computeTournamentWeekendWindow(dateOnly) {
            if (!dateOnly) return { start: null, end: null };
            const base = new Date(`${dateOnly}T00:00:00`);
            if (!Number.isFinite(base.getTime())) return { start: null, end: null };

            // Ventana: Jueves->Domingo de la semana del torneo.
            // Esto permite programar también el "viernes" aunque la fecha del torneo sea sábado.
            const baseDow = base.getDay(); // 0=Dom ... 4=Jue
            const offsetToPrevThu = (baseDow - 4 + 7) % 7;
            const start = new Date(base.getTime());
            start.setDate(start.getDate() - offsetToPrevThu);
            start.setHours(0, 0, 0, 0);

            const endCandidate = new Date(start.getTime());
            endCandidate.setDate(endCandidate.getDate() + 3);
            endCandidate.setHours(23, 59, 59, 999);

            // Si la fecha cae fuera de esa ventana (p.ej. lunes), tomamos el próximo jueves.
            if (base.getTime() < start.getTime() || base.getTime() > endCandidate.getTime()) {
                start.setDate(start.getDate() + 7);
                const end2 = new Date(start.getTime());
                end2.setDate(end2.getDate() + 3);
                end2.setHours(23, 59, 59, 999);
                return { start, end: end2 };
            }

            return { start, end: endCandidate };
        }

        const slotMinutesRaw = req.body?.slotMinutes;
        const slotMinutesFallbackRaw = req.tournament?.slotMinutes;
        const slotMinutes = slotMinutesRaw === undefined || slotMinutesRaw === null || slotMinutesRaw === ''
            ? (slotMinutesFallbackRaw === undefined || slotMinutesFallbackRaw === null || slotMinutesFallbackRaw === ''
                ? 80
                : Number(slotMinutesFallbackRaw))
            : Number(slotMinutesRaw);
        if (!Number.isFinite(slotMinutes) || slotMinutes <= 0 || slotMinutes > 24 * 60) {
            return res.status(400).json({ message: 'slotMinutes inválido' });
        }

        const startAtRaw = req.body?.startAt;
        let startAt = null;
        if (startAtRaw !== undefined && startAtRaw !== null && String(startAtRaw).trim() !== '') {
            const d = new Date(startAtRaw);
            if (!Number.isFinite(d.getTime())) {
                return res.status(400).json({ message: 'startAt inválido' });
            }
            startAt = d;
        } else {
            const dateOnly = req.tournament?.date;
            if (dateOnly) {
                const weekend = computeTournamentWeekendWindow(dateOnly);
                const startTime = String(req.tournament?.startTime || '09:00').trim();
                const normalizedStartTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) ? startTime : '09:00';
                if (weekend.start && Number.isFinite(weekend.start.getTime())) {
                    const yyyy = weekend.start.getFullYear();
                    const mm = String(weekend.start.getMonth() + 1).padStart(2, '0');
                    const dd = String(weekend.start.getDate()).padStart(2, '0');
                    const fallback = new Date(`${yyyy}-${mm}-${dd}T${normalizedStartTime}:00`);
                    if (Number.isFinite(fallback.getTime())) startAt = fallback;
                } else {
                    const fallback = new Date(`${dateOnly}T${normalizedStartTime}:00`);
                    if (Number.isFinite(fallback.getTime())) startAt = fallback;
                }
            }
        }

        const resolved = resolveTournamentCategory(req.tournament, req.query?.category ?? req.body?.category);
        if (!resolved.ok) {
            return res.status(400).json({ message: resolved.message });
        }

        const whereCategory = resolved.includeLegacyNull
            ? { [Op.or]: [{ category: resolved.value }, { category: null }] }
            : { category: resolved.value };

        const groups = await Group.findAll({
            where: { tournamentId, ...whereCategory },
            include: [{ model: Team, as: 'teams', through: { attributes: [] } }],
            order: [['id', 'ASC']],
        });

        if (!groups.length) {
            return res.status(400).json({ message: 'No hay grupos para programar partidos' });
        }

        const rounds = groups.map((g) => groupRoundKey(g.name));

        const orgId = req.tournament?.organizationId;
        let courtsCount = 1;
        const tournamentCourts = Number(req.tournament?.courtsCount);
        if (Number.isInteger(tournamentCourts) && tournamentCourts > 0) {
            courtsCount = tournamentCourts;
        } else if (orgId) {
            const org = await Organization.findByPk(orgId, { attributes: ['id', 'courtsCount'] });
            const n = Number(org?.courtsCount);
            if (Number.isInteger(n) && n > 0) courtsCount = n;
        }

        const createdCount = await sequelize.transaction(async (transaction) => {
            if (!replaceExisting) {
                const existing = await Match.count({
                    where: { tournamentId, round: rounds, ...whereCategory },
                    transaction,
                });
                if (existing > 0) {
                    const err = new Error('Ya existen partidos de grupos programados');
                    err.status = 409;
                    throw err;
                }
            } else {
                await Match.destroy({ where: { tournamentId, round: rounds, ...whereCategory }, transaction });
            }

            const rows = [];

            for (const g of groups) {
                const teams = Array.isArray(g.teams) ? g.teams : [];
                if (teams.length < 2) continue;

                for (let i = 0; i < teams.length; i += 1) {
                    for (let j = i + 1; j < teams.length; j += 1) {
                        rows.push({
                            tournamentId,
                            category: resolved.value,
                            round: groupRoundKey(g.name),
                            team1Id: teams[i].id,
                            team2Id: teams[j].id,
                            score1: null,
                            score2: null,
                            winnerId: null,
                        });
                    }
                }
            }

            if (!rows.length) return 0;

            // Disponibilidad por equipo (si existe)
            const teamIds = [];
            for (const r of rows) {
                if (r.team1Id != null && !teamIds.includes(r.team1Id)) teamIds.push(r.team1Id);
                if (r.team2Id != null && !teamIds.includes(r.team2Id)) teamIds.push(r.team2Id);
            }

            const availabilityByTeamId = new Map();
            if (teamIds.length > 0) {
                const regs = await Registration.findAll({
                    where: { tournamentId, teamId: teamIds, ...whereCategory },
                    attributes: ['teamId', 'availabilityJson'],
                    transaction,
                });

                for (const reg of regs) {
                    if (!reg?.teamId) continue;
                    if (!reg.availabilityJson) continue;
                    try {
                        const parsed = JSON.parse(reg.availabilityJson);
                        if (Array.isArray(parsed)) {
                            availabilityByTeamId.set(String(reg.teamId), parsed);
                        }
                    } catch (_) {
                        // ignore
                    }
                }
            }

            const hasAvailability = (teamId) => {
                const blocks = availabilityByTeamId.get(String(teamId));
                return Array.isArray(blocks) && blocks.length > 0;
            };

            const canonicalDay = (day) => normalizeDayKey(day);

            const toMinutes = (timeStr) => {
                if (typeof timeStr !== 'string') return null;
                const s = String(timeStr).trim();
                if (!/^\d{2}:\d{2}$/.test(s)) return null;
                const [h, m] = s.split(':').map((x) => Number.parseInt(x, 10));
                if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
                if (h < 0 || h > 23 || m < 0 || m > 59) return null;
                return h * 60 + m;
            };

            const dateOnly = req.tournament?.date;
            const weekend = computeTournamentWeekendWindow(dateOnly);
            const weekendStartDate = weekend.start;
            const weekendEndDate = weekend.end;

            const dateForDayKey = (dayKey) => {
                const d = canonicalDay(dayKey);
                if (!weekendStartDate || !Number.isFinite(weekendStartDate.getTime())) return null;
                // Torneo de finde: solo Jue/Vie/Sáb/Dom
                const deltaByDay = { thu: 0, fri: 1, sat: 2, sun: 3 };
                const delta = deltaByDay[d];
                if (!Number.isInteger(delta)) return null;
                const out = new Date(weekendStartDate.getTime());
                out.setDate(out.getDate() + delta);
                out.setHours(0, 0, 0, 0);
                return out;
            };

            const windowsForTeam = (teamId) => {
                const blocks = availabilityByTeamId.get(String(teamId)) || [];
                if (!Array.isArray(blocks) || blocks.length === 0) return [];
                const windows = [];
                for (const b of blocks) {
                    const day = canonicalDay(b?.day);
                    if (!day) continue;
                    const startMin = toMinutes(b?.start);
                    const endMin = toMinutes(b?.end);
                    if (startMin == null || endMin == null) continue;
                    if (endMin - startMin < slotMinutes) continue;
                    windows.push({ day, startMin, endMin });
                }
                windows.sort((x, y) => {
                    if (x.day !== y.day) return String(x.day).localeCompare(String(y.day));
                    return x.startMin - y.startMin;
                });
                const merged = [];
                for (const w of windows) {
                    const last = merged[merged.length - 1];
                    if (!last || last.day !== w.day || w.startMin > last.endMin) {
                        merged.push({ ...w });
                    } else {
                        last.endMin = Math.max(last.endMin, w.endMin);
                    }
                }
                return merged;
            };

            const defaultWindows = [
                { day: 'mon', startMin: 0, endMin: 24 * 60 },
                { day: 'tue', startMin: 0, endMin: 24 * 60 },
                { day: 'wed', startMin: 0, endMin: 24 * 60 },
                { day: 'thu', startMin: 0, endMin: 24 * 60 },
                { day: 'fri', startMin: 0, endMin: 24 * 60 },
                { day: 'sat', startMin: 0, endMin: 24 * 60 },
                { day: 'sun', startMin: 0, endMin: 24 * 60 },
            ];

            const overlapWindowsForTeams = (team1Id, team2Id) => {
                const a = windowsForTeam(team1Id);
                const b = windowsForTeam(team2Id);

                // Si una pareja no cargó disponibilidad, asumimos “sin restricción” (no bloquea la programación).
                if (a.length === 0 && b.length === 0) return defaultWindows;
                if (a.length === 0) return b;
                if (b.length === 0) return a;

                const windows = [];
                for (const ba of a) {
                    for (const bb of b) {
                        if (!ba?.day || !bb?.day) continue;
                        if (ba.day !== bb.day) continue;
                        const startMin = Math.max(ba.startMin, bb.startMin);
                        const endMin = Math.min(ba.endMin, bb.endMin);
                        if (endMin - startMin < slotMinutes) continue;
                        windows.push({ day: ba.day, startMin, endMin });
                    }
                }

                // Merge windows por día
                windows.sort((x, y) => {
                    if (x.day !== y.day) return String(x.day).localeCompare(String(y.day));
                    return x.startMin - y.startMin;
                });

                const merged = [];
                for (const w of windows) {
                    const last = merged[merged.length - 1];
                    if (!last || last.day !== w.day || w.startMin > last.endMin) {
                        merged.push({ ...w });
                    } else {
                        last.endMin = Math.max(last.endMin, w.endMin);
                    }
                }

                return merged;
            };

            const intervalOverlaps = (aStart, aEnd, bStart, bEnd) => {
                return aStart < bEnd && bStart < aEnd;
            };

            const scheduledByCourt = Array.from({ length: courtsCount }, () => []);
            const scheduledByTeam = new Map();

            const isCourtFree = (courtIdx, startMs, endMs) => {
                const list = scheduledByCourt[courtIdx] || [];
                for (const it of list) {
                    if (intervalOverlaps(startMs, endMs, it.startMs, it.endMs)) return false;
                }
                return true;
            };

            const isTeamFree = (teamId, startMs, endMs) => {
                const list = scheduledByTeam.get(String(teamId)) || [];
                for (const it of list) {
                    if (intervalOverlaps(startMs, endMs, it.startMs, it.endMs)) return false;
                }
                return true;
            };

            const book = (courtIdx, team1Id, team2Id, start, end) => {
                const startMs = start.getTime();
                const endMs = end.getTime();
                scheduledByCourt[courtIdx].push({ startMs, endMs });
                if (!scheduledByTeam.has(String(team1Id))) scheduledByTeam.set(String(team1Id), []);
                if (!scheduledByTeam.has(String(team2Id))) scheduledByTeam.set(String(team2Id), []);
                scheduledByTeam.get(String(team1Id)).push({ startMs, endMs });
                scheduledByTeam.get(String(team2Id)).push({ startMs, endMs });
            };

            const generateCandidateStarts = (windows) => {
                const candidates = [];
                if (!Array.isArray(windows) || windows.length === 0) return candidates;
                const configuredStartMin = toMinutes(String(req.tournament?.startTime || '09:00').trim()) ?? (9 * 60);
                const dayStartMin = startAt ? (startAt.getHours() * 60 + startAt.getMinutes()) : configuredStartMin;
                for (const w of windows) {
                    const d0 = dateForDayKey(w.day);
                    if (!d0) continue;
                    for (let t = Math.max(w.startMin, dayStartMin); t + slotMinutes <= w.endMin; t += slotMinutes) {
                        const start = new Date(d0.getTime() + t * 60 * 1000);
                        const end = new Date(start.getTime() + slotMinutes * 60 * 1000);
                        if (weekendStartDate && start.getTime() < weekendStartDate.getTime()) continue;
                        if (weekendEndDate && end.getTime() > weekendEndDate.getTime()) continue;
                        candidates.push(start);
                    }
                }
                candidates.sort((a, b) => a.getTime() - b.getTime());
                return candidates;
            };

            const scheduleUsingAvailability = rows.some((r) => hasAvailability(r.team1Id) || hasAvailability(r.team2Id));

            if (scheduleUsingAvailability) {
                // Orden: partidos más "difíciles" primero (menos opciones)
                const enriched = rows.map((r) => {
                    const windows = overlapWindowsForTeams(r.team1Id, r.team2Id);
                    const candidates = generateCandidateStarts(windows);
                    return { row: r, candidates };
                });

                enriched.sort((a, b) => {
                    const aN = a.candidates.length;
                    const bN = b.candidates.length;
                    if (aN !== bN) return aN - bN;
                    // desempate estable
                    if (a.row.round !== b.row.round) return String(a.row.round).localeCompare(String(b.row.round));
                    if (String(a.row.team1Id) !== String(b.row.team1Id)) return String(a.row.team1Id).localeCompare(String(b.row.team1Id));
                    return String(a.row.team2Id).localeCompare(String(b.row.team2Id));
                });

                for (const item of enriched) {
                    const r = item.row;
                    const candidates = item.candidates;
                    if (candidates.length === 0) {
                        // Sin candidatos: no asignamos horario (queda pendiente)
                        continue;
                    }

                    let assigned = false;
                    for (const start of candidates) {
                        const end = new Date(start.getTime() + slotMinutes * 60 * 1000);
                        const startMs = start.getTime();
                        const endMs = end.getTime();

                        if (!isTeamFree(r.team1Id, startMs, endMs)) continue;
                        if (!isTeamFree(r.team2Id, startMs, endMs)) continue;

                        for (let c = 0; c < courtsCount; c += 1) {
                            if (!isCourtFree(c, startMs, endMs)) continue;
                            r.court = String(c + 1);
                            r.scheduledAt = start;
                            book(c, r.team1Id, r.team2Id, start, end);
                            assigned = true;
                            break;
                        }
                        if (assigned) break;
                    }
                }
            } else if (startAt) {
                // Fallback: si no hay disponibilidades cargadas, mantenemos el scheduling secuencial
                rows.sort((a, b) => {
                    if (a.round !== b.round) return String(a.round).localeCompare(String(b.round));
                    if (String(a.team1Id) !== String(b.team1Id)) return String(a.team1Id).localeCompare(String(b.team1Id));
                    return String(a.team2Id).localeCompare(String(b.team2Id));
                });

                for (let idx = 0; idx < rows.length; idx += 1) {
                    const courtNumber = (idx % courtsCount) + 1;
                    const slotIndex = Math.floor(idx / courtsCount);
                    const when = computeScheduledAtWithDailyStart(startAt, slotIndex, slotMinutes, weekendEndDate);
                    if (when) {
                        rows[idx].court = String(courtNumber);
                        rows[idx].scheduledAt = when;
                    } else {
                        rows[idx].court = null;
                        rows[idx].scheduledAt = null;
                    }
                }
            }

            await Match.bulkCreate(rows, { transaction });
            return rows.length;
        });

        const unscheduledCount = await Match.count({
            where: {
                tournamentId,
                round: rounds,
                scheduledAt: null,
                ...whereCategory,
            },
        });

        const scheduledCount = Math.max(0, Number(createdCount) - Number(unscheduledCount));

        return res.status(201).json({
            createdCount,
            scheduledCount,
            unscheduledCount,
            courtsCount,
            slotMinutes,
            startAt: startAt ? startAt.toISOString() : null,
        });
    } catch (err) {
        if (err && err.status) {
            return res.status(err.status).json({ message: err.message });
        }
        return next(err);
    }
}

module.exports = { listGroups, generateGroups, scheduleGroupMatches };
