const redisClient = require("../config/redis");

const RIDER_LOCATIONS_KEY = "riders:locations";
const RIDER_HEARTBEAT_PREFIX = "riders:heartbeat:";

const updateRiderLocation = async (riderId, lat, lng) => {
  await redisClient.geoAdd(RIDER_LOCATIONS_KEY, {
    longitude: lng,
    latitude: lat,
    member: riderId,
  });

  await redisClient.set(
    `${RIDER_HEARTBEAT_PREFIX}${riderId}`,
    Date.now().toString(),
    { EX: 60 },
  );

  return {
    riderId,
    latitude: lat,
    longitude: lng,
  };
};

const isRiderOnline = async (riderId) => {
  const heartbeat = await redisClient.exists(
    `${RIDER_HEARTBEAT_PREFIX}${riderId}`,
  );

  return heartbeat === 1;
};

module.exports = {
  updateRiderLocation,
  isRiderOnline,
};
