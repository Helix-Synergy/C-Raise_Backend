// Only an authenticated Admin can access this middleware-protected route.
exports.adminOnly = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Access denied. Admin only." });
  }
  return next();
};
