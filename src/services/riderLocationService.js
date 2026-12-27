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

  return { riderId, latitude: lat, longitude: lng };
};

const getRiderLocation = async (riderId) => {
  const result = await redisClient.geoPos(RIDER_LOCATIONS_KEY, riderId);

  if (!result || !result[0]) return null;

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

  return Number(heartbeat) === 1;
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

  console.log("[DISPATCH DEBUG] Nearby GEO riders:", nearbyRiders);

  if (nearbyRiders.length === 0) {
    console.log("[DISPATCH DEBUG] No riders found in Redis GEO");
    return [];
  }

  const riderIds = nearbyRiders.map((rider) => rider.member);

  const result = await pool.query(
    `SELECT user_id, capacity, active_orders
     FROM riders
     WHERE user_id = ANY($1::uuid[])
       AND active_orders < capacity`,
    [riderIds],
  );

  console.log("[DISPATCH DEBUG] Rider capacity records:", result.rows);

  const availableIds = new Set(result.rows.map((rider) => rider.user_id));

  const eligible = nearbyRiders.filter((rider) =>
    availableIds.has(rider.member),
  );

  if (eligible.length === 0) {
    console.log("[DISPATCH DEBUG] No riders passed capacity check");
    return [];
  }

  const pipeline = redisClient.multi();

  for (const rider of eligible) {
    pipeline.exists(`${RIDER_HEARTBEAT_PREFIX}${rider.member}`);
  }

  const heartbeatResults = await pipeline.execAsPipeline();

  console.log("[DISPATCH DEBUG] Heartbeat results:", heartbeatResults);

  const available = eligible.filter(
    (_, index) => Number(heartbeatResults[index]) === 1,
  );

  console.log("[DISPATCH DEBUG] FINAL AVAILABLE RIDERS:", available);

  return available;
};

module.exports = {
  updateRiderLocation,
  getRiderLocation,
  isRiderOnline,
  findNearbyRiders,
  findAvailableNearbyRiders,
};
