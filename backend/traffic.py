from dataclasses import dataclass
from functools import lru_cache
from math import ceil

from array_queue import ScanQueue
from fifo_queue import ArrivalQueue
from heap_queue import IndexedHeap

CRITICAL_FUEL = 2300
EMERGENCY_START, EMERGENCY_END = 16, 52
QUEUES = {"heap": IndexedHeap, "array": ScanQueue, "fifo": ArrivalQueue}


@dataclass(frozen=True)
class Flight:
    id: str
    requested_at: int
    fuel_at_start: int
    burn: float

    def at(self, time):
        return {
            "id": self.id,
            "fuelKg": round(max(0, self.fuel_at_start - time * self.burn), 1),
            "waitSeconds": time - self.requested_at,
            "emergency": self.id == "SS412" and EMERGENCY_START <= time < EMERGENCY_END,
        }


FLIGHTS = (
    Flight("SS101", -87, 3840, 0.61),
    Flight("SS201", -76, 3320, 0.70),
    Flight("SS204", -64, 4960, 0.79),
    Flight("SS218", -49, 2180, 0.61),
    Flight("SS306", -37, 2316, 0.70),
    Flight("SS322", -31, 4430, 0.79),
    Flight("SS412", -22, 5670, 0.61),
    Flight("SS520", -9, 6150, 0.70),
)
REQUEST_TIMES = {flight.id: flight.requested_at for flight in FLIGHTS}


def priority(flight):
    requested_at = REQUEST_TIMES[flight["id"]]
    if flight["emergency"]:
        return (0, 0, requested_at)
    if flight["fuelKg"] <= CRITICAL_FUEL:
        return (1, flight["fuelKg"], requested_at)
    return (2, 0, requested_at)


@lru_cache(maxsize=64)
def snapshot(time, mode):
    states = {flight.id: flight.at(0) for flight in FLIGHTS}
    queue = QUEUES[mode](lambda flight_id: priority(states[flight_id]))
    for flight in FLIGHTS:
        queue.push(flight.id)

    # Replay the scenario's state changes, then sample the current fuel values.
    # Updating one record at a time keeps the indexed heap valid between repairs.
    events = {EMERGENCY_START, EMERGENCY_END}
    events.update(ceil((flight.fuel_at_start - CRITICAL_FUEL) / flight.burn) for flight in FLIGHTS)
    for tick in sorted({event for event in events if 0 < event < time} | {time}):
        for flight in FLIGHTS:
            previous = priority(states[flight.id])
            states[flight.id] = flight.at(tick)
            if priority(states[flight.id]) != previous:
                queue.repair(flight.id)

    ranking = []
    for rank, flight_id in enumerate(queue.order(), 1):
        item = states[flight_id]
        critical = item["fuelKg"] <= CRITICAL_FUEL
        reason = (
            "Geliş sırası" if mode == "fifo" else
            "Acil durum" if item["emergency"] else
            "Yakıt kritik" if critical else
            "Bekleme süresi"
        )
        ranking.append(dict(item, rank=rank, critical=critical, reason=reason))

    return {"mode": mode, "time": time, "order": ranking, "layout": queue.layout()}
