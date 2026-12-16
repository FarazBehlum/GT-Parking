"""Apply individually approved year corrections to a new private CSV set."""
import csv
import hashlib
import io
import json
import sys
from datetime import date
from pathlib import Path

from agreements import inspect, load

COLUMNS = {"AH": 33, "I": 8, "E": 4, "F": 5}


def correct(raw, changes):
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline="")))
    for change in changes:
        cell = change["cell"]
        col = cell.rstrip("0123456789")
        row = rows[int(cell[len(col):]) - 1]
        if row[COLUMNS[col]].strip() != change["original"]:
            raise ValueError("Source date changed")
        row[COLUMNS[col]] = date.fromisoformat(change["proposed"]).strftime("%m/%d/%Y")
    stream = io.StringIO(newline="")
    csv.writer(stream).writerows(rows)
    return stream.getvalue().encode("utf-8-sig" if raw.startswith(b"\xef\xbb\xbf") else "utf8")


def copy_dates(source, packet, output, approved):
    if output.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Choose a new private directory outside the repository")
    hashes, sheets = load(source, packet)
    evidence = json.loads((packet / "agreements.json").read_text(encoding="utf8"))
    if evidence != dict(source_sha256=hashes, **inspect(sheets)):
        raise ValueError("Review no longer matches these exports")
    selected = [r for r in evidence["date_review"] if r["cell"] in approved and r["proposed"]]
    if not approved or len(set(approved)) != len(approved) or sorted(
        r["cell"] for r in selected
    ) != sorted(approved):
        raise ValueError("Specify unique proposed date cells from the review")
    output.mkdir(parents=True, exist_ok=False)
    result = {}
    for tab, digest in hashes.items():
        name = "GT Parking Management System - " + tab + ".csv"
        raw = (source / name).read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Source changed during copy")
        changes = [r for r in selected if r["source"] == tab]
        target = output / name
        target.write_bytes(correct(raw, changes) if changes else raw)
        result[tab] = hashlib.sha256(target.read_bytes()).hexdigest()
    audit = dict(original_sha256=hashes, source_sha256=result, applied=selected, imported=False)
    (output / "manifest.json").write_text(json.dumps(audit, indent=2), encoding="utf8")


if __name__ == "__main__":
    copy_dates(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4:])
