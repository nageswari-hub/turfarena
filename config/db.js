const mongoose = require('mongoose');

let dbConnected = false;

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not defined in .env');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000
  });
  dbConnected = true;
  console.log(`Connected to MongoDB Atlas (${mongoose.connection.name})`);
}

function isDbConnected() {
  return dbConnected && mongoose.connection.readyState === 1;
}

module.exports = { connectDB, isDbConnected };
