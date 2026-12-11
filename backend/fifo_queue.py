from collections import deque


class ArrivalQueue:
    """The first request remains at the front."""

    def __init__(self, _priority):
        self._items = deque()

    def push(self, flight_id):
        self._items.append(flight_id)

    def repair(self, flight_id):
        # Priority changes leave arrival order intact.
        return

    def pop(self):
        return self._items.popleft()

    def layout(self):
        return list(self._items)

    def order(self):
        items = self._items.copy()
        return [items.popleft() for _ in self._items]
