from dataclasses import dataclass
from operator import lt

from hash_table import HashTable


@dataclass(slots=True)
class Node:
    flight_id: str
    prev: "Node | None" = None
    next: "Node | None" = None


class SortedLinkedQueue:
    """Keep the highest priority at the head of a doubly linked list."""

    def __init__(self, priority, less=lt):
        self._priority = priority
        self._less = less
        self._nodes = HashTable()
        self._head = None
        self._tail = None

    def _insert(self, node, record=None):
        priority = self._priority(node.flight_id)
        key = self._priority
        less = self._less
        tail = self._tail
        before = None
        if record and tail is not None:
            layout = self.layout()
            record("tail-check", layout, [len(layout) - 1], node.flight_id)
        if tail is not None and less(priority, key(tail.flight_id)):
            before = self._head
            while before is not tail:
                if record:
                    record("linked-scan", layout, [layout.index(before.flight_id)], node.flight_id)
                if less(priority, key(before.flight_id)):
                    break
                before = before.next

        node.next = before
        node.prev = self._tail if before is None else before.prev
        if node.prev is None:
            self._head = node
        else:
            node.prev.next = node
        if before is None:
            self._tail = node
        else:
            before.prev = node
        if record:
            layout = self.layout()
            record("inserted", layout, [layout.index(node.flight_id)], node.flight_id)

    def _unlink(self, node):
        if node.prev is None:
            self._head = node.next
        else:
            node.prev.next = node.next
        if node.next is None:
            self._tail = node.prev
        else:
            node.next.prev = node.prev
        node.prev = node.next = None

    def push(self, flight_id, record=None):
        node = Node(flight_id)
        self._insert(node, record)
        self._nodes[flight_id] = node

    def repair(self, flight_id):
        node = self._nodes[flight_id]
        self._unlink(node)
        self._insert(node)

    def pop(self, record=None):
        node = self._head
        if node is None:
            raise IndexError("pop from empty priority queue")
        if record:
            record("head", self.layout(), [0], node.flight_id)
        self._unlink(node)
        del self._nodes[node.flight_id]
        if record:
            record("removed", self.layout(), [], node.flight_id)
        return node.flight_id

    def layout(self):
        ordered = []
        node = self._head
        while node is not None:
            ordered.append(node.flight_id)
            node = node.next
        return ordered

    def order(self):
        return self.layout()

    def hash_view(self, key):
        def describe(node):
            return {"flightId": node.flight_id,
                    "prev": node.prev.flight_id if node.prev else None,
                    "next": node.next.flight_id if node.next else None}
        return dict(self._nodes.inspect(key, describe), kind="linked")
