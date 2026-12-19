const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const dotenv = require("dotenv");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const User = require("./models/user");
dotenv.config();

const app = express();
const server = http.createServer(app);

// Use an explicit origin allowlist; never reflect arbitrary origins with credentials.
const configuredOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = new Set(configuredOrigins);
if (process.env.NODE_ENV !== "production") {
  ["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:3000"]
    .forEach((origin) => allowedOrigins.add(origin));
}
const checkOrigin = (origin, callback) => {
  if (!origin || allowedOrigins.has(origin)) return callback(null, true);
  return callback(new Error("Origin is not allowed by CORS"));
};

const io = new Server(server, {
  cors: {
    origin: checkOrigin,
    methods: ["GET", "POST", "PATCH"],
    credentials: true,
  },
});
app.set("io", io);

// Authenticate Socket.IO connections, and only permit company-room membership
// for the company associated with the authenticated account.
io.use(async (socket, next) => {
  try {
    if (!process.env.JWT_SECRET) return next(new Error("Authentication unavailable"));
    const header = socket.handshake.headers.authorization || "";
    const token = socket.handshake.auth?.token ||
      (header.match(/^Bearer\s+(.+)$/i) || [])[1];
    if (!token) return next(new Error("Unauthorized"));

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = decoded?.id ? await User.findById(decoded.id).select("-password") : null;
    if (!user) return next(new Error("Unauthorized"));

    socket.data.user = user;
    return next();
  } catch {
    return next(new Error("Unauthorized"));
  }
});

io.on("connection", (socket) => {
  const ownCompanyId = String(socket.data.user.companyId);
  socket.join(`company_${ownCompanyId}`);

  // Retain compatibility with clients that emit joinCompany, but never
  // allow a client to join another tenant's room.
  socket.on("joinCompany", (companyId) => {
    if (String(companyId) !== ownCompanyId) {
      socket.emit("companyJoinDenied", { message: "Access denied" });
      return;
    }
    socket.join(`company_${ownCompanyId}`);
  });

  socket.on("disconnect", () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

// Middlewares
app.use(cors({
  origin: checkOrigin,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
}));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Routes
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/tickets", require("./routes/ticketRoutes"));

// Health check
app.get("/", (req, res) => res.json({ status: "ok", message: "C-Raise API running" }));

const PORT = Number(process.env.PORT) || 5000;
const ConnectionDB = require("./config/db");

async function startServer() {
  try {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must be configured with at least 32 characters");
    }
    await ConnectionDB();
    server.listen(PORT, () => {
      console.log(`C-Raise API listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("Startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
