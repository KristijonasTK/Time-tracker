import express from 'express';
import { createServer as createViteServer } from 'vite';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dbDir = path.join(__dirname, 'data');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(path.join(dbDir, 'time_tracker.db'));

// Initialize database schema
db.exec(`
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    time_index INTEGER NOT NULL,
    category TEXT NOT NULL,
    sub_category TEXT,
    UNIQUE(date, time_index)
  );
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get('/api/entries', (req, res) => {
    const { date } = req.query;
    if (!date) {
      return res.status(400).json({ error: 'Date is required' });
    }
    
    try {
      const stmt = db.prepare('SELECT * FROM entries WHERE date = ?');
      const entries = stmt.all(date);
      res.json(entries);
    } catch (error) {
      console.error('Error fetching entries:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/entries', (req, res) => {
    const { date, entries } = req.body;
    if (!date || !Array.isArray(entries)) {
      return res.status(400).json({ error: 'Invalid payload' });
    }

    try {
      const insert = db.prepare(`
        INSERT INTO entries (date, time_index, category, sub_category) 
        VALUES (@date, @time_index, @category, @sub_category)
      `);

      const deleteStmt = db.prepare(`
        DELETE FROM entries WHERE date = ?
      `);

      const transaction = db.transaction((date, entries) => {
        deleteStmt.run(date);
        for (const entry of entries) {
          if (entry.category !== null && entry.category !== undefined) {
            insert.run({
              date,
              time_index: entry.time_index,
              category: entry.category,
              sub_category: entry.sub_category || null
            });
          }
        }
      });

      transaction(date, entries);
      res.json({ success: true });
    } catch (error) {
      console.error('Error saving entries:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
