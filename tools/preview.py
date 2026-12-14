"""Read-only review of GT exports. Output contains row numbers, never field values."""
import csv, sys
from pathlib import Path
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation

def read(tab):
    with (Path(sys.argv[1]) / ('GT Parking Management System - '+tab+'.csv')).open(encoding='utf-8-sig', newline='') as stream:
        rows = list(csv.reader(stream))
    assert rows[2][1].strip()==tab and len(rows)>=6
    return [(i,[x.strip() for x in r]) for i,r in enumerate(rows[6:],7) if any(r)]

def date(value):
    for fmt in ('%m/%d/%Y','%m/%d/%y','%m/%d/%Y %H:%M:%S','%Y-%m-%d'):
        try: return datetime.strptime(value,fmt)
        except ValueError: pass

def amount(x):
    try:
        v=Decimal(x.replace('$','').replace(',',''))
        return v.is_finite() and v>0 and v==v.quantize(Decimal('.01'))
    except InvalidOperation: return False

def review(title,rows,key,check):
    keys=Counter(key(r) for _,r in rows if key(r))
    print('\n##',title,'-',len(rows),'rows')
    for i,r in rows:
        issues=[message for ok,message in check(r) if not ok]
        if not key(r): issues.append('missing key')
        elif keys[key(r)]>1: issues.append('duplicate candidate')
        print('-',i,' / '.join(issues) or 'review against original')

print('# Private migration preview\n\nNo rows written. All rows held for reconciliation. Numbers refer to spreadsheet rows.')
spots=read('Parking Spots')
visible=[(i,r) for i,r in spots if r[1]]
numbers=Counter(r[1] for _,r in visible)
print('\nSpace numbers match 1-130 exactly:', numbers==Counter(map(str,range(1,131))))
stays=[(i,r) for i,r in spots if any(r[27:40]) or r[41] or r[43]]
ids=Counter(r[26] for _,r in stays if r[26])
index={r[26]:r[27] for _,r in stays}
review('Parking Spots, right register',stays,lambda r:r[26],lambda r:[
(r[27] in numbers,'invalid space'),(r[28],'missing customer'),(date(r[32]),'check arrival'),(date(r[33]),'check departure'),(amount(r[35]),'review price'),(not r[41],'reconcile previous receipts')])
review('Parking Spots, occupied snapshot',[(i,r) for i,r in visible if r[2]=='Occupied'],lambda r:r[15],lambda r:[
(ids[r[15]]==1 and index.get(r[15])==r[1],'verify stay link'),(r[3],'missing name'),(r[8],'open-ended, confirm'),(r[10],'missing price')])
review('Reservations',[(i,r) for i,r in read('Reservations') if any(r[2:9])],lambda r:r[1],lambda r:[
(r[6] in numbers,'historical spot unassigned' if not r[6] else 'invalid spot'),(date(r[4]) and date(r[5]) and date(r[4])<date(r[5]),'review dates'),(amount(r[7]),'review price'),(r[8]!='Checked In','reconcile with stays')])
review('Payments',read('Payments'),lambda r:tuple(r[j] for j in (7,1,4,5)),lambda r:[
(ids[r[7]]==1 and index.get(r[7])==r[3],'verify stay and space'),(amount(r[4]),'missing or invalid receipt'),(date(r[1]),'check date'),(r[5] in ('Cash','Zelle','Square','Card'),'verify method'),(r[6],'missing employee')])
review('Monthly Customers',read('Monthly Customers'),lambda r:r[7],lambda r:[
(ids[r[7]]==1 and index.get(r[7])==r[2],'verify stay link'),(amount(r[3]) and date(r[4]),'review terms'),(False,'confirm billing separately')])
for tab in ['Customers','Expenses','Incident Reports']:
    print('\n',tab,len(read(tab)),'rows held')
print('\nCard maps to Square. Dashboard is a summary only. Never post balances or paid-to-date totals as transactions.')
