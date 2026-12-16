"""Read-only cross-check of a private review packet against the original exports."""
import csv
import json
import sys
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory

from reconcile import build, money


def dollars(value):
    return "Unknown" if value is None else f"${value:,.2f}"


def required(value):
    number = money(value)
    if number is None:
        raise ValueError("Invalid or missing required amount. Check source columns.")
    return number


def summarize(rows, price, paid, balance):
    charges = collected = due = credit = Decimal(0)
    unknown = 0
    lines = []
    for index, row in rows:
        charge = required(row[price]) if row[price] else None
        received = required(row[paid]) if row[paid] else None
        stated = required(row[balance]) if row[balance] else None
        net = None
        if charge is None or received is None:
            unknown += 1
            status = "Hold missing price or payment"
        else:
            charges += charge
            collected += received
            net = charge - received
            due += max(0, net)
            credit += max(0, -net)
            if stated != net:
                status = "Check recorded balance"
            elif net < 0:
                status = "Review credit"
            else:
                status = "Open" if net else "Settled in source"
        space = row[27 if price == 35 else 1]
        if not space.isdecimal():
            space = "Unassigned"
        values = " | ".join(map(dollars, (charge, received, net, stated)))
        lines.append(f"| {index} | {space} | {values} | {status} |")
    return due, [
        f"Priced rows with paid amounts show {dollars(charges)} in charges and "
        f"{dollars(collected)} paid. Open balances total **{dollars(due)}**. "
        f"Credits total {dollars(credit)}. Incomplete rows excluded from totals — {unknown}.",
        "",
        "| Sheet row | Space | Charge | Paid | Calculated | Recorded | Review |",
        "| --- | --- | ---: | ---: | ---: | ---: | --- |",
        *lines,
    ]


def identity(key, space, register, snapshot):
    # A move can change the space. It cannot change the identity of a stay.
    if not key:
        return "Missing ID"
    for label, rows, column, bay in [
        ("Register", register, 26, 27), ("Snapshot", snapshot, 15, 1)
    ]:
        matches = [(i, r[bay]) for i, r in rows if r[column] == key]
        if len(matches) > 1:
            return "Ambiguous " + label.lower() + " ID"
        if matches:
            index, recorded = matches[0]
            suffix = "" if space and recorded == space else " (verify space)"
            return f"{label} row {index}{suffix}"
    return "No matching ID"


def report(source, packet):
    if packet.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Keep review files outside the repository.")
    # Rebuild privately to check every input hash, the inventory and column layout.
    with TemporaryDirectory(dir=packet) as folder:
        check = Path(folder) / "check"
        build(source, check)
        manifest = json.loads((check / "manifest.json").read_text())
        if manifest != json.loads((packet / "manifest.json").read_text()):
            raise ValueError("The exports changed. Start a new private review.")

        def read(path):
            with path.open(encoding="utf-8-sig", newline="") as stream:
                return [[v.strip() for v in row] for row in csv.reader(stream)]

        candidates = read(check / "review.csv")[1:]

    def export(tab):
        return read(source / ("GT Parking Management System - " + tab + ".csv"))

    spots = export("Parking Spots")
    expected = {10: "Amount Due", 11: "Amount Paid", 12: "Outstanding Balance",
                35: "Amount Due", 46: "Amount Paid", 47: "Outstanding Balance"}
    if any(spots[5][i] != name for i, name in expected.items()):
        raise ValueError("Check balance column layout.")
    dashboard = export("Dashboard")
    if dashboard[14][7] != "Outstanding Balance" or dashboard[5][1] != "As of Date":
        raise ValueError("Check dashboard layout.")
    control = required(dashboard[14][11])
    date = dashboard[5][7]
    lines = [
        f"# Outstanding balances as of {date}", "",
        f"Dashboard L15 shows **{dollars(control)}**. Compare each view independently. "
        "These are overlapping records. Never add the two views together.", "",
        "All rows remain on hold. Reservation quotes, monthly rates and missing prices "
        "do not establish a new debt. Confirm later receipts separately.", "",
    ]
    for tab, columns in [("Stay register", (35, 46, 47)), ("Occupied snapshot", (10, 11, 12))]:
        selected = [(int(r[1]), spots[int(r[1]) - 1]) for r in candidates if r[0] == tab]
        total, details = summarize(selected, *columns)
        lines.extend([f"## {tab}", "", *details, "",
                      f"Difference from dashboard — {dollars(total - control)}", ""])

    prior = sum(required(spots[int(r[1])-1][41]) for r in candidates
                if r[0] == "Stay register" and spots[int(r[1])-1][41])
    payments = export("Payments")
    register = [(int(r[1]), spots[int(r[1])-1]) for r in candidates if r[0] == "Stay register"]
    snapshot = [(int(r[1]), spots[int(r[1])-1]) for r in candidates if r[0] == "Occupied snapshot"]
    lines.extend(["## Receipt evidence", "",
                  f"Parking Spots AP contains {dollars(prior)} already recorded as paid. "
                  "Do not post these amounts again.",
                  f"Positive Payments column E entries total {dollars(required(manifest['total_before_review']))} "
                  "before review across the full export. A candidate match does not authorize posting.", "",
                  "| Payments row | Receipt | Method | Stay ID evidence | Review |",
                  "| --- | ---: | --- | --- | --- |"])
    for tab, index, _, match, flags, amount, method, *_ in candidates:
        if tab == "Payments" and amount:
            payment = payments[int(index)-1]
            evidence = identity(payment[7], payment[3], register, snapshot)
            lines.append(f"| {index} | {dollars(required(amount))} | {method} | {evidence} | {flags} |")
    with (packet / "balances.md").open("x", encoding="utf8") as output:
        output.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    report(Path(sys.argv[1]), Path(sys.argv[2]))
