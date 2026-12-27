const redisClient = require("../config/redis");
const pool = require("../config/database");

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

const getRiderLocation = async (riderId) => {
  const result = await redisClient.geoPos(RIDER_LOCATIONS_KEY, riderId);

  if (!result || !result[0]) {
    return null;
  }

  return {
    riderId,
    longitude: Number(result[0].longitude),
    latitude: Number(result[0].latitude),
  };
};

const isRiderOnline = async (riderId) => {
  const heartbeat = await redisClient.exists(
    `${RIDER_HEARTBEAT_PREFIX}${riderId}`,
  );

  return heartbeat === 1;
};

const findNearbyRiders = async (lat, lng, radiusKm = 5) => {
  return redisClient.geoSearchWith(
    RIDER_LOCATIONS_KEY,
    { longitude: lng, latitude: lat },
    { radius: radiusKm, unit: "km" },
    ["WITHDIST", "WITHCOORD"],
    { SORT: "ASC" },
  );
};

const findAvailableNearbyRiders = async (lat, lng, radiusKm = 5) => {
  const nearbyRiders = await findNearbyRiders(lat, lng, radiusKm);

  if (nearbyRiders.length === 0) return [];

  const riderIds = nearbyRiders.map((rider) => rider.member);

  const result = await pool.query(
    `SELECT user_id
     FROM riders
     WHERE user_id = ANY($1::uuid[])
       AND active_orders < capacity`,
    [riderIds],
  );

  const availableRiderIds = new Set(result.rows.map((rider) => rider.user_id));

  const capacityEligibleRiders = nearbyRiders.filter((rider) =>
    availableRiderIds.has(rider.member),
  );

  if (capacityEligibleRiders.length === 0) return [];

  const heartbeatPipeline = redisClient.multi();

  for (const rider of capacityEligibleRiders) {
    heartbeatPipeline.exists(`${RIDER_HEARTBEAT_PREFIX}${rider.member}`);
  }

  const heartbeatResults = await heartbeatPipeline.execAsPipeline();

  return capacityEligibleRiders.filter(
    (_, index) => Number(heartbeatResults[index]) === 1,
  );
};

module.exports = {
  updateRiderLocation,
  getRiderLocation,
  isRiderOnline,
  findNearbyRiders,
  findAvailableNearbyRiders,
};
