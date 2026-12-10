const Notification = require('../models/Notification');

const notify = ({ user, type, title, message, link, meta }) => {
  if (!user) return null;
  return Notification.create({
    user,
    type: type || 'system',
    title,
    message: message || '',
    link: link || '',
    meta: meta || {}
  }).catch((err) => {
    console.warn('notification failed:', err.message);
    return null;
  });
};

const notifyMany = (userIds, payload) =>
  Promise.all((userIds || []).map((user) => notify({ ...payload, user })));

module.exports = { notify, notifyMany };
