"""울산산업고 스쿨버스 데이터 빌드
data/routes.csv + data/stops.csv  ->  site/data.js (+ 도로 경로 계산)

사용법:  python tools/build_data.py
  - CSV는 엑셀로 열어 수정해도 됩니다 (UTF-8 BOM).
  - 도로 경로는 OSRM 공개 서버로 계산하며, 실패하면 직선으로 이어 줍니다.
"""
import csv, json, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCHOOL = {"name": "울산산업고등학교", "address": "울산광역시 울주군 언양읍",
          "lat": 35.55327, "lng": 129.11613, "arrive": "08:30"}
META = {"title": "2026 울산산업고 통학버스 노선", "validFrom": "2026-03-03",
        # 공유 링크에 쓸 주소 (온.한국 단축 주소 → GitHub Pages로 302 이동, #뒤 값은 유지됨)
        "shareUrl": "https://온.한국/산업고스쿨"}

def read(name):
    with open(ROOT / "data" / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))

def osrm(coords):
    path = ";".join(f"{lng},{lat}" for lat, lng in coords)
    url = f"https://router.project-osrm.org/route/v1/driving/{path}?overview=full&geometries=geojson"
    req = urllib.request.Request(url, headers={"User-Agent": "schoolbus-map-builder"})
    with urllib.request.urlopen(req, timeout=60) as r:
        rt = json.load(r)["routes"][0]
    line = [[round(lat, 5), round(lng, 5)] for lng, lat in rt["geometry"]["coordinates"]]
    return line, round(rt["distance"] / 1000, 1)

def main():
    stops = read("stops.csv")
    routes = []
    for r in read("routes.csv"):
        rid = int(r["호차"])
        ss = [{"no": int(s["번호"]), "name": s["정류장"].strip(), "note": s["부가설명"].strip() or None,
               "time": s["시간"].strip(), "lat": float(s["위도"]), "lng": float(s["경도"]),
               "approx": s["위치확인"].strip() != "확인",
               "addr": (s.get("주소") or "").strip() or None,
               "ars": (s.get("정류장번호") or "").strip() or None}
              for s in stops if int(s["호차"]) == rid]
        ss.sort(key=lambda s: s["time"])
        item = {"id": rid, "name": f"{rid}호차", "area": r["지역"], "capacity": int(r["정원"]),
                "color": r["색상"], "memo": r["비고"].strip() or None, "stops": ss}
        coords = [(s["lat"], s["lng"]) for s in ss] + [(SCHOOL["lat"], SCHOOL["lng"])]
        try:
            item["path"], item["distanceKm"] = osrm(coords)
            print(f"{item['name']}: 정류장 {len(ss)}곳, {item['distanceKm']}km")
        except Exception as e:
            print(f"{item['name']}: 도로 경로 실패({e}) → 직선", file=sys.stderr)
            item["path"], item["distanceKm"] = [list(c) for c in coords], None
        routes.append(item)
        time.sleep(1.2)
    out = {**META, "school": SCHOOL, "updated": time.strftime("%Y-%m-%d"), "routes": routes}
    js = "window.BUS_DATA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "site" / "data.js").write_text(js, encoding="utf-8")
    print("저장 완료:", ROOT / "site" / "data.js")

if __name__ == "__main__":
    main()
