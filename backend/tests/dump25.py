import sqlite3
c = sqlite3.connect(r'backend\server\data\phase25.db')
print("count:", c.execute("select count(*) from entries where date='2027-01-04'").fetchone())
for r in c.execute("select metric, value, source, revision from entries where date='2027-01-04' order by id limit 8"):
    print(r)
print("conflicts:", c.execute("select entry_id, winner, local_value, server_value from conflict_log").fetchall()[:5])
