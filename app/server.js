require('dotenv').config();
const express = require('express');
const multer = require('multer');
const mysql = require('mysql2/promise');
const path = require('path');
const crypto = require('crypto');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Credentials khud nahi dene: EC2 par IAM Role se automatically mil jate hain
const s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });
const BUCKET = process.env.S3_BUCKET;

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10
});

async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    type ENUM('lost','found') NOT NULL,
    title VARCHAR(120) NOT NULL,
    description TEXT,
    location VARCHAR(120),
    contact VARCHAR(120),
    image_key VARCHAR(255),
    status ENUM('open','resolved') DEFAULT 'open',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
}

async function withUrl(row) {
  let image_url = null;
  if (row.image_key) {
    image_url = await getSignedUrl(
      s3, new GetObjectCommand({ Bucket: BUCKET, Key: row.image_key }), { expiresIn: 3600 }
    );
  }
  return { ...row, image_url };
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Load Balancer is endpoint ko health check ke liye use karega
app.get('/health', (req, res) => res.status(200).send('OK'));

// Kaun sa server request handle kar raha hai (demo mein load balancing dikhane ke liye)
app.get('/api/whoami', (req, res) => res.json({ host: require('os').hostname() }));

app.get('/api/items', async (req, res) => {
  try {
    const { type, q } = req.query;
    let sql = 'SELECT * FROM items WHERE status = ?';
    const params = ['open'];
    if (type === 'lost' || type === 'found') { sql += ' AND type = ?'; params.push(type); }
    if (q) { sql += ' AND (title LIKE ? OR description LIKE ? OR location LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    sql += ' ORDER BY created_at DESC LIMIT 100';
    const [rows] = await pool.query(sql, params);
    res.json(await Promise.all(rows.map(withUrl)));
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/items', upload.single('image'), async (req, res) => {
  try {
    const { type, title, description, location, contact } = req.body;
    if (!['lost', 'found'].includes(type) || !title) return res.status(400).json({ error: 'type aur title zaruri hai' });

    let key = null;
    if (req.file) {
      if (!req.file.mimetype.startsWith('image/')) return res.status(400).json({ error: 'Sirf image allowed hai' });
      key = `uploads/${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(req.file.originalname)}`;
      await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: req.file.buffer, ContentType: req.file.mimetype }));
    }
    const [r] = await pool.query(
      'INSERT INTO items (type, title, description, location, contact, image_key) VALUES (?,?,?,?,?,?)',
      [type, title, description || '', location || '', contact || '', key]
    );
    res.status(201).json({ id: r.insertId });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.patch('/api/items/:id/resolve', async (req, res) => {
  try {
    await pool.query("UPDATE items SET status = 'resolved' WHERE id = ?", [req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

const PORT = process.env.PORT || 3000;
initDb()
  .then(() => app.listen(PORT, () => console.log('Running on port ' + PORT)))
  .catch(err => { console.error('DB connect failed:', err.message); process.exit(1); });
