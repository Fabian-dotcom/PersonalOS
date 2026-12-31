import sqlite3
c = sqlite3.connect('server/data/lifeos.db')
for r in c.execute("select id, metric, value, source, date from entries where metric='mood' and date='2027-01-01'"):
    print(r)
