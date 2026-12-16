"""Fictional export regression checks. Run with python -B tests/test_reconcile.py."""
import csv
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from reconcile import build
from balances import identity, summarize


class ReviewTest(unittest.TestCase):
    def test_identity(self):
        register = [(7, {26: "001", 27: "4"})]
        snapshot = [(8, {15: "002", 1: "5"})]
        self.assertEqual(identity("001", "5", register, snapshot), "Register row 7 (verify space)")
        self.assertEqual(identity("002", "6", register, snapshot), "Snapshot row 8 (verify space)")
        self.assertEqual(identity("1", "4", register, snapshot), "No matching ID")
        self.assertIn("Ambiguous", identity("001", "4", register * 2, snapshot))
        self.assertEqual(identity("", "4", register, snapshot), "Missing ID")

    def test_balances(self):
        def row(price, paid, recorded):
            fields = [""] * 13
            fields[1] = "1"
            fields[10:] = [price, paid, recorded]
            return fields

        rows = [row("100", "40", "60"), row("15", "20", "-5"),
                row("", "0", ""), row("90", "", ""), row("30", "30", "5")]
        total, details = summarize(enumerate(rows, 7), 10, 11, 12)
        self.assertEqual(total, 60)
        self.assertIn("Credits total $5.00", details[0])
        self.assertTrue(details[0].endswith("2."))
        self.assertIn("Check recorded balance", details[-1])
        with self.assertRaises(ValueError):
            summarize([(7, row("invalid", "10", ""))], 10, 11, 12)

    def test_review(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory)
            target = source / "private"

            def sheet(tab, headers, rows=()):
                path = source / ("GT Parking Management System - " + tab + ".csv")
                with path.open("w", newline="", encoding="utf8") as stream:
                    writer = csv.writer(stream)
                    writer.writerows([[]] * 5)
                    for row in [headers, *rows]:
                        writer.writerow([row.get(i, "") for i in range(48)])

            spots = [{1: i} for i in range(1, 131)]
            spots[0].update({26: "001", 27: 1, 41: 100, 46: 31})
            sheet("Parking Spots", {1: "Spot Number", 15: "Stay ID", 26: "Stay ID",
                                    27: "Spot Number", 41: "Previously Recorded Paid"}, spots)
            sheet("Payments", {1: "Payment Date", 4: "Total Paid", 5: "Payment Method",
                               6: "Employee Name", 7: "Stay ID"},
                  [{3: 1, 4: "$31.00", 5: "Card", 7: "001"},
                   {3: 2, 4: 30, 5: "Cash", 7: "001"}, {8: 500}])
            sheet("Reservations", {1: "Reservation ID", 6: "Assigned Spot",
                                   8: "Reservation Status"}, [{8: "Checked In"}])
            sheet("Monthly Customers", {2: "Spot Number", 7: "Stay ID"})
            sheet("Customers", {1: "Customer Name"})
            sheet("Expenses", {4: "Amount"})
            sheet("Incident Reports", {4: "Incident Description"})
            sheet("Dashboard", {})
            build(source, target)
            with (target / "review.csv").open(encoding="utf-8-sig") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual({r["Decision"] for r in rows}, {"HOLD"})
            self.assertEqual(rows[0]["Method"], "Square")
            self.assertEqual(rows[0]["Candidate register row"], "7")
            self.assertEqual(rows[1]["Candidate register row"], "")
            self.assertEqual(rows[2]["Receipt USD"], "")
            self.assertIn("unassigned", rows[-1]["Review"])
            summary = json.loads((target / "manifest.json").read_text())
            self.assertEqual(summary["total_before_review"], "61.00")
            self.assertEqual(summary["imported"], 0)
            with self.assertRaises(FileExistsError):
                build(source, target)
            sheet("Payments", {})
            with self.assertRaises(ValueError):
                build(source, source / "other")


if __name__ == "__main__":
    unittest.main()
