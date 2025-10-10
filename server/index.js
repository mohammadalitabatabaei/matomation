import express from 'express';
import cors from 'cors';
import getPort from 'get-port';


const app = express();
app.use(cors());
app.use(express.json());

// سلامت
app.get('/api/v1/health', (_req, res) => {
  res.json({ ok: true });
});

// ذخیره جرنی
app.post('/api/v1/journeys/save', (req, res) => {
  console.log('SAVE', req.body);
  res.json({ ok: true });
});

// تریگر جرنی
app.post('/api/v1/journeys/trigger', (req, res) => {
  console.log('TRIGGER', req.body);
  res.json({ ok: true });
});

(async () => {
  const port = await getPort({ port: [process.env.PORT || 8787, 8788, 8790] });
  app.listen(port, () => console.log('API on http://localhost:' + port));
})();
