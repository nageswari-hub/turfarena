const router = require('express').Router();

const fields = ['name', 'phone', 'preferredSport', 'playingPosition'];

function profile(user) {
  return Object.fromEntries(fields.map(key => [key, user[key]]));
}

router.get('/me', (req, res) => res.json(profile(req.user)));

router.put('/me', async (req, res, next) => {
  const entries = Object.entries(req.body || {});
  if (!entries.length || entries.some(([key, value]) =>
    !fields.includes(key) || typeof value !== 'string')) {
    return res.status(400).json({ error: 'Provide only editable profile fields as text.' });
  }

  const changes = Object.fromEntries(entries.map(([key, value]) => [key, value.trim()]));
  if ('name' in changes && (!changes.name || changes.name.length > 100)) {
    return res.status(400).json({ error: 'Name must contain 1–100 characters.' });
  }
  if (changes.phone) {
    changes.phone = changes.phone.replace(/[ ()-]/g, '');
    if (!changes.phone) return res.status(400).json({ error: 'Enter a valid phone number.' });
  }

  try {
    req.user.set(changes);
    await req.user.save();
    res.json(profile(req.user));
  } catch (err) {
    if (err.name === 'ValidationError') {
      const error = err.errors.phone
        ? 'Enter 7–15 phone digits with an optional leading +.'
        : 'Sport and position must each be at most 50 characters.';
      return res.status(400).json({ error });
    }
    next(err);
  }
});

module.exports = router;
