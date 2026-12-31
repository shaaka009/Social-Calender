/**
 * Pick one event tag from the tags on the selected people.
 * If they share one tag, use it. If they split, use the tag held by the most of them.
 * A tie goes to the name that sorts first. If none have a tag, return null.
 */
export function suggestedEventTag(peopleTagNames = []) {
  const counts = new Map();
  peopleTagNames.forEach((names) => {
    new Set(names || []).forEach((name) => {
      if (!name) return;
      counts.set(name, (counts.get(name) || 0) + 1);
    });
  });
  if (counts.size === 0) return null;

  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [name] = ranked[0];
  const everyone = peopleTagNames.length > 0 && peopleTagNames.every((names) => (names || []).includes(name));
  return { name, reason: everyone ? 'shared' : 'most' };
}
