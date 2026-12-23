require("dotenv").config();

const pool = require("./database");
const bcrypt = require("bcryptjs");

const createTestRoles = async () => {
  try {
    const passwordHash = await bcrypt.hash("Test@12345", 12);

    const roles = [
      {
        name: "Test Restaurant",
        email: "restaurant@test.com",
        role: "restaurant",
      },
      {
        name: "Test Rider",
        email: "rider@test.com",
        role: "rider",
      },
      {
        name: "Test Admin",
        email: "admin@test.com",
        role: "admin",
      },
    ];

    for (const user of roles) {
      const result = await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (email)
                 DO UPDATE SET
                    name = EXCLUDED.name,
                    password_hash = EXCLUDED.password_hash,
                    role = EXCLUDED.role
                 RETURNING id, name, email, role`,
        [user.name, user.email, passwordHash, user.role],
      );

      // Create rider-specific record
      if (user.role === "rider") {
        await pool.query(
          `INSERT INTO riders (user_id, capacity)
                     VALUES ($1, 2)
                     ON CONFLICT (user_id) DO NOTHING`,
          [result.rows[0].id],
        );
      }

      console.log("Created:", result.rows[0]);
    }
  } catch (error) {
    console.error("Role setup failed:", error);
  } finally {
    await pool.end();
  }
};

createTestRoles();
