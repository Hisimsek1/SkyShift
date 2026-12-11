import unittest

from traffic import priority, snapshot


class TrafficTests(unittest.TestCase):
    def test_heap_and_scan_apply_the_same_priority_at_multiple_times(self):
        for time in [0, 16, 23, 52, 65, 150, 10000]:
            heap = snapshot(time, "heap")
            array = snapshot(time, "array")
            self.assertEqual(heap["order"], array["order"])
            self.assertEqual(heap["layout"][0], heap["order"][0]["id"])
            flights = {flight["id"]: flight for flight in heap["order"]}
            for index, node in enumerate(heap["layout"][1:], 1):
                parent = heap["layout"][(index - 1) // 2]
                self.assertLessEqual(priority(flights[parent]), priority(flights[node]))

    def test_emergency_changes_the_live_root_without_changing_fifo(self):
        self.assertEqual(snapshot(0, "heap")["layout"][0], "SS218")
        self.assertEqual(snapshot(16, "heap")["layout"][0], "SS412")
        self.assertEqual(snapshot(16, "fifo")["order"][0]["id"], "SS101")
        self.assertEqual(snapshot(52, "heap")["layout"][0], "SS218")

    def test_order_traversal_keeps_the_native_layout(self):
        result = snapshot(23, "heap")
        self.assertEqual(len(result["layout"]), 8)
        self.assertEqual(set(result["layout"]), {item["id"] for item in result["order"]})
        self.assertNotEqual(result["layout"], [item["id"] for item in result["order"]])


if __name__ == "__main__":
    unittest.main()
