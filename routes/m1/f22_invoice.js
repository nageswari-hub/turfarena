// Mounted at /api/m1 alongside the other M1 routers.
const router = require('express').Router();
const { authMiddleware } = require('../../middleware/auth');
const Booking = require('../../models/Booking');
const Turf = require('../../models/Turf');
const WalletTransaction = require('../../models/m1/WalletTransaction');
const { quoteSlots } = require('../../utils/slotPricing');

const fields = 'id bookingRef turfId date hour teamName amount paymentMode status paymentRef ' +
  'paymentTransactions teammates refundAmount refundNote createdAt isPeak';

function unavailable(message) {
  throw Object.assign(new Error(message), { status: 409 });
}

function paise(amount) {
  const value = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(value)) {
    unavailable('Invalid payment amount. Receipt unavailable.');
  }
  return value;
}

function breakdown(booking, turf) {
  // Rates can change after checkout. Never force today's rates onto an older charge.
  const missing = { basePrice: null, peakSurcharge: null, taxPercent: null, taxAmount: null };
  if (!turf || (turf.updatedAt && booking.createdAt && turf.updatedAt > booking.createdAt)) return missing;
  const quote = quoteSlots(turf, [booking.hour]);
  if (quote.totalPayable !== booking.amount || quote.items[0].isPeak !== booking.isPeak) return missing;
  return {
    basePrice: quote.baseAmount, peakSurcharge: quote.peakSurcharge,
    taxPercent: quote.taxPercent, taxAmount: quote.tax
  };
}

async function receipt(booking, userId) {
  const bookingRef = booking.bookingRef || booking.id;
  const charge = paise(booking.amount);
  const refund = paise(booking.refundAmount ?? 0);
  const shares = (booking.teammates || []).map(t => ({
    name: t.name, amount: paise(t.amount) / 100, paid: t.paid === true
  }));
  const paidShares = shares.filter(t => t.paid).reduce((sum, t) => sum + paise(t.amount), 0);
  const payments = (booking.paymentTransactions || []).filter(tx => tx.status === 'success');
  const references = new Set(payments.map(tx => tx.transactionRef));
  if (references.size !== payments.length) unavailable('Duplicate payment references. Receipt unavailable.');
  const recorded = payments.reduce((sum, tx) => sum + paise(tx.amount), 0);
  // Split contributions update both the share list and payment history.
  // The initial captain share can precede the transaction history.
  let paid = paidShares || recorded;
  if (recorded && paidShares && recorded !== paidShares) {
    const captain = booking.paymentMode === 'split' && shares[0]?.paid ? paise(shares[0].amount) : 0;
    if (recorded + captain !== paidShares) unavailable('Payment and share totals disagree.');
  }
  let paymentDate = payments.map(tx => tx.createdAt).filter(Boolean).sort((a, b) => b - a)[0] || null;
  let method = booking.paymentMode;

  if (booking.paymentMode === 'full') {
    // One payment reference and one wallet debit cover the entire checkout.
    const group = booking.bookingRef
      ? await Booking.find({ playerId: userId, bookingRef }).select('amount paymentRef').lean()
      : [booking];
    const reference = group.find(row => row.paymentRef)?.paymentRef;
    if (reference?.startsWith('wallet-')) {
      const debits = await WalletTransaction.find({
        userId, bookingId: bookingRef, type: 'debit'
      }).select('amount timestamp').limit(2).lean();
      const groupCharge = group.reduce((sum, row) => sum + paise(row.amount), 0);
      if (debits.length !== 1 || paise(debits[0].amount) !== groupCharge) {
        unavailable('The wallet debit could not be reconciled with this booking.');
      }
      method = 'wallet';
      paymentDate = debits[0].timestamp || null;
      paid = charge;
    } else if (reference && !paid) {
      paid = charge;
    }
  }
  if (!paid || paid > charge || refund > paid || (booking.status === 'confirmed' && paid !== charge)) {
    unavailable('Stored payments and refunds do not reconcile for this booking.');
  }
  const turf = await Turf.findOne({ id: booking.turfId }).lean();
  return {
    invoiceRef: 'INV-' + booking.id, bookingRef, bookingId: booking.id,
    turfName: turf?.name || booking.turfId, teamName: booking.teamName,
    date: booking.date, hour: booking.hour, status: booking.status,
    paymentDate, paymentMethod: method, currency: 'INR',
    ...breakdown(booking, turf),
    // The pricing model records a generic tax, not a GST designation.
    gst: null, platformFees: null, discounts: null,
    bookingAmount: charge / 100, totalPaid: paid / 100,
    refundAmount: refund / 100, refundNote: booking.refundNote || '',
    netPaid: (paid - refund) / 100,
    shares: booking.paymentMode === 'split' ? shares : []
  };
}

router.get('/invoices', authMiddleware, async (req, res, next) => {
  try {
    const rows = await Booking.find({
      playerId: req.user._id,
      $or: [
        { teammates: { $elemMatch: { paid: true, amount: { $gt: 0 } } } },
        { paymentTransactions: { $elemMatch: { status: 'success', amount: { $gt: 0 } } } },
        { paymentRef: { $type: 'string', $ne: '' } }
      ]
    }).select('id bookingRef turfId date hour -_id').sort({ createdAt: -1, _id: -1 }).lean();
    const ids = [...new Set(rows.map(b => b.turfId))];
    const turfs = ids.length ? await Turf.find({ id: { $in: ids } }, 'id name').lean() : [];
    const names = new Map(turfs.map(t => [t.id, t.name]));
    res.set('Cache-Control', 'private, no-store').json({
      bookings: rows.map(b => ({ ...b, turfName: names.get(b.turfId) || b.turfId }))
    });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings/:id/invoice', authMiddleware, async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const { id } = req.params;
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(id)) return res.status(400).json({ error: 'Invalid booking ID.' });
  try {
    const booking = await Booking.findOne({ id, playerId: req.user._id }).select(fields).lean();
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    res.json(await receipt(booking, req.user._id));
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ error: err.message });
    next(err);
  }
});

module.exports = router;
