"""Prepare private, review-only agreement evidence from fingerprinted exports."""
import csv
import hashlib
import io
import json
import sys
from datetime import datetime
from pathlib import Path

from reconcile import money


def parse(value):
    return datetime.strptime(value, "%m/%d/%Y").date() if value else None


def rollover(start, end):
    if start and end and start.month == 12 and end.month == 1 and start.year == end.year:
        return end.replace(year=start.year + 1)
    return None


def load(source, packet):
    hashes = json.loads((packet / "manifest.json").read_text())["source_sha256"]
    if len(hashes) != 8:
        raise ValueError("Expected all eight exports")
    sheets = {}
    for tab, digest in hashes.items():
        path = source / ("GT Parking Management System - " + tab + ".csv")
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Export changed. Prepare a fresh review.")
        rows = csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""))
        sheets[tab] = [(i, [v.strip() for v in row]) for i, row in enumerate(rows, 1)
                       if i > 6 and any(v.strip() for v in row)]
    return hashes, sheets


def inspect(sheets):
    dates, missing, monthly, conflicts = [], [], [], []

    def check(tab, cell, start, end, quote=None):
        a, b = parse(start), parse(end)
        if not b or not a or b >= a:
            return
        proposed = rollover(a, b)
        days = (proposed - a).days if proposed else None
        amount = money(quote) if quote else None
        dates.append(dict(source=tab, cell=cell, start=start, original=end,
                          proposed=proposed.isoformat() if proposed else None,
                          days=days, matches_standard_quote=(
                              days * 30 == amount if days and amount is not None else None)))

    for i, row in sheets["Reservations"]:
        if row[4]:
            check("Reservations", f"F{i}", row[4], row[5], row[7])

    # Same-name windows are a review hint only. Never merge by name.
    windows = []
    for i, row in sheets["Reservations"]:
        name = " ".join(row[2].casefold().split())
        a, b = parse(row[4]), parse(row[5])
        if not name or not a or not b or row[8] not in ("Confirmed", "Checked In"):
            continue
        b = rollover(a, b) or b
        if b < a:
            continue
        for j, other, start, end in windows:
            if name == other and start <= b and a <= end:
                conflicts.append(dict(reservations=[j, i], issue="Same name and overlapping dates after proposed corrections"))
        windows.append((i, name, a, b))

    spots = sheets["Parking Spots"]
    register = [(i, r) for i, r in spots if any(r[27:40]) or r[41] or r[43]]
    occupied = [(i, r) for i, r in spots if r[2] == "Occupied"]
    for label, records, space, key, start, kind, price in [
        ("Register", register, 27, 26, 32, 34, 35),
        ("Snapshot", occupied, 1, 15, 7, 9, 10),
    ]:
        for i, r in records:
            cell = ("AH" if label == "Register" else "I") + str(i)
            check("Parking Spots", cell, r[start], r[start+1])
            entry = dict(view=label, row=i, space=r[space], legacy_id=r[key],
                         arrival=r[start], departure=r[start+1], type=r[kind],
                         charge=r[price] or None)
            if money(r[price]) is None:
                missing.append(entry)
            if r[kind] == "Monthly":
                monthly.append(entry)
    for i, r in register:
        matches = [(j, s) for j, s in spots if r[26] and r[26] == s[15]]
        if len(matches) != 1:
            conflicts.append(dict(register=i, issue="Missing or ambiguous snapshot ID"))
            continue
        j, s = matches[0]
        if s[2] != "Occupied" and r[32]:
            continue
        fields = [name for name, a, b in [
            ("space", r[27], s[1]), ("arrival", r[32], s[7]),
            ("departure", r[33], s[8]), ("charge", money(r[35]), money(s[10]))
        ] if a != b]
        if s[2] != "Occupied" and not r[32]:
            fields.append("missing arrival on inactive record")
        if fields:
            conflicts.append(dict(register=i, snapshot=j, differences=fields))

    for i, r in sheets["Monthly Customers"]:
        if not any(r[1:6]):
            continue
        matches = [(j, s) for j, s in register if r[7] and s[26] == r[7]]
        reference = matches[0][1][32] if len(matches) == 1 else ""
        # A matching occupied space may suggest a year, never a confirmed identity.
        hints = [s[7] for _, s in occupied if s[1] == r[2] and s[9] == "Monthly"]
        if not reference and len(hints) == 1:
            reference = hints[0]
        check("Monthly Customers", f"E{i}", reference, r[4])
        monthly.append(dict(view="Monthly Customers", row=i, space=r[2], legacy_id=r[7],
                            rate=r[3] or None, due=r[4], register_row=(
                                matches[0][0] if len(matches) == 1 else None)))
    return dict(date_review=dates, unpriced_evidence=missing, monthly_evidence=monthly,
                conflicts=conflicts, imported=False)


def prepare(source, packet):
    if packet.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Keep reviews outside the repository")
    hashes, sheets = load(source, packet)
    result = inspect(sheets)
    with (packet / "agreements.json").open("x", encoding="utf8") as stream:
        json.dump(dict(source_sha256=hashes, **result), stream, indent=2)


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), Path(sys.argv[2]))
