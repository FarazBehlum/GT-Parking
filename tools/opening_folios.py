"""Resolve reviewed agreement amounts separately from source-only balance totals."""
from decimal import Decimal
import json
from pathlib import Path
import sys

from agreements import load
from reconcile import money


def amount(value):
    parsed = money(value)
    if parsed is None or parsed < 0:
        raise ValueError("Expected a nonnegative amount in dollars")
    return parsed


def folio(agreed, paid, discount=None):
    agreed, paid = amount(agreed), amount(paid)
    deduction = Decimal("0.00")
    if discount is not None:
        deduction = amount(discount["amount"])
        if not all(discount.get(key, "").strip() for key in ("reason", "recorded_by", "recorded_at")):
            raise ValueError("A discount needs a reason, employee and timestamp")
        if deduction > agreed:
            raise ValueError("Discount exceeds agreed amount")
    net = agreed - deduction - paid
    return dict(agreed=str(agreed), paid=str(paid), discount=discount,
                balance=str(net), status="open" if net > 0 else "credit" if net < 0 else "settled")


def opening(source, packet):
    if packet.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Use a private review folder")
    hashes, sheets = load(source, packet)
    review = json.loads((packet / "opening_review.json").read_text(encoding="utf8"))
    if hashes != review["source_sha256"]:
        raise ValueError("Review does not match exports")
    result = {}
    for item in review["approved"]:
        key = item["legacy_id"]
        matches = [(i, r) for i, r in sheets["Parking Spots"] if r[26] == key and r[27]]
        if not key or key in result or len(matches) != 1:
            raise ValueError("Missing or duplicate stay ID")
        index, row = matches[0]
        rate = row[35]
        monthly = item.get("monthly_row")
        if monthly is not None:
            agreement = dict(sheets["Monthly Customers"])[monthly]
            if row[34] != "Monthly" or agreement[7] != key or agreement[2] != row[27]:
                raise ValueError("Resolve monthly identity mismatch first")
            rate = agreement[3]
        result[key] = dict(register_row=index, monthly_row=monthly, space=row[27],
                           source_charge=row[35], **folio(rate, row[46], item.get("discount")))
    due = sum((max(Decimal(r["balance"]), 0) for r in result.values()), Decimal("0.00"))
    with (packet / "opening_folios.json").open("x", encoding="utf8") as stream:
        json.dump(dict(folios=result, reviewed_due=str(due), imported=False), stream, indent=2)


if __name__ == "__main__":
    opening(Path(sys.argv[1]), Path(sys.argv[2]))
