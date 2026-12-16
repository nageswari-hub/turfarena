function isPeakHour(turf, hour) {
  return hour >= Number(turf.peakStart) && hour <= Number(turf.peakEnd);
}

function getSlotPrice(turf, hour) {
  return isPeakHour(turf, hour) ? Number(turf.peakRate) : Number(turf.offPeakRate);
}

module.exports = { isPeakHour, getSlotPrice };
