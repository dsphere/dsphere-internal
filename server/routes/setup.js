// server/routes/setup.js
import express from 'express';
import crypto from 'crypto';
import pool from '../db.js';

const router = express.Router();

/**
 * GET /api/setup/status
 * Returns whether the system needs initialization
 */
router.get('/status', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT COUNT(*) as count FROM users');
    res.json({ needsInit: rows[0].count === 0 });
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_BAD_TABLE_ERROR') {
      return res.json({ needsInit: true });
    }
    res.status(500).json({ error: 'Failed to check initialization status' });
  }
});

/**
 * POST /api/setup/init
 * Creates the first admin user when system is uninitialized
 */
router.post('/init', async (req, res) => {
  const { email, password } = req.body;

  // Validate email
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, error: 'Invalid email format' });
  }

  // Validate password
  if (!password || password.length < 8) {
    return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
  }

  try {
    // Check if any users exist
    let userCount = 0;
    try {
      const [users] = await pool.query('SELECT COUNT(*) as count FROM users');
      userCount = users[0].count;
    } catch (err) {
      if (err.code !== 'ER_NO_SUCH_TABLE' && err.code !== 'ER_BAD_TABLE_ERROR') {
        throw err;
      }
      // Table doesn't exist, userCount stays 0
    }
    if (userCount > 0) {
      return res.status(409).json({ success: false, error: 'System already initialized' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const salt = crypto.randomBytes(8).toString('hex');
    const passwordHash = crypto
      .createHash('sha256')
      .update(password + salt)
      .digest('hex');

    // Insert into users table
    await pool.query(
      `INSERT INTO users (name, email, password_hash, salt, role_ids, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [normalizedEmail, normalizedEmail, passwordHash, salt, JSON.stringify([])]
    );

    // Also insert into user_global_credentials for unified auth
    await pool.query(
      `INSERT INTO user_global_credentials (email, password_hash, salt, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      [normalizedEmail, passwordHash, salt]
    );

    // Also create operation_platform_users for admin login
    try {
      const [keyRows] = await pool.query(
        "SELECT value FROM operation_platform_config WHERE key_name = 'email_aes_key' LIMIT 1"
      );
      if (keyRows.length > 0) {
        const keyHex = keyRows[0].value;
        const iv = crypto.createHash('sha256').update(Buffer.from(keyHex, 'hex')).digest().subarray(0, 16);
        const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(keyHex, 'hex'), iv);
        const emailEncrypted = Buffer.concat([cipher.update(normalizedEmail, 'utf8'), cipher.final()]).toString('hex');

        await pool.query(
          `INSERT INTO operation_platform_users (email_encrypted, display_name, is_admin, status, password_hash, salt)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [emailEncrypted, normalizedEmail.split('@')[0], 1, 'active', passwordHash, salt]
        );
      }
    } catch (err) {
      // If operation_platform tables don't exist yet, skip this
      if (err.code !== 'ER_NO_SUCH_TABLE' && err.code !== 'ER_BAD_TABLE_ERROR') {
        console.warn('[Setup] Warning: could not create operation_platform_users:', err.message);
      }
    }

    res.json({ success: true, message: 'Admin account created successfully' });
  } catch (error) {
    console.error('[Setup] Error initializing:', error);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

export default router;