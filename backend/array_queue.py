class ScanQueue:
    """Keep insertion order in memory; scan for each highest priority."""

    def __init__(self, priority):
        self._priority = priority
        self._items = []

    def push(self, flight_id):
        self._items.append(flight_id)

    def repair(self, flight_id):
        # Priorities are read during the next scan.
        return

    def pop(self):
        index = min(range(len(self._items)), key=lambda pos: self._priority(self._items[pos]))
        return self._items.pop(index)

    def layout(self):
        return self._items.copy()

    def order(self):
        items = self.layout()
        ranked = []
        while items:
            index = min(range(len(items)), key=lambda position: self._priority(items[position]))
            ranked.append(items.pop(index))
        return ranked
