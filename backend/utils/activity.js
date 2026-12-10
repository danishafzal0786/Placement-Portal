const ActivityLog = require('../models/ActivityLog');

/**
 * Fire-and-forget audit trail. Never blocks the request and never throws.
 */
const logActivity = ({ actor, actorRole, action, entity, entityId, description, req }) => {
  const doc = {
    actor: actor?._id || actor || null,
    actorRole: actorRole || actor?.role || 'system',
    action,
    entity: entity || '',
    entityId: entityId || null,
    description: description || '',
    ip: req?.ip || req?.headers?.['x-forwarded-for'] || ''
  };
  ActivityLog.create(doc).catch((err) => console.warn('activity log failed:', err.message));
};

module.exports = { logActivity };
