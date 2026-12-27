const { getOrderSupportData } = require("../services/supportService");

const askSupport = async (req, res, next) => {
  try {
    const { order_id, question } = req.body;
    const customerId = req.user.id;

    const data = await getOrderSupportData(order_id, customerId);

    if (!data) {
      return res.status(404).json({
        status: "error",
        message: "Order not found",
        errors: [],
      });
    }

    const { order, history, rider } = data;
    const normalizedQuestion = question.toLowerCase();

    let answer;
    let intent;

    if (
      normalizedQuestion.includes("where") ||
      normalizedQuestion.includes("track") ||
      normalizedQuestion.includes("location")
    ) {
      intent = "ORDER_TRACKING";

      if (order.status === "DELIVERED") {
        answer = "Your order has been delivered.";
      } else if (order.status === "CANCELLED") {
        answer = "Your order has been cancelled.";
      } else if (!order.rider_id) {
        answer = `Your order is currently ${order.status}. A rider has not been assigned yet.`;
      } else if (!rider.online || !rider.location) {
        answer = `Your order is ${order.status}. Your assigned rider's latest location is currently unavailable.`;
      } else {
        answer = `Your order is ${order.status}. Your assigned rider is online. Current coordinates: latitude ${rider.location.latitude}, longitude ${rider.location.longitude}.`;
      }
    } else if (
      normalizedQuestion.includes("late") ||
      normalizedQuestion.includes("delay") ||
      normalizedQuestion.includes("why")
    ) {
      intent = "ORDER_DELAY";

      const ageMinutes = Math.floor(
        (Date.now() - new Date(order.created_at).getTime()) / 60000,
      );

      const latestEvent = history[history.length - 1];

      if (order.status === "DELIVERED") {
        answer = "Your order has already been delivered.";
      } else if (order.status === "CANCELLED") {
        answer = "Your order was cancelled.";
      } else if (order.status === "READY" && !order.rider_id) {
        answer = `Your order is ready but no rider has been assigned. The order was created ${ageMinutes} minutes ago.`;
      } else if (["PLACED", "ACCEPTED"].includes(order.status)) {
        answer = `Your order is currently ${order.status}. It has been open for ${ageMinutes} minutes. The available order history does not confirm a specific cause of delay.`;
      } else if (order.status === "PICKED_UP") {
        answer = `Your order has been picked up by the rider. It has been open for ${ageMinutes} minutes. A specific cause of delay cannot be confirmed from the available data.`;
      } else {
        answer = `Your order is ${order.status}. No confirmed delay reason is available.`;
      }

      if (latestEvent) {
        answer += ` Latest recorded status event: ${latestEvent.status}.`;
      }
    } else {
      return res.status(400).json({
        status: "error",
        message: "Please ask about your order location or delay.",
        errors: [],
      });
    }

    return res.status(200).json({
      status: "success",
      data: {
        intent,
        answer,
        order: {
          id: order.id,
          status: order.status,
          total: order.total,
          created_at: order.created_at,
        },
        tool_calls: ["getOrderDetails", "getOrderHistory", "getRiderDetails"],
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  askSupport,
};
