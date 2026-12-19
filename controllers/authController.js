const User = require("../models/user");
const Company = require("../models/company");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const generateToken = require("../utils/generateToken");

const normalizeEmail = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const isValidDomain = (value) => /^[a-z0-9.-]+\.[a-z]{2,63}$/.test(value);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Employee signup: company must already exist and new users are always employees.
exports.signup = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const emailLow = normalizeEmail(email);
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100 ||
        !isValidEmail(emailLow) || typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Provide a valid name, email, and password (8–128 characters)." });
    }

    const companyDomain = emailLow.split("@")[1];
    if (!isValidDomain(companyDomain)) {
      return res.status(400).json({ message: "Invalid company email domain" });
    }

    const escapedDomain = escapeRegex(companyDomain);
    const company = await Company.findOne({ name: { $regex: new RegExp("^" + escapedDomain + "$", "i") } });
    if (!company) {
      return res.status(404).json({ message: "Company not found. An administrator must provision the company first." });
    }

    const existingUser = await User.findOne({ email: emailLow });
    if (existingUser) return res.status(409).json({ message: "An account already exists with this email" });

    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.create({
      name: name.trim(),
      email: emailLow,
      password: hashedPassword,
      role: "employee",
      companyId: company._id,
    });

    return res.status(201).json({
      message: "Success",
      token: generateToken(user),
      user: { _id: user._id, name: user.name, email: user.email, role: user.role, companyId: user.companyId, companyName: companyDomain },
    });
  } catch (error) {
    console.error("Signup failed:", error.message);
    return res.status(500).json({ message: "Unable to create account" });
  }
};

// Standard login only. The former shared "admin" password backdoor is disabled.
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const emailLow = normalizeEmail(email);
    if (!isValidEmail(emailLow) || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email: emailLow });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });
    if (user.role === "admin" && password === "admin") {
      return res.status(401).json({ message: "The default admin password is disabled. Reset the account using the secure admin bootstrap procedure." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: "Invalid credentials" });

    return res.json({
      message: "Login Successful",
      token: generateToken(user),
      user: {
        _id: user._id, name: user.name, email: user.email, role: user.role,
        companyId: user.companyId, companyName: user.email.split("@")[1] || "N/A",
      },
    });
  } catch (error) {
    console.error("Login failed:", error.message);
    return res.status(500).json({ message: "Unable to log in" });
  }
};

// Bootstrap/recovery endpoint protected by a deployment-only high-entropy secret.
// Remove ADMIN_BOOTSTRAP_TOKEN from the hosting environment after provisioning.
exports.createAdmin = async (req, res) => {
  try {
    const expected = process.env.ADMIN_BOOTSTRAP_TOKEN || "";
    const supplied = req.get("x-admin-bootstrap-token") || "";
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(supplied);
    if (!expected) return res.status(503).json({ message: "Admin bootstrap is disabled" });
    if (expectedBuffer.length !== suppliedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { name, email, password } = req.body || {};
    const emailLow = normalizeEmail(email);
    if (!isValidEmail(emailLow) || typeof password !== "string" || password.length < 12 || password.length > 128) {
      return res.status(400).json({ message: "Provide a valid email and an admin password of 12–128 characters." });
    }
    const domain = emailLow.split("@")[1];
    if (!isValidDomain(domain)) return res.status(400).json({ message: "Invalid company email domain" });

    const escapedDomain = escapeRegex(domain);
    let company = await Company.findOne({ name: { $regex: new RegExp("^" + escapedDomain + "$", "i") } });
    if (!company) company = await Company.create({ name: domain, domain });

    const existingAdmin = await User.findOne({ companyId: company._id, role: "admin" });
    if (existingAdmin && existingAdmin.email !== emailLow) {
      return res.status(409).json({ message: "A company administrator already exists. Ask that administrator to create additional admins." });
    }

    let admin = existingAdmin || await User.findOne({ email: emailLow });
    if (admin && String(admin.companyId) !== String(company._id)) {
      return res.status(409).json({ message: "This email is already associated with another company." });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    if (!admin) {
      admin = await User.create({
        name: typeof name === "string" && name.trim() ? name.trim() : domain + " Admin",
        email: emailLow, password: hashedPassword, role: "admin", companyId: company._id,
      });
    } else {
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
      user: { _id: admin._id, name: admin.name, email: admin.email, role: admin.role, companyId: admin.companyId },
    });
  } catch (error) {
    console.error("Admin bootstrap failed:", error.message);
    return res.status(500).json({ message: "Unable to bootstrap admin account" });
  }
};

// Authenticated user password change.
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || !currentPassword || typeof newPassword !== "string" ||
        newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({ message: "Current password and a new password of 12–128 characters are required" });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ message: "Incorrect current password" });

    user.password = await bcrypt.hash(newPassword, 12);
    await user.save();
    return res.json({ message: "Password updated successfully" });
  } catch (error) {
    console.error("Password change failed:", error.message);
    return res.status(500).json({ message: "Unable to change password" });
  }
};
