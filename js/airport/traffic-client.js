export function createTrafficClient() {
  const listeners = new Set();
  const changes = new Map();
  let mode = "heap";
  let time = 0;
  let key;
  let generation = 0;
  let snapshot;
  let error;
  let snapshotQuery;

  function publish() {
    const state = { mode, snapshot: snapshot?.mode === mode ? snapshot : undefined, error };
    for (const listener of listeners) listener(state);
  }

  function update(seconds) {
    time = Math.min(86400, Math.max(0, Math.floor(seconds)));
    const nextKey = `${mode}:${time}`;
    if (key === nextKey) return;
    key = nextKey;
    const request = ++generation;
    const history = Array.from(changes, ([tick, strategy]) => tick + ":" + strategy).join(",");
    const query = new URLSearchParams({ time, changes: history });
    fetch("./api/traffic?" + query, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`Traffic API returned ${response.status}`);
        return response.json();
      })
      .then((result) => {
        if (request !== generation) return;
        snapshot = result;
        snapshotQuery = query.toString();
        error = undefined;
        publish();
      })
      .catch((reason) => {
        if (request !== generation) return;
        error = reason;
        publish();
      });
  }

  return {
    update,
    setMode(next) {
      if (next === mode && !error) return;
      mode = next;
      changes.set(time, next);
      key = undefined;
      error = undefined;
      publish();
      update(time);
    },
    getFlight(id) {
      return snapshot?.flights.find((flight) => flight.id === id);
    },
    getSnapshot() { return snapshot; },
    async searchHash(code) {
      if (!snapshot || snapshot.mode !== mode || !snapshotQuery) throw new Error("Snapshot unavailable");
      const query = new URLSearchParams(snapshotQuery);
      query.set("search", code);
      const response = await fetch("./api/traffic?" + query, { cache: "no-store" });
      if (!response.ok) throw new Error("Hash search failed");
      return response.json();
    },
    subscribe(listener) {
      listeners.add(listener);
      listener({ mode, snapshot: snapshot?.mode === mode ? snapshot : undefined, error });
    },
  };
}
