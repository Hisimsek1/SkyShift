from dataclasses import dataclass
from functools import lru_cache
from heapq import heapify, heappop, heappush
from math import ceil

from array_queue import ScanQueue
from fifo_queue import ArrivalQueue
from heap_queue import IndexedHeap
from linked_queue import SortedLinkedQueue

CRITICAL_FUEL = 2300
EMERGENCY_START, EMERGENCY_END = 16, 106
FIRST_DISPATCH = 8
APPROACH, ROLLOUT, EXIT, CLEAR_INTERVAL = 27, 19, 8, 3
QUEUES = {"heap": IndexedHeap, "array": ScanQueue, "fifo": ArrivalQueue, "linked": SortedLinkedQueue}


@dataclass(frozen=True)
class Flight:
    id: str
    requested_at: int
    fuel_at_start: int
    burn: float
    operation: str = "arrival"
    emergency_reason: str | None = None

    def at(self, time):
        emergency = self.emergency_reason is not None and EMERGENCY_START <= time < EMERGENCY_END
        return {
            "id": self.id,
            "operation": self.operation,
            "fuelKg": round(max(0, self.fuel_at_start - time * self.burn), 1),
            "waitSeconds": max(0, time - self.requested_at),
            "emergency": emergency,
            "emergencyReason": self.emergency_reason if emergency else None,
        }


FLIGHTS = (
    Flight("SS101", -87, 3840, 0.61),
    Flight("SS201", -76, 3320, 0.70),
    Flight("SS204", -64, 4960, 0.79),
    Flight("SS218", -49, 2180, 0.61),
    Flight("SS306", 45, 2316, 0.70),
    Flight("SS322", -31, 4430, 0.79),
    Flight("SS412", -22, 5670, 0.61, emergency_reason="Motor arızası"),
    Flight("SS520", -9, 6150, 0.70),
    Flight("SS601", -81, 7250, 0.22, "departure"),
    Flight("SS602", -62, 7840, 0.22, "departure"),
    Flight("SS603", -19, 6920, 0.22, "departure"),
)
REQUEST_TIMES = {flight.id: flight.requested_at for flight in FLIGHTS}


def priority(flight):
    return priority_key(flight, REQUEST_TIMES[flight["id"]])


def priority_key(flight, requested_at):
    if flight["emergency"]:
        return (0, 0, requested_at)
    if flight["operation"] == "arrival" and flight["fuelKg"] <= CRITICAL_FUEL:
        return (1, flight["fuelKg"], requested_at)
    return (2, 0, requested_at)


def reason(item, mode):
    if mode == "fifo":
        return "Geliş sırası"
    if item["emergency"]:
        return "Acil: " + item["emergencyReason"]
    return "Yakıt kritik" if item["operation"] == "arrival" and item["fuelKg"] <= CRITICAL_FUEL else "Bekleme süresi"


def runway_phase(landing, time):
    if landing["operation"] == "departure":
        if time < landing["lineupAt"]:
            return "taxiing"
        if time < landing["liftoffAt"]:
            return "takeoff_roll"
        return "climbing" if time < landing["clearAt"] else "departed"
    if time < landing["touchdownAt"]:
        return "approach"
    if time < landing["rolloutAt"]:
        return "rollout"
    if time < landing["clearAt"]:
        return "exiting"
    return "landed"


@lru_cache(maxsize=128)
def snapshot(time, mode, changes=(), search=""):
    pending = {flight.id for flight in FLIGHTS if flight.requested_at <= 0}
    requests = {}
    for flight in FLIGHTS:
        if flight.requested_at > 0:
            requests.setdefault(flight.requested_at, []).append(flight)
    states = {flight.id: flight.at(0) for flight in FLIGHTS}
    mode_at = dict(changes)
    landings = {}
    operation_trace = None

    def new_queue(strategy):
        queue = QUEUES[strategy](lambda flight_id: priority(states[flight_id]))
        for flight in sorted(FLIGHTS, key=lambda flight: flight.requested_at):
            if flight.id in pending:
                queue.push(flight.id)
        return queue

    queue = new_queue(mode)
    next_dispatch = FIRST_DISPATCH
    events = {time, FIRST_DISPATCH, EMERGENCY_START, EMERGENCY_END, *mode_at, *requests}
    events.update(ceil((f.fuel_at_start - CRITICAL_FUEL) / f.burn) for f in FLIGHTS)
    timeline = [event for event in events if 0 <= event <= time]
    heapify(timeline)

    while timeline:
        tick = heappop(timeline)
        while timeline and timeline[0] == tick:
            heappop(timeline)

        for flight in FLIGHTS:
            if flight.id not in pending:
                continue
            previous = priority(states[flight.id])
            states[flight.id] = flight.at(tick)
            if priority(states[flight.id]) != previous:
                queue.repair(flight.id)

        steps = []

        def record(action, layout, indices, flight_id):
            steps.append({"action": action, "layout": layout, "indices": indices, "flightId": flight_id})

        for flight in requests.get(tick, ()):
            states[flight.id] = flight.at(tick)
            pending.add(flight.id)
            if mode in {"linked", "fifo"}:
                queue.push(flight.id, record)
            else:
                queue.push(flight.id)
            next_dispatch = max(tick, next_dispatch)

        if tick == next_dispatch and pending:
            flight_id = queue.pop(record)
            item = states[flight_id]
            pending.remove(flight_id)
            if item["operation"] == "departure":
                lineup = tick + 27
                liftoff = lineup + 18
                clear = liftoff + 8
                milestones = {"lineupAt": lineup, "liftoffAt": liftoff}
            else:
                touchdown = tick + APPROACH
                rollout = touchdown + ROLLOUT
                clear = rollout + EXIT
                milestones = {"touchdownAt": touchdown, "rolloutAt": rollout}
            landings[flight_id] = {
                "id": flight_id,
                "operation": item["operation"],
                "slot": sum(entry["operation"] == "arrival" for entry in landings.values()),
                "assignedAt": tick,
                **milestones,
                "clearAt": clear,
                "reason": reason(item, mode),
                "emergencyReason": item["emergencyReason"],
            }
            next_dispatch = clear + CLEAR_INTERVAL
            if next_dispatch <= time:
                heappush(timeline, next_dispatch)
        if steps:
            operation_trace = {"at": tick, "mode": mode, "flightId": steps[-1]["flightId"], "steps": steps}

        # Selections made during this tick apply after any existing clearance.
        # Changing strategy never reassigns an aircraft already on approach.
        new_mode = mode_at.get(tick)
        if new_mode is not None and new_mode != mode:
            mode = new_mode
            operation_trace = None
            queue = new_queue(mode)

    order = [
        dict(states[flight_id], rank=rank, critical=states[flight_id]["fuelKg"] <= CRITICAL_FUEL,
             reason=reason(states[flight_id], mode), status="waiting")
        for rank, flight_id in enumerate(queue.order(), 1)
    ]

    movements = []
    awaiting_request = []
    runway = {"busy": False, "flightId": None, "phase": "clear"}
    for flight in FLIGHTS:
        landing = landings.get(flight.id)
        if landing is None:
            if flight.requested_at > time:
                item = flight.at(time)
                awaiting_request.append(dict(item, rank=None, critical=item["fuelKg"] <= CRITICAL_FUEL,
                                             reason="Pist talebi bekleniyor", status="awaiting_request"))
            continue
        phase = runway_phase(landing, time)
        in_progress = phase not in {"landed", "departed"}
        if in_progress:
            runway = {"busy": True, "flightId": flight.id, "phase": phase, "operation": flight.operation,
                      "clearAt": landing["clearAt"], "emergencyReason": landing["emergencyReason"]}
        item = flight.at(min(time, landing["clearAt"]))
        item["waitSeconds"] = landing["assignedAt"] - flight.requested_at
        if in_progress and landing["emergencyReason"]:
            item.update(emergency=True, emergencyReason=landing["emergencyReason"])
        if not in_progress:
            item.update(emergency=False, emergencyReason=None)
        movements.append(dict(item, rank=None, critical=item["fuelKg"] <= CRITICAL_FUEL,
                              reason=landing["reason"], status=phase))

    wait_total = sum(flight["waitSeconds"] for flight in movements)
    reserved_seconds = sum(
        min(time, movement["clearAt"]) - movement["assignedAt"]
        for movement in landings.values()
    )
    metrics = {
        "averageWaitSeconds": wait_total / len(movements) if movements else None,
        "runwayUtilization": reserved_seconds / time if time else 0,
    }
    return {
        "hashIndex": queue.hash_view(search) if mode in {"heap", "linked"} else None,
        "metrics": metrics, "operationTrace": operation_trace,
        "mode": mode, "time": time, "order": order, "layout": queue.layout(),
        "flights": order + awaiting_request + movements, "runway": runway, "movements": list(landings.values()),
    }
