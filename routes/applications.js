const express = require('express');
const mongoose = require('mongoose');
const Application = require('../models/Application');
const auth = require('../middleware/auth');

const router = express.Router();
const STATUSES = Application.STATUSES;

router.use(auth); // every route below needs a valid JWT

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const validId = (req, res, next) =>
  mongoose.isValidObjectId(req.params.id)
    ? next()
    : res.status(400).json({ message: 'Invalid application id' });

const ALLOWED = [
  'company', 'role', 'status', 'location', 'source',
  'salary', 'jobUrl', 'appliedDate', 'followUpDate', 'notes'
];
const pick = (body) =>
  ALLOWED.reduce((acc, k) => {
    if (body[k] !== undefined) acc[k] = body[k] === '' ? undefined : body[k];
    return acc;
  }, {});

// GET /api/applications?search=&status=&sort=
router.get('/', async (req, res, next) => {
  try {
    const { search, status, sort } = req.query;
    const filter = { user: req.user.id };

    if (status && STATUSES.includes(status)) filter.status = status;
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ company: rx }, { role: rx }];
    }

    const sortMap = {
      '-updatedAt': { updatedAt: -1 },
      '-appliedDate': { appliedDate: -1 },
      appliedDate: { appliedDate: 1 },
      company: { company: 1 },
      followUpDate: { followUpDate: 1 }
    };
    const apps = await Application.find(filter).sort(sortMap[sort] || sortMap['-updatedAt']);
    res.json({ applications: apps });
  } catch (err) {
    next(err);
  }
});

// GET /api/applications/stats  (must stay above /:id)
router.get('/stats', async (req, res, next) => {
  try {
    const apps = await Application.find({ user: req.user.id }).lean();

    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    apps.forEach((a) => byStatus[a.status]++);

    const total = apps.length;
    const submitted = total - byStatus.Wishlist;
    const responded = byStatus.Interview + byStatus.Offer + byStatus.Rejected;

    // Applications per month for the last 6 months
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleString('en', { month: 'short' }),
        count: 0
      });
    }
    apps.forEach((a) => {
      if (a.status === 'Wishlist' || !a.appliedDate) return;
      const d = new Date(a.appliedDate);
      const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
      if (m) m.count++;
    });

    // Follow-ups due within 3 days (or overdue) on live applications
    const limit = new Date();
    limit.setDate(limit.getDate() + 3);
    const followUps = apps
      .filter((a) => ['Applied', 'Interview'].includes(a.status) && a.followUpDate && new Date(a.followUpDate) <= limit)
      .sort((a, b) => new Date(a.followUpDate) - new Date(b.followUpDate))
      .map((a) => ({ _id: a._id, company: a.company, role: a.role, followUpDate: a.followUpDate }));

    res.json({
      total,
      byStatus,
      active: byStatus.Applied + byStatus.Interview,
      responseRate: submitted ? Math.round((responded / submitted) * 100) : 0,
      monthly: months.map(({ label, count }) => ({ label, count })),
      followUps
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/applications
router.post('/', async (req, res, next) => {
  try {
    const data = pick(req.body);
    if (!data.company || !data.role)
      return res.status(400).json({ message: 'Company and role are required' });
    if (data.status && !STATUSES.includes(data.status))
      return res.status(400).json({ message: 'Invalid status' });

    const app = await Application.create({
      ...data,
      user: req.user.id,
      timeline: [{ status: data.status || 'Applied' }]
    });
    res.status(201).json({ application: app });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
    next(err);
  }
});

// GET /api/applications/:id
router.get('/:id', validId, async (req, res, next) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, user: req.user.id });
    if (!app) return res.status(404).json({ message: 'Application not found' });
    res.json({ application: app });
  } catch (err) {
    next(err);
  }
});

// PUT /api/applications/:id
router.put('/:id', validId, async (req, res, next) => {
  try {
    const app = await Application.findOne({ _id: req.params.id, user: req.user.id });
    if (!app) return res.status(404).json({ message: 'Application not found' });

    const data = pick(req.body);
    if (data.status && !STATUSES.includes(data.status))
      return res.status(400).json({ message: 'Invalid status' });
    if (req.body.company === '' || req.body.role === '')
      return res.status(400).json({ message: 'Company and role cannot be empty' });

    const statusChanged = data.status && data.status !== app.status;
    app.set(data);
    if (statusChanged) app.timeline.push({ status: data.status });
    await app.save();
    res.json({ application: app });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
    next(err);
  }
});

// PATCH /api/applications/:id/status  (used by drag and drop)
router.patch('/:id/status', validId, async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status' });

    const app = await Application.findOne({ _id: req.params.id, user: req.user.id });
    if (!app) return res.status(404).json({ message: 'Application not found' });

    if (app.status !== status) {
      app.status = status;
      app.timeline.push({ status });
      await app.save();
    }
    res.json({ application: app });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/applications/:id
router.delete('/:id', validId, async (req, res, next) => {
  try {
    const app = await Application.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!app) return res.status(404).json({ message: 'Application not found' });
    res.json({ message: 'Application deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
