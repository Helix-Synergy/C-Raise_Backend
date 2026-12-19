const jwt = require("jsonwebtoken");
const User = require("../models/user");

exports.protect = async (req, res, next) => {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!match) {
    return res.status(401).json({ message: "Not authorized, bearer token required" });
  }
  if (!process.env.JWT_SECRET) {
    return res.status(503).json({ message: "Authentication is not configured" });
  }

  try {
    const decoded = jwt.verify(match[1], process.env.JWT_SECRET);
    if (!decoded?.id) return res.status(401).json({ message: "Invalid token" });

    const user = await User.findById(decoded.id).select("-password");
    if (!user) return res.status(401).json({ message: "Account no longer exists" });

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: "Token is invalid or expired" });
  }
};
