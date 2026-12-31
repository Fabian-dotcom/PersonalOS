import traceback, urllib.request
try:
    print(urllib.request.urlopen('http://localhost:8000/export').read()[:300])
except Exception:
    traceback.print_exc()
import urllib.request
try:
    body = urllib.request.urlopen('http://localhost:8000/export').read()
except urllib.error.HTTPError as e:
    print(e.read()[:2000].decode())
