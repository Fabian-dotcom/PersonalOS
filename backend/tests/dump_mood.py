import sqlite3
c = sqlite3.connect(r'backend\server\data\phase25.db')
for r in c.execute("select id, metric, value, source, revision from entries where metric='mood' and date='2027-01-01'"):
    print(r)
