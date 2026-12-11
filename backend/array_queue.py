from operator import lt


class ScanQueue:
    """Keep insertion order in memory; scan for each highest priority."""

    def __init__(self, priority, less=lt):
        self._priority = priority
        self._compare = less
        self._items = []

    def push(self, flight_id):
        self._items.append(flight_id)

    def repair(self, flight_id):
        # Priorities are read during the next scan.
        return

    def pop(self, record=None):
        items = self._items
        priority = self._priority
        less = self._compare
        if less is lt and record is None:
            best = min(items, key=priority)
            items.remove(best)
            return best

        # Instrumented scans visit the same candidates in the same order.
        best_index = 0
        best_key = priority(items[0])
        if record:
            record("scan", self.layout(), [0], items[0])
        for index in range(1, len(items)):
            key = priority(items[index])
            if less(key, best_key):
                best_index, best_key = index, key
            if record:
                record("scan", self.layout(), [index], items[best_index])
        selected = items.pop(best_index)
        if record:
            record("removed", self.layout(), [], selected)
        return selected

    def layout(self):
        return self._items.copy()

    def order(self):
        clone = ScanQueue(self._priority, self._compare)
        clone._items = self.layout()
        return [clone.pop() for _ in self._items]
