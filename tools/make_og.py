"""카카오톡·SNS 링크 미리보기 이미지(site/og.png, 1200x630) 생성."""
import csv
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parent.parent
F = "C:/Windows/Fonts/"
W, H = 1200, 630
img = Image.new("RGB", (W, H), "#FFFFFF")
d = ImageDraw.Draw(img)
with open(ROOT / "data/routes.csv", encoding="utf-8-sig") as f:
    routes = list(csv.DictReader(f))
f_small = ImageFont.truetype(F + "malgunbd.ttf", 40)
f_big = ImageFont.truetype(F + "malgunbd.ttf", 104)
f_sub = ImageFont.truetype(F + "malgun.ttf", 36)
f_num = ImageFont.truetype(F + "malgunbd.ttf", 34)
x0 = 90
d.text((x0, 110), "울산산업고등학교", font=f_small, fill="#4D4D4D")
d.text((x0, 168), "스쿨버스 노선도", font=f_big, fill="#111111")
# 노선 색 띠
bw, gap, y = (W - 2 * x0 - 6 * 8) / 7, 8, 330
for i, r in enumerate(routes):
    xa = x0 + i * (bw + gap)
    d.rectangle([xa, y, xa + bw, y + 12], fill=r["색상"])
# 호차 번호 원
y2 = 400
for i, r in enumerate(routes):
    cx = x0 + 34 + i * 92
    d.ellipse([cx - 34, y2, cx + 34, y2 + 68], fill=r["색상"])
    t = r["호차"]; tw = d.textlength(t, font=f_num)
    light = sum(int(r["색상"][k:k + 2], 16) * w for k, w in ((1, .299), (3, .587), (5, .114))) > 160
    d.text((cx - tw / 2, y2 + 10), t, font=f_num, fill="#111" if light else "#FFF")
d.text((x0, 520), "노선 · 정류장 · 시간을 지도에서 확인하세요", font=f_sub, fill="#8A8A86")
img.save(ROOT / "site/og.png", optimize=True)
print("saved", ROOT / "site/og.png")
