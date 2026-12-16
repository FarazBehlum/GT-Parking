import sys
import csv
import io
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from agreements import inspect, parse, rollover
from date_copy import correct
from opening_folios import folio


class AgreementTest(unittest.TestCase):
    def test_discount(self):
        self.assertEqual(folio("300", "265")["balance"], "35.00")
        discount = dict(amount="35", reason="Agreed concession",
                        recorded_by="Demo", recorded_at="2026-01-02T10:00:00Z")
        discounted = folio("300", "265", discount)
        self.assertEqual(discounted["status"], "settled")
        self.assertEqual(discounted["paid"], "265")
        self.assertEqual(folio("300", "310")["status"], "credit")
        with self.assertRaises(ValueError):
            folio("300", "265", {"amount": "35"})
        with self.assertRaises(ValueError):
            folio("", "0")

    def test_copy(self):
        raw = b'1,"two, three",,,,"01/02/2025",007\r\n'
        row = {"cell": "F1", "original": "01/02/2025", "proposed": "2026-01-02"}
        output = correct(raw, [row])
        self.assertEqual(next(csv.reader(io.StringIO(output.decode()))),
                         ["1", "two, three", "", "", "", "01/02/2026", "007"])
        with self.assertRaises(ValueError):
            correct(output, [row])

    def test_rollover(self):
        self.assertEqual(rollover(parse("12/29/2024"), parse("01/03/2024")), parse("01/03/2025"))
        for end in (None, parse("01/03/2025"), parse("11/01/2024")):
            self.assertIsNone(rollover(parse("12/29/2024"), end))

    def test_review(self):
        r = [""] * 48
        r[1], r[2], r[7], r[9], r[15] = "2", "Occupied", "12/29/2024", "Monthly", "001"
        r[26], r[27], r[32], r[34] = "001", "4", "12/29/2024", "Monthly"
        r[33] = "01/29/2024"
        booking = ["", "B", "", "", "12/29/2024", "01/03/2024", "", "$150"]
        monthly = ["", "Test", "2", "$300", "01/29/2024", "", "", "1"]
        data = {"Parking Spots": [(7, r)], "Reservations": [(8, booking)],
                "Monthly Customers": [(9, monthly)]}
        result = inspect(data)
        self.assertEqual([x["cell"] for x in result["date_review"]], ["F8", "AH7", "E9"])
        self.assertTrue(result["date_review"][0]["matches_standard_quote"])
        self.assertIsNone(result["monthly_evidence"][-1]["register_row"])
        self.assertEqual(len(result["unpriced_evidence"]), 2)
        self.assertIn("space", result["conflicts"][0]["differences"])
        self.assertFalse(result["imported"])
        self.assertEqual(booking[5], "01/03/2024")
        booking[2] = "Test"
        booking.append("Confirmed")
        data["Reservations"].append((12, ["", "C", "TEST", "", "01/03/2025", "01/05/2025", "", "$60", "Confirmed"]))
        self.assertEqual(inspect(data)["conflicts"][0]["reservations"], [8, 12])
        booking[7] = "$140"
        self.assertFalse(inspect(data)["date_review"][0]["matches_standard_quote"])


if __name__ == "__main__":
    unittest.main()
