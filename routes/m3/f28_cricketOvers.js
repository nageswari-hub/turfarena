const express = require('express');
const Tournament = require('../../models/Tournament');

const router = express.Router();

function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

router.post('/:id/ball', async (req, res, next) => {
  try {
    const { innings = 'A', runs = 0, isWicket = false, isExtra = false } = req.body;
    if (!['A', 'B'].includes(innings)) {
      return res.status(400).json({ error: 'innings must be "A" or "B".' });
    }

    const runVal = Number(runs);
    if (!Number.isInteger(runVal) || runVal < 0 || runVal > 6) {
      return res.status(400).json({ error: 'runs must be an integer between 0 and 6.' });
    }

    const tournament = await Tournament.findOne({});
    const match = tournament?.matches.find((m) => m.id === req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found.' });
    if (match.status === 'completed') {
      return res.status(400).json({ error: 'Match is already completed.' });
    }

    const maxOvers = tournament.rulebook?.oversPerInnings || 6;
    const maxLegalBalls = maxOvers * 6;

    match.cricket = match.cricket || {
      inningsA: { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0' },
      inningsB: { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0' },
      balls: []
    };

    const inn = innings === 'A' ? match.cricket.inningsA : match.cricket.inningsB;
    if (!isExtra && inn.legalBalls >= maxLegalBalls) {
      return res.status(400).json({ error: `Maximum ${maxOvers} overs reached for innings ${innings}.` });
    }

    inn.runs += runVal;
    if (isWicket) inn.wickets += 1;
    if (!isExtra) inn.legalBalls += 1;
    inn.overs = formatOvers(inn.legalBalls);

    if (innings === 'A') match.scoreA = inn.runs;
    else match.scoreB = inn.runs;

    match.cricket.balls.push({
      innings,
      runs: runVal,
      isWicket: Boolean(isWicket),
      isExtra: Boolean(isExtra),
      overs: inn.overs,
      timestamp: new Date()
    });

    tournament.markModified('matches');
    await tournament.save();

    res.status(201).json({
      matchId: match.id,
      cricket: match.cricket,
      maxOvers
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
