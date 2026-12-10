/**
 * Reads ?page, ?limit and ?sort from the query string.
 * sort: "createdAt" ascending, "-createdAt" descending (default newest first).
 */
const getPaging = (query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number(query.limit) || defaultLimit));

  let sort = { createdAt: -1 };
  if (query.sort) {
    const field = String(query.sort);
    sort = field.startsWith('-') ? { [field.slice(1)]: -1 } : { [field]: 1 };
  }

  return { page, limit, skip: (page - 1) * limit, sort };
};

const paged = ({ items, total, page, limit }) => ({
  items,
  meta: {
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
    hasNext: page * limit < total,
    hasPrev: page > 1
  }
});

module.exports = { getPaging, paged };
