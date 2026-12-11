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

    def test_sorted_linked_queue_agrees_after_repairs_and_removals(self):
        for time in (0, 8, 16, 24, 52, 65, 122, 379, 630):
            linked = snapshot(time, "linked")
            heap = snapshot(time, "heap")
            self.assertEqual(linked["order"], heap["order"])
            self.assertEqual(linked["movements"], heap["movements"])
            self.assertEqual(linked["layout"], [row["id"] for row in linked["order"]])

    def test_dispatch_trace_replays_the_actual_extraction(self):
        for mode in ("heap", "array", "linked"):
            state = snapshot(FIRST_DISPATCH, mode)
            trace = state["operationTrace"]
            steps = trace["steps"]
            self.assertEqual(trace["flightId"], state["runway"]["flightId"])
            self.assertEqual(steps[-1]["layout"], state["layout"])
            if mode == "array":
                self.assertEqual([step["indices"][0] for step in steps[:-1]], list(range(len(steps[0]["layout"]))))
            elif mode == "heap":
                self.assertEqual(steps[0]["action"], "root")
                self.assertIn("swap", [step["action"] for step in steps])
                for before, after in zip(steps, steps[1:]):
                    if before["action"] == "swap":
                        first, second = before["indices"]
                        self.assertEqual(before["layout"][first], after["layout"][second])
                        self.assertEqual(before["layout"][second], after["layout"][first])
            else:
                self.assertEqual([step["action"] for step in steps], ["head", "removed"])

    def test_linked_trace_visits_nodes_before_inserting_a_new_request(self):
        changes = ((10, "linked"),)
        before = snapshot(44, "heap", changes)
        self.assertNotIn("SS306", before["layout"])
        waiting = next(row for row in before["flights"] if row["id"] == "SS306")
        self.assertEqual((waiting["status"], waiting["waitSeconds"]), ("awaiting_request", 0))

        state = snapshot(45, "heap", changes)
        trace = state["operationTrace"]
        checks = trace["steps"][:-1]
        self.assertEqual((trace["at"], trace["flightId"]), (45, "SS306"))
        self.assertEqual([step["action"] for step in checks], ["tail-check", "linked-scan", "linked-scan"])
        self.assertEqual([step["layout"][step["indices"][0]] for step in checks], ["SS520", "SS412", "SS101"])
        self.assertTrue(all(step["layout"] == before["layout"] for step in checks))
        inserted = trace["steps"][-1]
        self.assertEqual((inserted["action"], inserted["indices"]), ("inserted", [1]))
        self.assertEqual(inserted["layout"], state["layout"])
        self.assertEqual(state["layout"][:3], ["SS412", "SS306", "SS101"])
        self.assertEqual(state["runway"], before["runway"])

        cleared = snapshot(65, "heap", changes)
        selected, removed = cleared["operationTrace"]["steps"]
        self.assertEqual((selected["action"], selected["layout"][0]), ("head", "SS412"))
        self.assertEqual((removed["action"], removed["layout"][0]), ("removed", "SS306"))
        self.assertEqual(removed["layout"], selected["layout"][1:])
        self.assertEqual(cleared["runway"]["flightId"], "SS412")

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

    def test_fifo_trace_appends_at_the_tail_and_dispatches_the_head(self):
        changes = ((10, "fifo"),)
        before = snapshot(44, "heap", changes)
        joined = snapshot(45, "heap", changes)
        preview, appended = joined["operationTrace"]["steps"]
        self.assertEqual((preview["action"], appended["action"]), ("enqueue", "enqueued"))
        self.assertEqual(preview["layout"], before["layout"])
        self.assertEqual(preview["indices"], [len(before["layout"]) - 1])
        self.assertEqual(appended["layout"], before["layout"] + ["SS306"])
        self.assertEqual(appended["indices"], [len(before["layout"])])
        self.assertEqual(joined["layout"], appended["layout"])
        self.assertTrue(joined["runway"]["busy"])

        clear_at = joined["runway"]["clearAt"]
        cleared = snapshot(clear_at, "heap", changes)
        self.assertFalse(cleared["runway"]["busy"])
        self.assertEqual(cleared["layout"], joined["layout"])

        dispatched = snapshot(clear_at + CLEAR_INTERVAL, "heap", changes)
        head, removed = dispatched["operationTrace"]["steps"]
        self.assertEqual((head["action"], removed["action"]), ("head", "removed"))
        self.assertEqual(head["indices"], [0])
        self.assertEqual(head["flightId"], "SS101")
        self.assertEqual(removed["layout"], head["layout"][1:])
        self.assertEqual(dispatched["layout"], removed["layout"])
        self.assertEqual(dispatched["runway"]["flightId"], head["flightId"])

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

    def test_engine_failure_is_explained_and_kept_until_runway_clear(self):
        before = next(row for row in snapshot(15, "heap")["flights"] if row["id"] == "SS412")
        self.assertIsNone(before["emergencyReason"])
        waiting = snapshot(16, "heap")["order"][0]
        self.assertEqual(waiting["id"], "SS412")
        self.assertTrue(waiting["emergency"])
        self.assertEqual(waiting["reason"], "Acil: Motor arızası")
        for time in (65, 108):
            active = snapshot(time, "heap")
            self.assertEqual(active["runway"]["emergencyReason"], "Motor arızası")
            flight = next(row for row in active["flights"] if row["id"] == "SS412")
            self.assertEqual(flight["emergencyReason"], "Motor arızası")
        finished = next(row for row in snapshot(119, "heap")["flights"] if row["id"] == "SS412")
        self.assertIsNone(finished["emergencyReason"])
        self.assertFalse(finished["emergency"])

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
