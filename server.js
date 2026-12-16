require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const { connectDB } = require('./config/db');
const { ensureSeeded } = require('./utils/seed');
const { authMiddleware, requireRole } = require('./middleware/auth');

const stateRoutes = require('./routes/state');
const bookingRoutes = require('./routes/bookings');
const ownerRoutes = require('./routes/owner');
const tournamentRoutes = require('./routes/tournament');
const authRoutes = require('./routes/auth');
const payRoutes = require('./routes/pay');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', stateRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/pay', payRoutes);
app.use('/api/players', authMiddleware, require('./routes/players'));
app.use('/api/bookings', authMiddleware, bookingRoutes);
app.use('/api/teams', authMiddleware, require('./routes/teams'));
app.use('/api/owner', authMiddleware, requireRole('owner'), ownerRoutes);
app.use('/api/tournament', authMiddleware, requireRole('admin'), tournamentRoutes);
app.use('/api/tournaments', authMiddleware, requireRole('admin'), tournamentRoutes);

app.use((err, req, res, next) => {
  console.error('API Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error'
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

async function start() {
  try {
    await connectDB();
    await ensureSeeded();
    app.listen(PORT, () => {
      console.log(`TurfArena server running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start TurfArena server:', err.message);
    process.exit(1);
  }
}

start();
