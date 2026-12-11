from operator import lt

from hash_table import HashTable


class IndexedHeap:
    """Array-backed binary min-heap with a flight-code index."""

    def __init__(self, priority, less=lt):
        self._priority = priority
        self._compare = less
        self._items = []
        self._indices = HashTable()

    def push(self, flight_id):
        index = len(self._items)
        self._items.append(flight_id)
        self._indices[flight_id] = index
        self._up(index)

    def repair(self, flight_id):
        index = self._indices[flight_id]
        self._down(self._up(index))

    def _less(self, left, right):
        return self._compare(self._priority(self._items[left]), self._priority(self._items[right]))

    def _swap(self, left, right):
        self._items[left], self._items[right] = self._items[right], self._items[left]
        self._indices[self._items[left]] = left
        self._indices[self._items[right]] = right

    def _up(self, index):
        while index > 0:
            parent = (index - 1) // 2
            if not self._less(index, parent):
                break
            self._swap(index, parent)
            index = parent
        return index

    def _down(self, index, record=None):
        while index * 2 + 1 < len(self._items):
            child = index * 2 + 1
            if child + 1 < len(self._items) and self._less(child + 1, child):
                child += 1
            if not self._less(child, index):
                break
            if record:
                record("swap", self.layout(), [index, child], self._items[child])
            self._swap(index, child)
            if record:
                record("swapped", self.layout(), [index, child], self._items[index])
            index = child

    def pop(self, record=None):
        flight_id = self._items[0]
        if record:
            record("root", self.layout(), [0], flight_id)
        last = self._items.pop()
        del self._indices[flight_id]
        if self._items:
            self._items[0] = last
            self._indices[last] = 0
            if record:
                record("replace", self.layout(), [0], last)
            self._down(0, record)
        if record:
            record("removed", self.layout(), [], flight_id)
        return flight_id

    def layout(self):
        return self._items.copy()

    def hash_view(self, key):
        return dict(self._indices.inspect(key, lambda index: {"heapIndex": index}), kind="heap")

    def order(self):
        # Drain a copy: displaying the sequence must not modify the live heap.
        clone = IndexedHeap(self._priority, self._compare)
        clone._items = self.layout()
        for index, flight_id in enumerate(clone._items):
            clone._indices[flight_id] = index
        return [clone.pop() for _ in self._items]
