# TurfArena — Smart Sports Turf & Tournament Management Platform

Full-stack **Node.js + Express + MongoDB Atlas (Mongoose)** platform with **3 synchronized role-based dashboards**.

## Project Structure

```text
turfarena/
├── config/db.js              # MongoDB Atlas connection via Mongoose
├── models/
│   ├── Turf.js               # Pitch config & peak/off-peak rates
│   ├── Booking.js            # Bookings, split-payment shares & refunds
│   ├── SlotOverride.js       # Maintenance & rain-affected slot blocks
│   ├── Tournament.js         # Knockout bracket & live match scorecards
│   └── PlatformConfig.js     # Cancellation/rain rules & player wallet
├── routes/
│   ├── state.js              # GET /api/health, GET /api/state, POST /api/reset
│   ├── bookings.js           # Create booking, split-pay share, cancel + refund
│   ├── owner.js              # Pricing, rules, slot overrides & rain disruption
│   └── tournament.js         # Bracket generator, live score, events & finalize
├── utils/seed.js             # Auto-seeds MongoDB Atlas on first boot
├── public/                   # 3-dashboard frontend (Player, Owner, Admin)
├── .env.example              # Environment template
├── package.json
└── server.js                 # Express server entrypoint
```

## Setup & Run (with MongoDB Atlas)

1. Install Node.js (v18+ recommended), then in `D:\turfarena` run:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your MongoDB Atlas connection string:
   ```env
   PORT=5000
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-url>.mongodb.net/turfarena?retryWrites=true&w=majority&appName=TurfArena
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open `http://localhost:5000` in your browser. The sidebar badge will display **MongoDB Atlas Connected** and auto-seed initial demo data on first launch.

*(Note: Opening `public/index.html` directly without the Node server still runs in **Offline Local Mode** using `localStorage`.)*
