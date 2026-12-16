// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');

router.get('/matches/live', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  let Tournament;
  try {
    Tournament = require('../../models/Tournament');
  } catch (err) {
    if (err instanceof SyntaxError || err.code === 'MODULE_NOT_FOUND') {
      return res.status(503).json({ error: 'The live match service is unavailable.' });
    }
    return next(err);
  }

  try {
    const tournaments = await Tournament.find({ 'matches.status': 'live' })
      .select('id name sport matches.id matches.roundLabel matches.teamA matches.teamB ' +
        'matches.scoreA matches.scoreB matches.status matches.events.minute matches.events.team ' +
        'matches.events.type matches.events.detail matches.events.timestamp matches.events.deleted')
      .sort({ date: 1, id: 1 }).lean();
    const matches = [];
    for (const tournament of tournaments) {
      for (const match of tournament.matches) {
        if (match.status !== 'live') continue;
        const events = (match.events || [])
          .filter(event => !event.deleted)
          .map(({ minute, team, type, detail, timestamp }) => ({
            minute, team, type, detail, timestamp: timestamp ?? null
          }))
          .sort((a, b) => a.minute - b.minute ||
            new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
        matches.push({
          id: match.id, tournamentId: tournament.id, tournamentName: tournament.name,
          sport: tournament.sport, roundLabel: match.roundLabel, status: match.status,
          teamA: match.teamA, teamB: match.teamB, scoreA: match.scoreA, scoreB: match.scoreB, events
        });
      }
    }
    res.json({ matches });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
