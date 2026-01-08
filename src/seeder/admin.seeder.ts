import { PostgresService } from "../db/postgres.service";
import * as argon2 from "argon2";

async function seedAdmin() {
  const db = new PostgresService();

  const adminEmail = "globe@hostupto.com";
  const adminFullName = "Admin";
  const adminPassword = "eurohost@4488"; // Change as needed

  // Check if admin already exists
  const exists = await db.query(`SELECT id FROM users WHERE email=$1`, [
    adminEmail,
  ]);
  if (exists.rows.length > 0) {
    console.log("Admin already exists with email:", adminEmail);
    process.exit(0);
  }

  // Hash password with Argon2
  const hashedPassword = await argon2.hash(adminPassword, {
    type: argon2.argon2id,
    memoryCost: 2048,
    timeCost: 1,
    parallelism: 1,
    hashLength: 32,
  });

  // Get role_id for admin
  const roleRes = await db.query(`SELECT id FROM roles WHERE name='admin'`);
  if (roleRes.rows.length === 0) throw new Error("Admin role not found");
  const roleId = roleRes.rows[0].id;

  // Insert admin
  const res = await db.query(
    `INSERT INTO users (full_name, email, password, role_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW())
     RETURNING id, full_name, email, role_id`,
    [adminFullName, adminEmail, hashedPassword, roleId]
  );

  console.log("✅ Admin user created with Argon2:", res.rows[0]);
  process.exit(0);
}

// Run the seeder
seedAdmin().catch((err) => {
  console.error("❌ Error seeding admin:", err);
  process.exit(1);
});
