const pool = require("../config/database");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("crypto");

const createTestActors = async (req, res, next) => {
  const { riders, restaurants, customers, near, rider_capacity } = req.body;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = {
      riders: [],
      restaurants: [],
      customers: [],
    };

    const createActor = async (name, role, lat, lng) => {
      const email = `eval-${randomUUID()}@tomatolive.test`;
      const passwordHash = "EVAL_TEST_ACCOUNT";

      const userResult = await client.query(
        `INSERT INTO users
          (name, email, password_hash, role, lat, lng)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [name, email, passwordHash, role, lat, lng],
      );

      const user = userResult.rows[0];

      if (role === "rider") {
        await client.query(
          `INSERT INTO riders (user_id, capacity)
           VALUES ($1, $2)`,
          [user.id, rider_capacity],
        );
      }

      const token = jwt.sign(
        { userId: user.id, role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN },
      );

      return {
        id: user.id,
        token,
        ...(role === "rider" && { capacity: rider_capacity }),
      };
    };

    for (let i = 0; i < riders; i++) {
      result.riders.push(
        await createActor(`Eval Rider ${i + 1}`, "rider", near.lat, near.lng),
      );
    }

    for (let i = 0; i < restaurants; i++) {
      result.restaurants.push(
        await createActor(
          `Eval Restaurant ${i + 1}`,
          "restaurant",
          near.lat,
          near.lng,
        ),
      );
    }

    for (let i = 0; i < customers; i++) {
      result.customers.push(
        await createActor(
          `Eval Customer ${i + 1}`,
          "customer",
          near.lat,
          near.lng,
        ),
      );
    }

    await client.query("COMMIT");

    return res.status(201).json({
      status: "success",
      message: "Test actors created successfully",
      ...result,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
};

module.exports = { createTestActors };
