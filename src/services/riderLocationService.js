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

const isRiderOnline = async (riderId) => {
  const heartbeat = await redisClient.exists(
    `${RIDER_HEARTBEAT_PREFIX}${riderId}`,
  );

  return heartbeat === 1;
};
const findNearbyRiders = async (lat, lng, radiusKm = 5) => {
  const riders = await redisClient.geoSearchWith(
    RIDER_LOCATIONS_KEY,
    { longitude: lng, latitude: lat },
    { radius: radiusKm, unit: "km" },
    ["WITHDIST", "WITHCOORD"],
    { SORT: "ASC" },
  );

  return riders;
};
const findAvailableNearbyRiders = async (lat, lng, radiusKm = 5) => {
  // 1. Find nearby riders, nearest first.
  const nearbyRiders = await findNearbyRiders(lat, lng, radiusKm);

  if (nearbyRiders.length === 0) {
    return [];
  }

  // 2. Fetch capacity information in one PostgreSQL query.
  const riderIds = nearbyRiders.map((rider) => rider.member);

  const result = await pool.query(
    `SELECT user_id
     FROM riders
     WHERE user_id = ANY($1::uuid[])
       AND active_orders < capacity`,
    [riderIds],
  );

  const availableRiderIds = new Set(result.rows.map((rider) => rider.user_id));

  // 3. Keep only riders with available capacity.
  const capacityEligibleRiders = nearbyRiders.filter((rider) =>
    availableRiderIds.has(rider.member),
  );

  if (capacityEligibleRiders.length === 0) {
    return [];
  }

  // 4. Check all eligible riders' heartbeats in one pipeline.
  const heartbeatPipeline = redisClient.multi();

  for (const rider of capacityEligibleRiders) {
    heartbeatPipeline.exists(`${RIDER_HEARTBEAT_PREFIX}${rider.member}`);
  }

  const heartbeatResults = await heartbeatPipeline.execAsPipeline();

  // 5. Return online riders, preserving nearest-first order.
  return capacityEligibleRiders.filter(
    (_, index) => Number(heartbeatResults[index]) === 1,
  );
};
module.exports = {
  updateRiderLocation,
  isRiderOnline,
  findNearbyRiders,
  findAvailableNearbyRiders,
};
