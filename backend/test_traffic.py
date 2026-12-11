import unittest

from traffic import CLEAR_INTERVAL, FIRST_DISPATCH, priority, snapshot


class TrafficTests(unittest.TestCase):
    def test_heap_and_scan_apply_same_schedule_and_keep_native_layout(self):
        for time in [0, 8, 16, 23, 52, 65, 150, 10000]:
            heap = snapshot(time, "heap")
            array = snapshot(time, "array")
            self.assertEqual(heap["order"], array["order"])
            self.assertEqual(heap["movements"], array["movements"])
            if heap["layout"]:
                self.assertEqual(heap["layout"][0], heap["order"][0]["id"])
            flights = {flight["id"]: flight for flight in heap["order"]}
            for index, node in enumerate(heap["layout"][1:], 1):
                parent = heap["layout"][(index - 1) // 2]
                self.assertLessEqual(priority(flights[parent]), priority(flights[node]))

    def test_runway_remains_reserved_until_the_aircraft_clears_it(self):
        before = snapshot(FIRST_DISPATCH - 1, "heap")
        assigned = snapshot(FIRST_DISPATCH, "heap")
        landing = assigned["movements"][0]
        self.assertFalse(before["runway"]["busy"])
        self.assertEqual(landing["id"], "SS218")
        self.assertNotIn("SS218", assigned["layout"])

        for key, phase in (("assignedAt", "approach"), ("touchdownAt", "rollout"), ("rolloutAt", "exiting")):
            state = snapshot(landing[key], "heap")
            self.assertEqual(state["runway"]["flightId"], "SS218")
            self.assertEqual(state["runway"]["phase"], phase)
            self.assertEqual(len(state["movements"]), 1)

        after = snapshot(landing["clearAt"], "heap")
        self.assertFalse(after["runway"]["busy"])
        self.assertEqual(len(after["flights"]), 11)
        self.assertEqual(next(f for f in after["flights"] if f["id"] == "SS218")["status"], "landed")
        after_interval = snapshot(landing["clearAt"] + CLEAR_INTERVAL, "heap")
        self.assertEqual(after_interval["runway"]["flightId"], "SS412")

    def test_changing_strategy_preserves_clearance_even_on_dispatch_tick(self):
        original = snapshot(FIRST_DISPATCH, "heap")["movements"][0]
        changes = ((FIRST_DISPATCH, "fifo"),)
        switched = snapshot(FIRST_DISPATCH, "heap", changes)
        self.assertEqual(switched["mode"], "fifo")
        self.assertEqual(switched["movements"][0], original)
        next_tick = original["clearAt"] + CLEAR_INTERVAL
        self.assertEqual(snapshot(next_tick, "heap", changes)["runway"]["flightId"], "SS101")
        departure = snapshot(122, "heap", changes)["runway"]
        self.assertEqual((departure["flightId"], departure["operation"]), ("SS601", "departure"))

    def test_departure_uses_the_runway_until_climb_clearance(self):
        changes = ((16, "fifo"),)
        flight = snapshot(122, "heap", changes)["movements"][-1]
        self.assertEqual(flight["id"], "SS601")
        for key, phase in (("assignedAt", "taxiing"), ("lineupAt", "takeoff_roll"), ("liftoffAt", "climbing")):
            state = snapshot(flight[key], "heap", changes)
            self.assertEqual(state["runway"]["phase"], phase)
            self.assertEqual(state["runway"]["flightId"], "SS601")
            self.assertNotIn("SS601", state["layout"])
            self.assertEqual(len(state["movements"]), 3)
        self.assertFalse(snapshot(flight["clearAt"], "heap", changes)["runway"]["busy"])

    def test_priorities_update_only_for_waiting_aircraft(self):
        self.assertEqual(snapshot(16, "heap")["layout"][0], "SS412")
        self.assertEqual(snapshot(16, "heap")["runway"]["flightId"], "SS218")
        self.assertEqual(snapshot(16, "fifo")["runway"]["flightId"], "SS101")
        self.assertEqual(snapshot(52, "heap")["layout"][0], "SS412")
        self.assertEqual(snapshot(106, "heap")["layout"][0], "SS306")

    def test_metrics_use_granted_clearances_and_elapsed_reservations(self):
        self.assertEqual(snapshot(0, "heap")["metrics"], {
            "averageWaitSeconds": None, "runwayUtilization": 0,
        })
        self.assertEqual(snapshot(35, "heap")["metrics"]["averageWaitSeconds"], 57)
        self.assertAlmostEqual(snapshot(35, "heap")["metrics"]["runwayUtilization"], 27 / 35)
        changes = ((16, "fifo"),)
        self.assertAlmostEqual(snapshot(65, "heap", changes)["metrics"]["runwayUtilization"], 54 / 65)
        self.assertEqual(snapshot(65, "heap", changes)["metrics"]["averageWaitSeconds"], (57 + 152) / 2)
        self.assertAlmostEqual(snapshot(150, "heap", changes)["metrics"]["runwayUtilization"], 136 / 150)

    def test_scenario_lands_each_aircraft_once(self):
        finished = snapshot(10000, "heap")
        self.assertFalse(finished["runway"]["busy"])
        self.assertEqual(finished["order"], [])
        self.assertEqual(finished["layout"], [])
        schedule = finished["movements"]
        self.assertEqual(len({item["id"] for item in schedule}), 11)
        for previous, following in zip(schedule, schedule[1:]):
            self.assertGreaterEqual(following["assignedAt"], previous["clearAt"])
        self.assertTrue(all(flight["status"] in {"landed", "departed"} for flight in finished["flights"]))


if __name__ == "__main__":
    unittest.main()
