require('dotenv').config();

const { assignTeamsToGroupsByAvailability } = require('../src/services/tournamentLogic');

const teams = [
    { id: 1, name: 'Vie-1' },
    { id: 2, name: 'Vie-2' },
    { id: 3, name: 'Sab-1' },
    { id: 4, name: 'Sab-2' },
];

const availabilityByTeamId = new Map([
    [1, [{ day: 'Vie', start: '18:00', end: '22:00' }]],
    [2, [{ day: 'viernes', start: '18:00', end: '22:00' }]],
    [3, [{ day: 'Sáb', start: '18:00', end: '22:00' }]],
    [4, [{ day: 'Sabado', start: '18:00', end: '22:00' }]],
]);

for (let k = 0; k < 8; k += 1) {
    const groups = assignTeamsToGroupsByAvailability(teams, 2, availabilityByTeamId);
    const a = groups[0].teams.map((t) => t.name).join(', ');
    const b = groups[1].teams.map((t) => t.name).join(', ');
    // eslint-disable-next-line no-console
    console.log(`Run ${k + 1}: A=[${a}] | B=[${b}]`);
}

// Caso 2: mismo día, horas incompatibles
// Esperado: separe 18-22 de 10-12 cuando haya 2 grupos.
const teams2 = [
    { id: 10, name: 'Vie-noche-1' },
    { id: 11, name: 'Vie-noche-2' },
    { id: 12, name: 'Vie-manana-1' },
    { id: 13, name: 'Vie-manana-2' },
];

const availability2 = new Map([
    [10, [{ day: 'vie', start: '18:00', end: '22:00' }]],
    [11, [{ day: 'viernes', start: '19:00', end: '21:00' }]],
    [12, [{ day: 'fri', start: '10:00', end: '12:00' }]],
    [13, [{ day: 'Vie.', start: '09:00', end: '11:00' }]],
]);

// eslint-disable-next-line no-console
console.log('\n--- Caso 2 (mismo día, horas distintas) ---');
for (let k = 0; k < 8; k += 1) {
    const groups = assignTeamsToGroupsByAvailability(teams2, 2, availability2);
    const a = groups[0].teams.map((t) => t.name).join(', ');
    const b = groups[1].teams.map((t) => t.name).join(', ');
    // eslint-disable-next-line no-console
    console.log(`Run ${k + 1}: A=[${a}] | B=[${b}]`);
}
