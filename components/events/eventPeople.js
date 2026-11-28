export const personFullName = (person) => (
  `${person?.first_name || ''} ${person?.last_name || ''}`.trim() || person?.email || 'Unknown'
);

/**
 * People that can be attached to an event: accepted connections only (the API
 * rejects anyone else). Display name prefers the connection's nickname.
 */
export const acceptedPeopleOptions = (connections = []) => {
  const seen = new Set();
  const options = [];
  connections.forEach((conn) => {
    const person = conn?.target;
    if (conn?.status !== 'accepted' || person?.id == null || seen.has(person.id)) return;
    seen.add(person.id);
    options.push({
      key: String(person.id),
      personId: person.id,
      person,
      name: conn.nickname || personFullName(person),
    });
  });
  return options;
};
