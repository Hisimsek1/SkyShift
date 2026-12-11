from random import Random
from statistics import median
from threading import Lock
from time import thread_time_ns

from array_queue import ScanQueue
from fifo_queue import ArrivalQueue
from heap_queue import IndexedHeap
from linked_queue import SortedLinkedQueue
from traffic import priority_key

SIZES = (100, 10_000)
RUNS = 3
LOCK = Lock()


def scenario(size):
    rng = Random(205)
    flights = []
    updates = {}
    for index in range(size):
        code = f"B{index:05d}"
        operation = "arrival" if rng.random() < 0.74 else "departure"
        fuel = rng.randrange(1700, 8100)
        emergency = operation == "arrival" and rng.random() < 0.04
        record = {"operation": operation, "fuelKg": fuel, "emergency": emergency}
        flights.append((code, priority_key(record, index)))
        if index % 5 == 0 and operation == "arrival":
            record["fuelKg"] = min(fuel, 2190)
            updates[code] = priority_key(record, index)
        elif index % 5 == 0:
            # Departure requests are refreshed without introducing a fuel priority.
            updates[code] = flights[-1][1]
    return flights, updates


def exercise(queue_type, flights, updates, less=None):
    keys = dict(flights)
    queue = queue_type(keys.__getitem__) if less is None else queue_type(keys.__getitem__, less)
    for code, _ in flights:
        queue.push(code)
    for code, new_key in updates.items():
        keys[code] = new_key
        queue.repair(code)
    return [queue.pop() for _ in flights]


def benchmark(size):
    if size not in SIZES:
        raise ValueError("Unsupported benchmark size")

    flights, updates = scenario(size)
    keys = dict(flights)
    keys.update(updates)
    priority_order = sorted(keys, key=keys.__getitem__)
    arrival_order = [code for code, _ in flights]
    methods = [
        ("heap", IndexedHeap, priority_order),
        ("array", ScanQueue, priority_order),
        ("linked", SortedLinkedQueue, priority_order),
        ("fifo", ArrivalQueue, arrival_order),
    ]

    # Batch short runs so coarse CPU timers can resolve an individual operation mix.
    priority_batch = 256 if size == 100 else 1
    fifo_batch = 2048 if size == 100 else 32
    with LOCK:
        counts = {}
        for label, queue_type, expected in methods:
            count = 0

            def counted(left, right):
                nonlocal count
                count += 1
                return left < right

            if exercise(queue_type, flights, updates, counted) != expected:
                raise RuntimeError("Queue output differs from the reference order")
            counts[label] = count

        readings = {label: [] for label, _, _ in methods}
        for run in range(RUNS):
            for label, queue_type, expected in methods[::1 if run % 2 == 0 else -1]:
                batch = fifo_batch if label == "fifo" else priority_batch
                start = thread_time_ns()
                for _ in range(batch):
                    actual = exercise(queue_type, flights, updates)
                readings[label].append((thread_time_ns() - start) / (batch * 1_000_000))
                if actual != expected:
                    raise RuntimeError("Queue output differs from the reference order")

    return {
        "size": size,
        "updates": len(updates),
        "runs": RUNS,
        "results": {
            label: {"comparisons": counts[label], "milliseconds": median(readings[label])}
            for label, _, _ in methods
        },
    }
