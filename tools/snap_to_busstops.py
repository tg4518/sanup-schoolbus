"""정류장 핀을 실제 시내버스 정류장(정류장 번호 포함)에 맞춘다.

사용법: python tools/snap_to_busstops.py <OSM 버스정류장 json> [--apply]

1) 현재 핀 주변의 실제 버스정류장 후보를 모은다 (OpenStreetMap, 공공데이터포털 출처 정류장 번호 포함)
2) 정류장 이름·부가설명과 후보 이름이 얼마나 비슷한지 점수를 매긴다
3) 앞 정류장 → 다음 정류장 실제 도로 경로(OSRM)를 구해, 그 길 위에 있고
   버스 진행 방향 '오른쪽'에 있는 후보만 남긴다 (한국은 우측 통행: 길 건너편 짝 정류장 제외)
4) 결과를 data/snap_report.csv 로 저장. --apply 를 주면 '확실'한 곳만 stops.csv 에 반영
"""
import csv, json, math, re, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STOPS = ROOT / "data/stops.csv"
REPORT = ROOT / "data/snap_report.csv"
SCHOOL = (35.55327, 129.11613)

def dist(a, b):
    R = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    return 2 * R * math.asin(math.sqrt(math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2))

def xy(p, o):  # 위경도 → 기준점 o 기준 미터 좌표 (x=동, y=북)
    return ((p[1] - o[1]) * 111320 * math.cos(math.radians(o[0])), (p[0] - o[0]) * 110540)

def osrm(*pts):
    coords = ";".join(f"{q[1]},{q[0]}" for q in pts)
    url = f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson"
    req = urllib.request.Request(url, headers={"User-Agent": "schoolbus-map-builder"})
    for _ in range(3):
        try:
            r = json.load(urllib.request.urlopen(req, timeout=30))
            return [(c[1], c[0]) for c in r["routes"][0]["geometry"]["coordinates"]]
        except Exception:
            time.sleep(2)
    return list(pts)

def side_of(path, p):
    """경로에서 p까지 거리(m)와, p가 진행방향 오른쪽이면 +1 / 왼쪽이면 -1"""
    best = (1e9, 0)
    for a, b in zip(path, path[1:]):
        ax, ay = xy(a, p); bx, by = xy(b, p)
        vx, vy = bx - ax, by - ay
        L2 = vx * vx + vy * vy
        if L2 < 1e-6: continue
        t = max(0, min(1, (-ax * vx - ay * vy) / L2))
        cx, cy = ax + t * vx, ay + t * vy
        d = math.hypot(cx, cy)
        if d < best[0]:
            cross = vx * (0 - ay) - vy * (0 - ax)  # 진행벡터 × (a→p)
            best = (d, -1 if cross > 0 else 1)
    return best

STRIP = r"(정류장|정류소|버스|직행|앞|건너편|맞은편|입구|정문|후문|종점|사거리|\s)"
def norm(t): return re.sub(STRIP, "", t or "")
def toks(text):
    return {t for t in (norm(x) for x in re.split(r"[\s·,()]+", text or "")) if len(t) >= 2}
def match(t, cn):
    if t == cn: return 3
    if t in cn or cn in t: return 2 if min(len(t), len(cn)) >= 3 else 1
    return 0
def name_score(stop, cand):
    cn = norm(cand)
    if not cn: return 0
    whole = norm(stop["정류장"])
    best = max([match(whole, cn)] + [match(t, cn) for t in toks(stop["정류장"])])
    best = max([best] + [min(1, match(t, cn)) for t in toks(stop["부가설명"])])
    return best

def main():
    bs = [e for e in json.load(open(sys.argv[1], encoding="utf-8"))["elements"] if e.get("tags", {}).get("ref")]
    rows = list(csv.DictReader(open(STOPS, encoding="utf-8-sig", newline="")))
    by_route = {}
    for r in rows: by_route.setdefault(r["호차"], []).append(r)
    report = []
    used = {}
    for rid, stops in by_route.items():
        for i, s in enumerate(stops):
            p = (float(s["위도"]), float(s["경도"]))
            prev = (float(stops[i - 1]["위도"]), float(stops[i - 1]["경도"])) if i > 0 else None
            nxt = (float(stops[i + 1]["위도"]), float(stops[i + 1]["경도"])) if i + 1 < len(stops) else SCHOOL
            # '앞 정류장 → 이 핀 → 다음 정류장' 경로: 핀이 길 건너편에 있어도 OSRM이 가까운 도로로 붙여
            # 버스가 지나는 도로와 진행 방향을 얻는다
            path = osrm(prev, p, nxt) if prev else osrm(p, nxt)
            time.sleep(1)
            radius = 900 if s["위치확인"] != "확인" else 500
            cands = []
            for e in bs:
                q = (e["lat"], e["lon"])
                d = dist(p, q)
                if d > radius: continue
                dr, sd = side_of(path, q)
                sc = name_score(s, e["tags"]["name"])
                cands.append(dict(name=e["tags"]["name"], ref=e["tags"]["ref"], lat=e["lat"], lng=e["lon"],
                                  d=round(d), droute=round(dr), side=sd, score=sc))
            on_route = [c for c in cands if c["droute"] <= 30 and c["side"] == 1 and c["ref"] not in used.get(rid, set())]
            named = sorted([c for c in on_route if c["score"] >= 2], key=lambda c: (-c["score"], c["d"]))
            if named:
                pick, level = named[0], ("확실" if named[0]["d"] <= 250 else "확인 필요")
                why = "이름 일치 + 진행방향 오른쪽"
            else:
                weak = sorted([c for c in on_route if c["score"] == 1], key=lambda c: c["d"])
                near = sorted(on_route, key=lambda c: c["d"])
                pick = (weak or near or [None])[0]
                level = "확인 필요" if pick else "후보 없음"
                why = "이름 일부 일치" if weak else ("경로 위 가장 가까운 정류장" if near else "")
            others = "; ".join(f"{c['name']}({c['ref']},{c['d']}m,{'오른쪽' if c['side']==1 else '건너편'})"
                               for c in sorted(cands, key=lambda c: (-c["score"], c["d"]))[:4] if c is not pick)
            if pick and level == "확실": used.setdefault(rid, set()).add(pick["ref"])
            report.append({
                "호차": rid, "번호": s["번호"], "정류장": s["정류장"], "판정": level, "근거": why,
                "찾은정류장": pick["name"] if pick else "", "정류장번호": pick["ref"] if pick else "",
                "이동거리m": pick["d"] if pick else "", "위도": pick["lat"] if pick else "", "경도": pick["lng"] if pick else "",
                "다른후보": others,
            })
            print(rid, s["번호"], s["정류장"], "→", level, pick and f"{pick['name']}({pick['ref']}) {pick['d']}m")
    with open(REPORT, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(report[0].keys()), lineterminator="\r\n")
        w.writeheader(); w.writerows(report)
    print("저장:", REPORT)

    if "--apply" in sys.argv:
        idx = {(r["호차"], r["번호"]): r for r in report}
        fields = list(rows[0].keys())
        if "정류장번호" not in fields: fields.insert(fields.index("위치확인") + 1, "정류장번호")
        n = 0
        for s in rows:
            r = idx.get((s["호차"], s["번호"]))
            s.setdefault("정류장번호", "")
            if r and r["판정"] == "확실":
                if float(s["위도"]) != r["위도"] or float(s["경도"]) != r["경도"]:
                    s["주소"] = ""  # 위치가 바뀌면 주소를 다시 찾도록 비움
                s["위도"], s["경도"] = f"{r['위도']:.6f}", f"{r['경도']:.6f}"
                s["정류장번호"], s["위치확인"] = r["정류장번호"], "확인"
                n += 1
        with open(STOPS, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=fields, lineterminator="\r\n")
            w.writeheader(); w.writerows(rows)
        print(f"stops.csv 반영: {n}곳")

if __name__ == "__main__":
    main()
