const mongoose = require("mongoose");

async function ConnectionDB() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }
  const connection = await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to the database");
  return connection;
}

module.exports = ConnectionDB;
