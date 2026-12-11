from collections import deque


class ArrivalQueue:
    """The first request remains at the front."""

    def __init__(self, _priority, _less=None):
        self._items = deque()

    def push(self, flight_id, record=None):
        if record:
            tail = [len(self._items) - 1] if self._items else []
            record("enqueue", self.layout(), tail, flight_id)
        self._items.append(flight_id)
        if record:
            record("enqueued", self.layout(), [len(self._items) - 1], flight_id)

    def repair(self, flight_id):
        # Priority changes leave arrival order intact.
        return

    def pop(self, record=None):
        if record and self._items:
            record("head", self.layout(), [0], self._items[0])
        flight_id = self._items.popleft()
        if record:
            record("removed", self.layout(), [], flight_id)
        return flight_id

    def layout(self):
        return list(self._items)

    def order(self):
        items = self._items.copy()
        return [items.popleft() for _ in self._items]
