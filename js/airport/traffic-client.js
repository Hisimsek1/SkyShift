export function createTrafficClient() {
  const listeners = new Set();
  let mode = "heap";
  let time = 0;
  let key;
  let generation = 0;
  let snapshot;
  let error;

  function publish() {
    const state = { mode, snapshot, error };
    for (const listener of listeners) listener(state);
  }

  function update(seconds) {
    time = Math.min(86400, Math.max(0, Math.floor(seconds)));
    const nextKey = `${mode}:${time}`;
    if (key === nextKey) return;
    key = nextKey;
    const request = ++generation;
    fetch(`./api/traffic?mode=${mode}&time=${time}`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`Traffic API returned ${response.status}`);
        return response.json();
      })
      .then((result) => {
        if (request !== generation) return;
        snapshot = result;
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
      key = undefined;
      snapshot = error = undefined;
      publish();
      update(time);
    },
    getFlight(id) {
      return snapshot?.order.find((flight) => flight.id === id);
    },
    subscribe(listener) {
      listeners.add(listener);
      listener({ mode, snapshot, error });
    },
  };
}
