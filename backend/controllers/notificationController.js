const Notification = require('../models/Notification');
const { getPaging, paged } = require('../utils/pagination');

// GET /api/notifications?unread=true&page=&limit=
exports.list = async (req, res, next) => {
  try {
    const { page, limit, skip } = getPaging(req.query, { defaultLimit: 15, maxLimit: 50 });
    const filter = { user: req.user._id };
    if (req.query.unread === 'true') filter.read = false;
    if (req.query.type) filter.type = req.query.type;

    const [items, total, unread] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ user: req.user._id, read: false })
    ]);

    const meta = paged({ items, total, page, limit }).meta;
    return res.json({ success: true, unread, count: items.length, ...meta, notifications: items });
  } catch (err) {
    return next(err);
  }
};

// GET /api/notifications/count
exports.unreadCount = async (req, res, next) => {
  try {
    const unread = await Notification.countDocuments({ user: req.user._id, read: false });
    return res.json({ success: true, unread });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/notifications/:id/read
exports.markRead = async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: { read: true } },
      { new: true }
    );
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    return res.json({ success: true, notification });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/notifications/read-all
exports.markAllRead = async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { user: req.user._id, read: false },
      { $set: { read: true } }
    );
    return res.json({ success: true, updated: result.modifiedCount });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/notifications/:id
exports.remove = async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id
    });
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    return res.json({ success: true, message: 'Notification removed' });
  } catch (err) {
    return next(err);
  }
};
