import unittest

from traffic import CLEAR_INTERVAL, FIRST_DISPATCH, priority, snapshot


class TrafficTests(unittest.TestCase):
    def test_heap_and_scan_apply_same_schedule_and_keep_native_layout(self):
        for time in [0, 8, 16, 23, 52, 65, 150, 10000]:
            heap = snapshot(time, "heap")
            array = snapshot(time, "array")
            self.assertEqual(heap["order"], array["order"])
            self.assertEqual(heap["landings"], array["landings"])
            if heap["layout"]:
                self.assertEqual(heap["layout"][0], heap["order"][0]["id"])
            flights = {flight["id"]: flight for flight in heap["order"]}
            for index, node in enumerate(heap["layout"][1:], 1):
                parent = heap["layout"][(index - 1) // 2]
                self.assertLessEqual(priority(flights[parent]), priority(flights[node]))

    def test_runway_remains_reserved_until_the_aircraft_clears_it(self):
        before = snapshot(FIRST_DISPATCH - 1, "heap")
        assigned = snapshot(FIRST_DISPATCH, "heap")
        landing = assigned["landings"][0]
        self.assertFalse(before["runway"]["busy"])
        self.assertEqual(landing["id"], "SS218")
        self.assertNotIn("SS218", assigned["layout"])

        for key, phase in (("assignedAt", "approach"), ("touchdownAt", "rollout"), ("rolloutAt", "exiting")):
            state = snapshot(landing[key], "heap")
            self.assertEqual(state["runway"]["flightId"], "SS218")
            self.assertEqual(state["runway"]["phase"], phase)
            self.assertEqual(len(state["landings"]), 1)

        after = snapshot(landing["clearAt"], "heap")
        self.assertFalse(after["runway"]["busy"])
        self.assertEqual(len(after["flights"]), 8)
        self.assertEqual(next(f for f in after["flights"] if f["id"] == "SS218")["status"], "landed")
        after_interval = snapshot(landing["clearAt"] + CLEAR_INTERVAL, "heap")
        self.assertEqual(after_interval["runway"]["flightId"], "SS412")

    def test_changing_strategy_preserves_clearance_even_on_dispatch_tick(self):
        original = snapshot(FIRST_DISPATCH, "heap")["landings"][0]
        changes = ((FIRST_DISPATCH, "fifo"),)
        switched = snapshot(FIRST_DISPATCH, "heap", changes)
        self.assertEqual(switched["mode"], "fifo")
        self.assertEqual(switched["landings"][0], original)
        next_tick = original["clearAt"] + CLEAR_INTERVAL
        self.assertEqual(snapshot(next_tick, "heap", changes)["runway"]["flightId"], "SS101")

    def test_priorities_update_only_for_waiting_aircraft(self):
        self.assertEqual(snapshot(16, "heap")["layout"][0], "SS412")
        self.assertEqual(snapshot(16, "heap")["runway"]["flightId"], "SS218")
        self.assertEqual(snapshot(16, "fifo")["runway"]["flightId"], "SS101")
        self.assertEqual(snapshot(52, "heap")["layout"][0], "SS412")
        self.assertEqual(snapshot(106, "heap")["layout"][0], "SS306")

    def test_scenario_lands_each_aircraft_once(self):
        finished = snapshot(10000, "heap")
        self.assertFalse(finished["runway"]["busy"])
        self.assertEqual(finished["order"], [])
        self.assertEqual(finished["layout"], [])
        schedule = finished["landings"]
        self.assertEqual(len({item["id"] for item in schedule}), 8)
        for previous, following in zip(schedule, schedule[1:]):
            self.assertGreaterEqual(following["assignedAt"], previous["clearAt"])
        self.assertTrue(all(flight["status"] == "landed" for flight in finished["flights"]))


if __name__ == "__main__":
    unittest.main()
