"""정류장 좌표 → 주소 (OpenStreetMap Nominatim 역지오코딩, 1초 1건).
결과를 data/stops.csv 의 '주소' 열에 채운다. 이미 값이 있으면 건드리지 않음.
"""
import csv, json, time, urllib.parse, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
P = ROOT / "data/stops.csv"

def fmt(a):
    parts = ["울산광역시"]
    for k in ("borough", "city_district", "county"):        # 구/군
        if a.get(k): parts.append(a[k]); break
    for k in ("town", "village"):                            # 읍/면
        if a.get(k) and a[k] not in parts: parts.append(a[k]); break
    road, num = a.get("road"), a.get("house_number")
    if road:
        parts.append(road + (f" {num}" if num else ""))
    else:
        for k in ("quarter", "suburb", "neighbourhood"):
            if a.get(k): parts.append(a[k]); break
    return " ".join(parts)

def rev(lat, lng):
    q = urllib.parse.urlencode({"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 18,
                                "addressdetails": 1, "accept-language": "ko"})
    req = urllib.request.Request("https://nominatim.openstreetmap.org/reverse?" + q,
                                 headers={"User-Agent": "schoolbus-map-builder"})
    return json.load(urllib.request.urlopen(req, timeout=30)).get("address", {})

rows = list(csv.DictReader(open(P, encoding="utf-8-sig", newline="")))
for r in rows:
    if r.get("주소"): continue
    try:
        r["주소"] = fmt(rev(r["위도"], r["경도"]))
    except Exception as e:
        r["주소"] = ""; print("실패", r["정류장"], e)
    print(r["호차"], r["번호"], r["정류장"], "→", r["주소"])
    time.sleep(1.1)
fields = list(rows[0].keys())
with open(P, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields, lineterminator="\r\n"); w.writeheader(); w.writerows(rows)
