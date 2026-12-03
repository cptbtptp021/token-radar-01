// Pure dashboard filter helpers, kept separate from the DOM script so the interaction rules can be
// regression-tested in Node without a browser.
(function (root, factory) {
  const filters = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = filters;
  root.RadarFilters = filters;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A missing category is presented to the user as "Other"; normalize once here instead of repeating
  // the null check in the table and the category picker.
  function categoryOf(row) {
    return row.category || 'Other';
  }

  function rowMatches(row, query, category) {
    if (category !== 'all' && categoryOf(row) !== category) return false;
    const q = (query || '').trim().toLowerCase();
    if (!q) return true;
    const hay = [row.name, row.slug, categoryOf(row), (row.chains || []).join(' ')]
      .join(' ')
      .toLowerCase();
    return hay.indexOf(q) >= 0;
  }

  return { categoryOf, rowMatches };
});
