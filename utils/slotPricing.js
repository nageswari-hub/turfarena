function isPeakHour(turf, hour) {
  return hour >= Number(turf.peakStart) && hour <= Number(turf.peakEnd);
}

function getSlotPrice(turf, hour) {
  return isPeakHour(turf, hour) ? Number(turf.peakRate) : Number(turf.offPeakRate);
}

// Round each hourly charge in paise because each slot is booked separately.
function quoteSlots(turf, hours) {
  const base = Math.round(turf.offPeakRate * 100);
  const taxPercent = turf.taxPercent ?? null;
  let subtotal = 0;
  let taxes = 0;
  const items = hours.map(hour => {
    const rate = Math.round(getSlotPrice(turf, hour) * 100);
    const tax = taxPercent === null ? null : Math.round(rate * taxPercent / 100);
    subtotal += rate;
    taxes += tax ?? 0;
    return {
      hour, isPeak: isPeakHour(turf, hour), baseAmount: base / 100,
      peakSurcharge: (rate - base) / 100, tax: tax === null ? null : tax / 100,
      totalPayable: (rate + (tax ?? 0)) / 100
    };
  });
  return {
    currency: 'INR', turfId: turf.id, items, taxPercent,
    baseAmount: base * hours.length / 100,
    peakSurcharge: (subtotal - base * hours.length) / 100,
    tax: taxPercent === null ? null : taxes / 100,
    totalPayable: (subtotal + taxes) / 100
  };
}

module.exports = { isPeakHour, getSlotPrice, quoteSlots };
