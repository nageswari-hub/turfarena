const express = require('express');
const bcrypt = require('bcrypt');
const User = require('../models/User');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = ['player', 'captain'];

function validateRegistrationBody(body) {
  const errors = [];
  const { name, email, password, role, teamName } = body || {};

  if (!name || !name.trim()) errors.push('Name is required');
  if (!email || !email.trim()) {
    errors.push('Email is required');
  } else if (!EMAIL_REGEX.test(email)) {
    errors.push('Invalid email format');
  }
  if (!password || password.length < 6) {
    errors.push('Password must be at least 6 characters');
  }
  if (!role || !ALLOWED_ROLES.includes(role)) {
    errors.push('Role must be "player" or "captain"');
  }
  if (role === 'captain' && (!teamName || !teamName.trim())) {
    errors.push('Team name is required for captain role');
  }

  return errors;
}

router.post('/register', async (req, res, next) => {
  try {
    const errors = validateRegistrationBody(req.body);
    if (errors.length > 0) {
      return res.status(400).json({ errors });
    }

    const { name, email, password, role, teamName } = req.body;

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role,
      teamName: teamName?.trim() || ''
    });

    res.status(201).json({
      message: 'Registration successful',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        teamName: user.teamName,
        createdAt: user.createdAt
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;