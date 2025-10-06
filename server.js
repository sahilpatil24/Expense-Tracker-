require("dotenv").config();
const express = require("express");
const path = require("path");
const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");
const session = require("express-session");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to check if user is logged in
function isAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    next();
  } else {
    res.status(401).json({ error: "Unauthorized" });
  }
}

// DB pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASS || "",
  database: process.env.DB_NAME || "expense_tracker",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "keyboard cat",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 }, // 1 day
  })
);

// Serve frontend
app.use(express.static(path.join(__dirname, "public")));

// Helper middleware
function requireAuth(req, res, next) {
  if (req.session && req.session.user && req.session.user.id) return next();
  return res.status(401).json({ error: "Unauthorized" });
}

// Auth routes
app.post("/api/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: "Missing fields" });
    const [rows] = await pool.execute("SELECT id FROM users WHERE email = ?", [
      email,
    ]);
    if (rows.length)
      return res.status(400).json({ error: "Email already registered" });
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      [name, email, hash]
    );
    req.session.user = { id: result.insertId, name, email };
    res.json({ success: true, user: req.session.user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: "Missing fields" });
    const [rows] = await pool.execute(
      "SELECT id, name, email, password_hash FROM users WHERE email = ?",
      [email]
    );
    if (!rows.length)
      return res.status(400).json({ error: "Invalid credentials" });
    const user = rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(400).json({ error: "Invalid credentials" });
    req.session.user = { id: user.id, name: user.name, email: user.email };
    res.json({ success: true, user: req.session.user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Could not log out" });
    res.json({ success: true });
  });
});

app.get("/api/me", (req, res) => {
  if (req.session && req.session.user)
    return res.json({ user: req.session.user });
  return res.status(401).json({ error: "Unauthorized" });
});

// Categories
app.get("/api/categories", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const [rows] = await pool.execute(
      `SELECT * FROM categories WHERE user_id IS NULL OR user_id = ? ORDER BY type, name`,
      [userId]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/categories", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { name, type } = req.body;
    if (!name || !type)
      return res.status(400).json({ error: "Missing fields" });
    const [result] = await pool.execute(
      "INSERT INTO categories (user_id, name, type) VALUES (?, ?, ?)",
      [userId, name, type]
    );
    res.json({ success: true, id: result.insertId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Transactions
app.get("/api/transactions", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const [rows] = await pool.execute(
      `SELECT t.*, c.name as category_name FROM transactions t LEFT JOIN categories c ON t.category_id = c.id WHERE t.user_id = ? ORDER BY t.date DESC, t.created_at DESC LIMIT 1000`,
      [userId]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/transactions", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { type, category_id, amount, date, note } = req.body;
    if (!type || !amount || !date)
      return res.status(400).json({ error: "Missing fields" });
    const [result] = await pool.execute(
      "INSERT INTO transactions (user_id, type, category_id, amount, date, note) VALUES (?, ?, ?, ?, ?, ?)",
      [userId, type, category_id || null, amount, date, note || null]
    );
    res.json({ success: true, id: result.insertId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.put("/api/transactions/:id", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const id = req.params.id;
    const { type, category_id, amount, date, note } = req.body;
    await pool.execute(
      "UPDATE transactions SET type = ?, category_id = ?, amount = ?, date = ?, note = ? WHERE id = ? AND user_id = ?",
      [type, category_id || null, amount, date, note || null, id, userId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.delete("/api/transactions/:id", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const id = req.params.id;
    await pool.execute(
      "DELETE FROM transactions WHERE id = ? AND user_id = ?",
      [id, userId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Summary
app.get("/api/summary", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { start, end } = req.query;
    const s = start || "1970-01-01";
    const e = end || "9999-12-31";
    const [rows] = await pool.execute(
      `SELECT
         SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS total_income,
         SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS total_expense
       FROM transactions
       WHERE user_id = ? AND date BETWEEN ? AND ?`,
      [userId, s, e]
    );
    const totals = rows[0] || { total_income: 0, total_expense: 0 };
    totals.balance = (
      parseFloat(totals.total_income || 0) -
      parseFloat(totals.total_expense || 0)
    ).toFixed(2);
    res.json(totals);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// Add or update budget for current month
app.post("/api/budget", isAuthenticated, async (req, res) => {
  const { amount } = req.body;
  const month = new Date().toISOString().slice(0, 7); // YYYY-MM
  const userId = req.session.user.id;

  try {
    // Check if budget exists
    const [existing] = await pool.execute(
      "SELECT * FROM budgets WHERE user_id=? AND month=?",
      [userId, month]
    );

    if (existing.length > 0) {
      // Update
      await pool.execute("UPDATE budgets SET amount=? WHERE id=?", [
        amount,
        existing[0].id,
      ]);
    } else {
      // Insert new
      await pool.execute(
        "INSERT INTO budgets (user_id, month, amount) VALUES (?, ?, ?)",
        [userId, month, amount]
      );
    }

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error" });
  }
});

// Get budget & alert info
app.get("/api/budget", isAuthenticated, async (req, res) => {
  const month = new Date().toISOString().slice(0, 7);
  const userId = req.session.user.id;

  try {
    const [budget] = await pool.execute(
      "SELECT * FROM budgets WHERE user_id=? AND month=?",
      [userId, month]
    );
    const [tx] = await pool.execute(
      "SELECT SUM(amount) AS total FROM transactions WHERE user_id=? AND type='expense' AND DATE_FORMAT(date, '%Y-%m')=?",
      [userId, month]
    );

    const totalSpent = tx[0].total || 0;
    res.json({ budget: budget[0]?.amount || 0, spent: totalSpent });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error" });
  }
});

// fallback to index.html for SPA-like behavior
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
