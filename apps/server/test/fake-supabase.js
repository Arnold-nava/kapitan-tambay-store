/** Just enough of supabase-js for the worker and bot queries. */
export function createFakeSupabase(tables) {
  const signed = [];

  function from(name) {
    const filters = [];
    let changes = null;
    let single = false;

    const run = () => {
      const rows = tables[name].filter((row) =>
        filters.every((filter) => filter(row))
      );
      if (changes) rows.forEach((row) => Object.assign(row, changes));
      const copies = structuredClone(rows);
      return { data: single ? copies[0] ?? null : copies, error: null };
    };

    const value = (row, path) =>
      path.split(".").reduce((item, key) => item?.[key], row);

    const query = {
      select: () => query,
      update: (next) => ((changes = next), query),
      eq: (key, expected) =>
        (filters.push((row) => value(row, key) === expected), query),
      gte: (key, limit) => (filters.push((row) => row[key] >= limit), query),
      lt: (key, limit) =>
        (filters.push((row) => row[key] != null && row[key] < limit), query),
      like: (key, pattern) =>
        (filters.push((row) =>
          String(row[key] ?? "").startsWith(pattern.replace(/%$/, ""))), query),
      single: () => ((single = true), query),
      maybeSingle: () => ((single = true), query),
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    };

    return query;
  }

  return {
    from,
    signed,
    storage: {
      from: () => ({
        async createSignedUrl(path, seconds, options) {
          signed.push({ path, seconds, options });
          return {
            data: { signedUrl: `https://files.test/${path}?token=abc` },
            error: null,
          };
        },
      }),
    },
  };
}
