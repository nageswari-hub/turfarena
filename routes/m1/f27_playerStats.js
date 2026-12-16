// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const User = require('../../models/User');

const types = new Map([
  ['goal', 'goals'], ['penalty goal', 'goals'],
  ['yellow card', 'yellowCards'], ['red card', 'redCards'],
  ['mvp highlight', 'mvpAwards'], ['mvp', 'mvpAwards']
]);
const normalize = value => String(value || '').trim().toLowerCase();
const isId = value => /^[a-f\d]{24}$/i.test(value);
const emptyStats = () => ({ goals: 0, yellowCards: 0, redCards: 0, mvpAwards: 0 });

async function aggregateStats(events, currentId) {
  const labels = [...new Set(events.map(e => e.player))];
  const users = labels.length ? await User.find({ $or: [
    { _id: { $in: labels.filter(isId) } },
    { name: { $in: labels.filter(label => !isId(label)) } }
  ] }).collation({ locale: 'en', strength: 2 }).select('name').lean() : [];
  const byId = new Map();
  const byName = new Map();
  for (const user of users) {
    byId.set(String(user._id), user);
    const name = normalize(user.name);
    // Never attribute an ambiguous free-text name to a particular account.
    byName.set(name, byName.has(name) ? null : user);
  }

  const players = new Map();
  for (const { player, team, stat } of events) {
    const label = normalize(player);
    const user = isId(player) ? byId.get(label) : byName.get(label);
    const key = user ? String(user._id) : JSON.stringify([label, normalize(team)]);
    if (!players.has(key)) {
      players.set(key, {
        playerName: user?.name || player, teams: new Set(), stats: emptyStats(),
        isMe: key === String(currentId)
      });
    }
    const row = players.get(key);
    row.stats[stat]++;
    if (team) row.teams.add(team);
  }
  const leaderboard = [...players.values()]
    .filter(row => row.stats.goals > 0)
    .sort((a, b) => b.stats.goals - a.stats.goals || a.playerName.localeCompare(b.playerName) ||
      [...a.teams].join().localeCompare([...b.teams].join()))
    .map((row, index) => ({
      rank: index + 1, playerName: row.playerName, team: [...row.teams].join(', '),
      goals: row.stats.goals, isMe: row.isMe
    }));
  return {
    stats: players.get(String(currentId))?.stats || emptyStats(),
    leaderboard: leaderboard.slice(0, 10),
    myPosition: leaderboard.find(row => row.isMe) || null
  };
}

router.get('/stats', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  let Tournament;
  try {
    Tournament = require('../../models/Tournament');
  } catch (err) {
    if (err instanceof SyntaxError || err.code === 'MODULE_NOT_FOUND') {
      return res.status(503).json({ error: 'Match events are unavailable. Career statistics could not be loaded.' });
    }
    return next(err);
  }
  try {
    const tournaments = await Tournament.find({ 'matches.events.0': { $exists: true } })
      .select('matches.events.type matches.events.team matches.events.playerId matches.events.deleted')
      .lean();
    const events = [];
    for (const tournament of tournaments) {
      for (const match of tournament.matches || []) {
        let award;
        for (const event of match.events || []) {
          if (event.deleted) continue;
          const stat = types.get(normalize(event.type).replace(/[_-]+/g, ' '));
          const player = String(event.playerId || '').trim();
          if (!stat || !player) continue;
          const record = { player, team: String(event.team || '').trim(), stat };
          // The MVP selector appends a highlight on each award revision.
          if (stat === 'mvpAwards') award = record;
          else events.push(record);
        }
        if (award) events.push(award);
      }
    }
    res.json(await aggregateStats(events, req.user._id));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
