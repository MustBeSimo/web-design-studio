/** Validate per-skill trigger labels; this does not evaluate routing accuracy. */
export function validateTriggerCases(cases, skills) {
  if (!Array.isArray(cases) || !cases.length) return ['cases must be a non-empty array'];
  const known = new Set(skills);
  const firstRoute = new Map();
  return cases.flatMap((entry, index) => {
    if (!entry || !known.has(entry.skill) || typeof entry.query !== 'string' ||
        !entry.query.trim() || typeof entry.should_trigger !== 'boolean') {
      return [`case ${index + 1} requires a known skill, non-empty query and boolean should_trigger`];
    }
    if (entry.route !== 'none' && !known.has(entry.route)) {
      return [`case ${index + 1} requires an explicit route naming an installed skill or none`];
    }
    // A skill that should not fire alone must not win when its siblings are installed too.
    if (!entry.should_trigger && entry.route === entry.skill) {
      return [`case ${index + 1} says ${entry.skill} should not fire but routes to it`];
    }
    // The collection judge sees only the query, so every copy of it needs one answer.
    const key = entry.query.trim().toLowerCase();
    const seen = firstRoute.get(key);
    if (!seen) firstRoute.set(key, { index, route: entry.route });
    else if (seen.route !== entry.route) {
      return [`case ${index + 1} has route ${entry.route} but case ${seen.index + 1} has the same query with route ${seen.route}`];
    }
    return [];
  });
}
