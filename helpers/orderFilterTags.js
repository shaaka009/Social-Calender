/** Selected filter tags first, in the order they were selected, then the rest. */
export function orderFilterTags(tags, selectedNames) {
  const byName = new Map(tags.map((tag) => [tag.name, tag]));
  const selected = [];
  const seen = new Set();
  for (const name of selectedNames) {
    const tag = byName.get(name);
    if (!tag || seen.has(tag.name)) continue;
    selected.push(tag);
    seen.add(tag.name);
  }
  return [...selected, ...tags.filter((tag) => !seen.has(tag.name))];
}
