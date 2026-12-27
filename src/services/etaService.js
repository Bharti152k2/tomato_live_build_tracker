const EARTH_RADIUS_KM = 6371;

const AVERAGE_SPEED_KMPH = Number(
  process.env.AVERAGE_RIDER_SPEED_KMPH || 25,
);

const toRadians = (degrees) => (degrees * Math.PI) / 180;

const calculateDistanceKm = (lat1, lng1, lat2, lng2) => {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return EARTH_RADIUS_KM * 2 *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const calculateETA = (riderLat, riderLng, dropLat, dropLng) => {
  const rawDistance = calculateDistanceKm(
    riderLat,
    riderLng,
    dropLat,
    dropLng,
  );

  const distanceKm = Number(rawDistance.toFixed(2));

  const etaMinutes =
    distanceKm === 0
      ? 0
      : Math.ceil((distanceKm / AVERAGE_SPEED_KMPH) * 60);

  return {
    distanceKm,
    etaMinutes,
    averageSpeedKmph: AVERAGE_SPEED_KMPH,
    estimatedArrivalAt: new Date(
      Date.now() + etaMinutes * 60 * 1000,
    ).toISOString(),
  };
};

module.exports = {
  calculateDistanceKm,
  calculateETA,
};