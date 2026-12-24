const { updateRiderLocation } = require("../services/riderLocationService");

const updateLocation = async (req, res, next) => {
  try {
    const riderId = req.user.id;
    const { lat, lng } = req.body;

    const location = await updateRiderLocation(riderId, lat, lng);

    return res.status(200).json({
      status: "success",
      message: "Rider location updated successfully",
      data: location,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  updateLocation,
};
