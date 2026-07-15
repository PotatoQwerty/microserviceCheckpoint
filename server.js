import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static assets from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Expose core classes to frontend
app.use('/core', express.static(path.join(__dirname, 'src', 'core')));

// Fallback to index.html for single-page style navigation
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`Distributed KV Store Simulator listening on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your web browser`);
  console.log(`==================================================`);
});
