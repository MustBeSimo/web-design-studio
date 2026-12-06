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

/**
 * A holdout only measures generalisation while none of its queries appear in the
 * development set or in an earlier holdout. Matching ignores case and outer spaces.
 * @param {{query: string}[]} devCases
 * @param {{name: string, cases: {query: string}[]}[]} holdouts in the order they were written
 */
export function holdoutLeaks(devCases, holdouts) {
  const key = (query) => query.trim().toLowerCase();
  const dev = new Set(devCases.map((c) => key(c.query)));
  const earlier = new Map();
  const errors = [];
  for (const { name, cases } of holdouts) {
    for (const { query } of cases) {
      if (dev.has(key(query))) errors.push(`${name} repeats a development query: ${query.trim()}`);
      else if (earlier.has(key(query))) errors.push(`${name} repeats ${earlier.get(key(query))}: ${query.trim()}`);
    }
    for (const { query } of cases) if (!earlier.has(key(query))) earlier.set(key(query), name);
  }
  return errors;
}
