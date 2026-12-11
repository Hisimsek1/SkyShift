import unittest

from hash_table import HashTable
from traffic import snapshot


class HashTests(unittest.TestCase):
    def test_lookup_trace_follows_collision_chain_and_handles_missing_keys(self):
        table = HashTable(3)
        table["A"] = 1
        table["D"] = 2
        found = table.inspect("D", lambda value: value)
        self.assertEqual(found["result"], table["D"])
        self.assertEqual([step["key"] for step in found["steps"] if step["action"] == "compare"], ["A", "D"])
        missing = table.inspect("G", lambda value: value)
        self.assertEqual(missing["steps"][-1]["action"], "missing")
        del table["A"]
        self.assertEqual(table.inspect("D", lambda value: value)["buckets"][2], [{"key": "D", "value": 2}])
        for code in ("J", "M", "P", "S"):
            table[code] = 3
        self.assertGreater(len(table.inspect("D", lambda value: value)["buckets"]), 3)
        self.assertEqual(table.inspect("D", lambda value: value)["result"], 2)

    def test_search_uses_current_queue_index_after_updates_and_removal(self):
        for mode in ("heap", "linked"):
            state = snapshot(16, mode, (), "SS412")
            view = state["hashIndex"]
            self.assertEqual(view["steps"][-1]["action"], "found")
            if mode == "heap":
                self.assertEqual(state["layout"][view["result"]["heapIndex"]], "SS412")
            else:
                self.assertEqual(view["result"]["flightId"], "SS412")
                self.assertIsNone(view["result"]["prev"])
            self.assertEqual(snapshot(65, mode, (), "SS412")["hashIndex"]["steps"][-1]["action"], "missing")
        self.assertIsNone(snapshot(16, "fifo")["hashIndex"])
