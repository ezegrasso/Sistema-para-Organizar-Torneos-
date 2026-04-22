const OrganizationModel = require('./Organization');
const UserModel = require('./User');
const TournamentModel = require('./Tournament');
const TeamModel = require('./Team');
const RegistrationModel = require('./Registration');
const GroupModel = require('./Group');
const GroupTeamModel = require('./GroupTeam');
const MatchModel = require('./Match');
const StandingModel = require('./Standing');

let models;

function initModels(sequelize) {
    const Organization = OrganizationModel(sequelize);
    const User = UserModel(sequelize);
    const Tournament = TournamentModel(sequelize);
    const Team = TeamModel(sequelize);
    const Registration = RegistrationModel(sequelize);
    const Group = GroupModel(sequelize);
    const GroupTeam = GroupTeamModel(sequelize);
    const Match = MatchModel(sequelize);
    const Standing = StandingModel(sequelize);

    Organization.hasMany(User, { foreignKey: 'organizationId' });
    User.belongsTo(Organization, { foreignKey: 'organizationId' });

    Organization.hasMany(Tournament, { foreignKey: 'organizationId' });
    Tournament.belongsTo(Organization, { foreignKey: 'organizationId' });

    Organization.hasMany(Team, { foreignKey: 'organizationId' });
    Team.belongsTo(Organization, { foreignKey: 'organizationId' });

    Tournament.hasMany(Registration, { foreignKey: 'tournamentId' });
    Registration.belongsTo(Tournament, { foreignKey: 'tournamentId' });

    Team.hasMany(Registration, { foreignKey: 'teamId' });
    Registration.belongsTo(Team, { foreignKey: 'teamId' });

    Tournament.hasMany(Group, { foreignKey: 'tournamentId' });
    Group.belongsTo(Tournament, { foreignKey: 'tournamentId' });

    Group.belongsToMany(Team, {
        through: GroupTeam,
        foreignKey: 'groupId',
        otherKey: 'teamId',
        as: 'teams',
    });

    Team.belongsToMany(Group, {
        through: GroupTeam,
        foreignKey: 'teamId',
        otherKey: 'groupId',
        as: 'groups',
    });

    Group.hasMany(Standing, { foreignKey: 'groupId' });
    Standing.belongsTo(Group, { foreignKey: 'groupId' });

    Team.hasMany(Standing, { foreignKey: 'teamId' });
    Standing.belongsTo(Team, { foreignKey: 'teamId' });

    Tournament.hasMany(Match, { foreignKey: 'tournamentId' });
    Match.belongsTo(Tournament, { foreignKey: 'tournamentId' });

    Match.belongsTo(Team, { as: 'team1', foreignKey: 'team1Id' });
    Match.belongsTo(Team, { as: 'team2', foreignKey: 'team2Id' });
    Match.belongsTo(Team, { as: 'winner', foreignKey: 'winnerId' });

    models = {
        Organization,
        User,
        Tournament,
        Team,
        Registration,
        Group,
        GroupTeam,
        Match,
        Standing,
    };

    return models;
}

function getModels() {
    if (!models) {
        throw new Error('Models no inicializados. Llamá initModels(sequelize) al iniciar.');
    }
    return models;
}

module.exports = { initModels, getModels };
