const User = require("../models/user");
const Company = require("../models/company");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const generateToken = require("../utils/generateToken");

// SIGNUP: Auto-detects company from email domain
exports.signup = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const emailLow = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLow) ||
        typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Provide a valid name, email, and password (8–128 characters)." });
    }

    const companyDomain = emailLow.split("@")[1];
    if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(companyDomain)) {
      return res.status(400).json({ message: "Invalid company email domain" });
    }

    // Check Case-insensitive Company
    const company = await Company.findOne({
      name: { $regex: new RegExp(`^${companyDomain.replace(/[.*+?^${}()|[\]\\]/g, "\\name: { $regex: new RegExp(`^${companyDomain}$`, "i") },")}const User = require("../models/user");
const Company = require("../models/company");
const bcrypt = require("bcryptjs");
const generateToken = require("../utils/generateToken");

// SIGNUP: Auto-detects company from email domain
exports.signup = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const emailLow = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLow) ||
        typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Provide a valid name, email, and password (8–128 characters)." });
    }

    const companyDomain = emailLow.split("@")[1];
    if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(companyDomain)) {
      return res.status(400).json({ message: "Invalid company email domain" });
    }

    // Check Case-insensitive Company
    const company = await Company.findOne({
      , "i") },
    });
    
    if (!company) {
      return res.status(404).json({
        message: `Company '${companyDomain}' not found. Admin must login as admin@${companyDomain} first.`,
      });
    }

    const existingUser = await User.findOne({ email: emailLow });
    if (existingUser) return res.status(400).json({ message: "User exists with this email" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name || "Employee",
      email: emailLow,
      password: hashedPassword,
      role: "employee",
      companyId: company._id,
    });

    console.log(`👤 Registered: ${emailLow} for Company: ${companyDomain}`);

    res.status(201).json({
      message: "Success",
      token: generateToken(user),
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: user.companyId,
        companyName: companyDomain,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// LOGIN: standard credential verification only. There is no shared or default admin password.
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const emailLow = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!emailLow || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Email and password required" });
    }

    const user = await User.findOne({ email: emailLow });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    // The former universal admin credential is disabled for all admin accounts.
    if (user.role === "admin" && password === "admin") {
      return res.status(401).json({
        message: "The default admin password is disabled. Reset this account using the secure admin bootstrap procedure."
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: "Invalid credentials" });

    return res.json({
      message: "Login Successful",
      token: generateToken(user),
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: user.companyId,
        companyName: user.email.split("@")[1]?.toLowerCase() || "N/A",
      },
    });
  } catch (error) {
    console.error("Login failed:", error.message);
    return res.status(500).json({ message: "Unable to log in" });
  }
};

// One-time bootstrap/recovery endpoint protected by a deployment-only secret.
// Remove ADMIN_BOOTSTRAP_TOKEN from the hosting environment once provisioning is complete.
exports.createAdmin = async (req, res) => {
  try {
    const expected = process.env.ADMIN_BOOTSTRAP_TOKEN || "";
    const supplied = req.get("x-admin-bootstrap-token") || "";
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(supplied);
    if (!expected) {
      return res.status(503).json({ message: "Admin bootstrap is disabled" });
    }
    if (expectedBuffer.length !== suppliedBuffer.length ||
        !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { name, email, password } = req.body || {};
    const emailLow = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLow) ||
        typeof password !== "string" || password.length < 12 || password.length > 128) {
      return res.status(400).json({ message: "Provide a valid email and an admin password of 12–128 characters." });
    }

    const domain = emailLow.split("@")[1];
    if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(domain)) {
      return res.status(400).json({ message: "Invalid company email domain" });
    }

    let company = await Company.findOne({ name: domain });
    if (!company) {
      company = await Company.create({ name: domain, domain });
    }

    const existingAdmin = await User.findOne({ companyId: company._id, role: "admin" });
    if (existingAdmin && existingAdmin.email !== emailLow) {
      return res.status(409).json({ message: "An admin already exists for this company. Ask that admin to provision additional administrators." });
    }

    let admin = existingAdmin || await User.findOne({ email: emailLow });
    const hashedPassword = await bcrypt.hash(password, 12);
    if (!admin) {
      admin = await User.create({
        name: typeof name === "string" && name.trim() ? name.trim() : `${domain} Admin`,
        email: emailLow,
        password: hashedPassword,
        role: "admin",
        companyId: company._id,
      });
    } else {
      // Bootstrap recovery can reset the existing company admin, but cannot elevate
      // a different employee while another company admin exists.
      admin.name = typeof name === "string" && name.trim() ? name.trim() : admin.name;
      admin.email = emailLow;
      admin.password = hashedPassword;
      admin.role = "admin";
      admin.companyId = company._id;
      await admin.save();
    }

    return res.status(existingAdmin ? 200 : 201).json({
      message: existingAdmin ? "Admin credentials reset successfully" : "Admin created successfully",
      token: generateToken(admin),
      user: {
        _id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        companyId: admin.companyId,
      },
    });
  } catch (error) {
    console.error("Admin bootstrap failed:", error.message);
    return res.status(500).json({ message: "Unable to bootstrap admin account" });
  }
};

// CHANGE PASSWORD
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({ message: "Current password and a new password of 12–128 characters are required" });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ message: "Incorrect current password" });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    res.json({ message: "Password updated successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};