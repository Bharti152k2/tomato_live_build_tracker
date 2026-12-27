const pool = require("../config/database");
const { getRiderLocation, isRiderOnline } = require("./riderLocationService");

// Tool 1: Retrieve the customer's real order information.
const getOrderDetails = async (orderId, customerId) => {
  const result = await pool.query(
    `SELECT
       o.id,
       o.customer_id,
       o.restaurant_id,
       o.rider_id,
       o.status,
       o.total,
       o.created_at,
       o.updated_at,
       restaurant.name AS restaurant_name,
       rider.name AS rider_name
     FROM orders o
     JOIN users restaurant ON restaurant.id = o.restaurant_id
     LEFT JOIN users rider ON rider.id = o.rider_id
     WHERE o.id = $1 AND o.customer_id = $2`,
    [orderId, customerId],
  );

  return result.rows[0] || null;
};

// Tool 2: Retrieve actual status history.
const getOrderHistory = async (orderId) => {
  const result = await pool.query(
    `SELECT status, created_at
     FROM order_events
     WHERE order_id = $1
     ORDER BY id ASC`,
    [orderId],
  );

  return result.rows;
};

// Tool 3: Retrieve the assigned rider's current location.
const getRiderDetails = async (riderId) => {
  if (!riderId) {
    return {
      online: false,
      location: null,
    };
  }

  const online = await isRiderOnline(riderId);

  if (!online) {
    return {
      online: false,
      location: null,
    };
  }

  const location = await getRiderLocation(riderId);

  return {
    online: Boolean(location),
    location,
  };
};

const getOrderSupportData = async (orderId, customerId) => {
  const order = await getOrderDetails(orderId, customerId);

  if (!order) {
    return null;
  }

  const history = await getOrderHistory(orderId);
  const rider = await getRiderDetails(order.rider_id);

  return {
    order,
    history,
    rider,
  };
};

module.exports = {
  getOrderSupportData,
};
