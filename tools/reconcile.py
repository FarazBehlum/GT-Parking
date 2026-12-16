"""Build a local, read-only migration review. Never submits records or payments."""
import csv
import hashlib
import json
import sys
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path


def money(value):
    try:
        n = Decimal(value.replace("$", "").replace(",", "").strip())
        if n.is_finite() and n == n.quantize(Decimal(".01")):
            return n
    except InvalidOperation:
        pass
    return None


def build(source, output):
    if output.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Choose a new private directory outside the repository.")
    manifest = {}
    rows = {}
    for tab, headers in {
        "Parking Spots": {1:"Spot Number",15:"Stay ID",26:"Stay ID",27:"Spot Number",41:"Previously Recorded Paid"},
        "Reservations": {1:"Reservation ID",6:"Assigned Spot",8:"Reservation Status"},
        "Payments": {1:"Payment Date",4:"Total Paid",5:"Payment Method",6:"Employee Name",7:"Stay ID"},
        "Monthly Customers": {2:"Spot Number",7:"Stay ID"},
        "Customers": {1:"Customer Name"},
        "Expenses": {4:"Amount"},
        "Incident Reports": {4:"Incident Description"},
        "Dashboard": {},
    }.items():
        path = source / ("GT Parking Management System - " + tab + ".csv")
        raw = path.read_bytes()
        manifest[tab] = hashlib.sha256(raw).hexdigest()
        data = list(csv.reader(raw.decode("utf-8-sig").splitlines(keepends=True)))
        if not headers:
            continue
        if len(data)<6 or any(len(data[5])<=i or data[5][i].strip()!=h for i,h in headers.items()):
            raise ValueError("Unexpected column layout in " + tab)
        rows[tab] = [(i,[v.strip() for v in r]+[""]*max(0,len(data[5])-len(r)))
                     for i,r in enumerate(data[6:],7) if any(v.strip() for v in r)]
    spots = rows["Parking Spots"]
    if Counter(r[1] for _,r in spots if r[1]) != Counter(map(str,range(1,131))):
        raise ValueError("Space map does not match the expected inventory.")
    register = [(i,r) for i,r in spots if any(r[27:40]) or r[41] or r[43]]
    keys = defaultdict(list)
    for i,r in register:
        if r[26]:
            keys[r[26]].append((i,r[27]))
    def match(key, space):
        if not key or len(keys[key]) != 1:
            return ""
        i,spot = keys[key][0]
        return i if space and space == spot else ""
    review = []
    def hold(tab,i,row,candidate="",issue="",value="",tender=""):
        digest = hashlib.sha256(json.dumps([tab,row],ensure_ascii=False).encode()).hexdigest()
        review.append([tab,i,digest,candidate,issue or "Review source",value,tender,"HOLD","",""])
    totals = defaultdict(Decimal)
    paid = defaultdict(Decimal)
    seen = Counter(tuple(r[j] for j in (7,1,4,5)) for _,r in rows["Payments"] if r[4])
    for i,r in rows["Payments"]:
        amount = money(r[4])
        method = {"Card":"Square","Square":"Square","Cash":"Cash","Zelle":"Zelle"}.get(r[5],"Unknown")
        link = match(r[7],r[3])
        if amount is None or amount<=0:
            hold("Payments",i,r,link,"No positive receipt amount. Exclude from receipts")
            continue
        issues = []
        if not link:
            issues.append("Check stay ID and space")
        else:
            paid[link] += amount
        if not r[6]:
            issues.append("Identify employee")
        if method=="Unknown":
            issues.append("Confirm method")
        if not r[1]:
            issues.append("Missing date")
        if seen[tuple(r[j] for j in (7,1,4,5))]>1:
            issues.append("Possible duplicate")
        totals[method]+=amount
        hold("Payments",i,r,link," / ".join(issues),str(amount),method)
    for i,r in register:
        issues = []
        if not match(r[26],r[27]):
            issues.append("Check stay ID and space")
        if not r[32] or not r[33]:
            issues.append("Confirm stay dates")
        if money(r[35]) is None:
            issues.append("Price pending")
        if money(r[41]):
            issues.append("Reconcile previous receipts separately")
        if money(r[46]) != paid[i]:
            issues.append("Register paid differs from linked receipts")
        hold("Stay register",i,r[26:],i," / ".join(issues))
    for i,r in spots:
        if r[2]=="Occupied":
            link=match(r[15],r[1])
            hold("Occupied snapshot",i,r[1:22],link,"Compare snapshot only" if link else "Check stay ID and space")
    for i,r in rows["Reservations"]:
        if any(r[2:9]):
            flags=[]
            if not r[6]:
                flags.append("Historical space unassigned")
            if r[8]=="Checked In":
                flags.append("Check for existing stay")
            hold("Reservations",i,r,issue=" / ".join(flags))
    for i,r in rows["Monthly Customers"]:
        hold("Monthly Customers",i,r,match(r[7],r[2]),"Confirm billing and anniversary. No collection")
    for tab in ("Customers","Expenses","Incident Reports"):
        for i,r in rows[tab]:
            hold(tab,i,r)
    output.mkdir(parents=True,exist_ok=False)
    with (output/"review.csv").open("w",encoding="utf-8-sig",newline="") as f:
        writer=csv.writer(f)
        writer.writerow(["Source","Sheet row","SHA256","Candidate register row","Review","Receipt USD","Method","Decision","Verified target ID","Reviewer notes"])
        writer.writerows(review)
    (output/"manifest.json").write_text(json.dumps({"source_sha256":manifest,"rows_held":len(review),
        "positive_receipts_before_review":{k:str(v) for k,v in totals.items()},
        "total_before_review":str(sum(totals.values())),"imported":0},indent=2),encoding="utf-8")
    print("Private review saved. No records imported.")


if __name__ == "__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
