const express = require('express');
const mongoose = require('mongoose');
const Tournament = require('../../models/Tournament');

const router = express.Router();

function computeFinanceSummary(tournament) {
  const registrations = tournament?.registeredTeams || [];
  const entryFee = Number(tournament?.finance?.entryFee ?? 1000);
  const prizePool = Number(tournament?.finance?.prizePool ?? 0);

  const approvedTeams = registrations.filter((t) => t.status === 'approved');
  const paidApprovedTeams = approvedTeams.filter((t) => Boolean(t.paidEntry));
  const pendingPayments = registrations.filter((t) => t.status !== 'rejected' && !t.paidEntry).length;

  const collectedFees = paidApprovedTeams.length * entryFee;
  const remainingAfterPrizePool = collectedFees - prizePool;

  return {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    entryFee,
    prizePool,
    collectedFees,
    remainingAfterPrizePool,
    totalRegisteredTeams: registrations.length,
    approvedTeamsCount: approvedTeams.length,
    paidTeamsCount: paidApprovedTeams.length,
    pendingPaymentsCount: pendingPayments
  };
}

router.get('/', async (req, res, next) => {
  try {
    const { tournamentId } = req.query;
    let tournament = null;

    if (tournamentId) {
      if (mongoose.Types.ObjectId.isValid(tournamentId)) {
        tournament = await Tournament.findById(tournamentId).lean();
      }
      if (!tournament) {
        tournament = await Tournament.findOne({ id: String(tournamentId) }).lean();
      }
      if (!tournament) {
        return res.status(404).json({ error: 'Tournament not found.' });
      }
    } else {
      tournament = await Tournament.findOne({}).lean();
    }

    if (!tournament) {
      return res.json({
        tournamentId: null,
        entryFee: 1000,
        prizePool: 0,
        collectedFees: 0,
        remainingAfterPrizePool: 0,
        totalRegisteredTeams: 0,
        approvedTeamsCount: 0,
        paidTeamsCount: 0,
        pendingPaymentsCount: 0
      });
    }

    res.json(computeFinanceSummary(tournament));
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const { prizePool, entryFee, tournamentId } = req.body;
    const poolVal = Number(prizePool);
    if (!Number.isFinite(poolVal) || poolVal < 0) {
      return res.status(400).json({ error: 'prizePool must be a non-negative number.' });
    }

    const feeVal = entryFee !== undefined ? Number(entryFee) : undefined;
    if (feeVal !== undefined && (!Number.isFinite(feeVal) || feeVal < 0)) {
      return res.status(400).json({ error: 'entryFee must be a non-negative number.' });
    }

    let tournament = null;
    if (tournamentId) {
      if (mongoose.Types.ObjectId.isValid(tournamentId)) {
        tournament = await Tournament.findById(tournamentId);
      }
      if (!tournament) {
        tournament = await Tournament.findOne({ id: String(tournamentId) });
      }
    } else {
      tournament = await Tournament.findOne({});
    }

    if (!tournament) {
      return res.status(404).json({ error: 'Tournament not found.' });
    }

    tournament.finance = {
      entryFee: feeVal !== undefined ? feeVal : Number(tournament.finance?.entryFee ?? 1000),
      prizePool: poolVal,
      updatedAt: new Date()
    };
    tournament.markModified('finance');
    await tournament.save();

    res.json(computeFinanceSummary(tournament.toObject()));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
