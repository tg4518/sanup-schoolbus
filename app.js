(() => {
  "use strict";
  const D = window.BUS_DATA;
  const $ = (s) => document.querySelector(s);
  const panel = $("#panel");
  const mobile = () => innerWidth <= 820;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };

  // ---------- 데이터 준비 ----------
  const isLight = (hex) => {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160;
  };
  const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const allStops = [];
  D.routes.forEach((r) => {
    r.light = isLight(r.color);
    r.first = r.stops[0].time; r.last = r.stops[r.stops.length - 1].time;
    r.arrive = D.school.arrive || null;
    r.stops.forEach((s, i) => { s.route = r; s.idx = i; s.key = `${r.id}-${s.no ?? i}`; allStops.push(s); });
  });
  const byKey = (k) => allStops.find((s) => s.key === k);

  // 초성 검색
  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  const cho = (str) => [...str].map((c) => {
    const code = c.charCodeAt(0) - 0xac00;
    return code >= 0 && code < 11172 ? CHO[Math.floor(code / 588)] : c;
  }).join("");
  const norm = (s) => s.replace(/\s+/g, "").toLowerCase();
  allStops.forEach((s) => { s.hay = norm(s.name + (s.note || "")); s.hayCho = cho(s.hay); });
  const EDIT = new URLSearchParams(location.search).has("edit");
  const LEAD = 120; // 팝업을 핀보다 위로 띄우는 높이(px). 연결선은 placePopup()에서 계산
  const pinNo = (s) => s.no ?? s.idx + 1;
  const isChoQuery = (q) => /^[ㄱ-ㅎ]+$/.test(q);

  // ---------- 지도 ----------
  const map = L.map("map", { zoomControl: false, preferCanvas: false }).setView([D.school.lat, D.school.lng], 11);
  map.attributionControl.setPrefix(false); // "Leaflet" 표기 제거 (OSM 저작권 표기는 라이선스상 유지)
  L.control.zoom({ position: "bottomright" }).addTo(map);
  // 기본 지도: OpenStreetMap (키 불필요, 한글 지명). 다크 모드는 CSS 필터로 반전.
  // 학교 서버에 올릴 때 브이월드(vworld.kr) 무료 키를 받아 아래 URL만 바꾸면 국토부 지도로 교체 가능.
  const tileUrl = () => "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const tiles = L.tileLayer(tileUrl(), {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  const routeLayers = {};
  const markers = {};
  D.routes.forEach((r) => {
    const casing = L.polyline(r.path, { color: "#fff", weight: 8, opacity: 0.9, interactive: false });
    const line = L.polyline(r.path, { color: r.color, weight: 5, opacity: 0.9, lineJoin: "round" });
    line.on("click", () => go({ r: r.id }));
    const group = L.layerGroup([casing, line]).addTo(map);
    r.stops.forEach((s) => {
      const icon = L.divIcon({
        className: "", iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12],
        html: `<div class="stop-pin${r.light ? " light" : ""}${s.approx ? " approx" : ""}" style="--c:${r.color}">${pinNo(s)}</div>`,
      });
      const m = L.marker([s.lat, s.lng], { icon, title: s.name, keyboard: true, riseOnHover: true, draggable: EDIT })
        .bindPopup(() => popupHtml(s), { maxWidth: mobile() ? 264 : 300, minWidth: mobile() ? 250 : 260, autoPanPaddingTopLeft: [16, 8], autoPanPaddingBottomRight: [60, 16],
          // 팝업을 핀에서 LEAD px 위로 띄우고 선으로 연결(핀 주변 지도가 가려지지 않게)
          offset: [0, 7 - LEAD], className: "lead" })
        .bindTooltip(`${s.time} ${s.name}`, { className: "lbl", direction: "top", offset: [0, -12] })
        .on("click", () => go({ r: r.id, s: s.idx }, { fromMap: true }));
      if (EDIT) m.on("dragend", () => {
        const p = m.getLatLng();
        s.lat = +p.lat.toFixed(5); s.lng = +p.lng.toFixed(5); s.approx = false; s.moved = true;
        m.getElement()?.firstElementChild?.classList.remove("approx");
        toast(`${s.name} 위치를 옮겼어요 (${s.lat}, ${s.lng})`);
        renderEditBar();
      });
      m.addTo(group);
      markers[s.key] = m;
    });
    routeLayers[r.id] = { group, line, casing };
  });

  const schoolIcon = L.divIcon({
    className: "", iconSize: [44, 44], iconAnchor: [22, 22],
    html: `<div class="school-pin"><svg viewBox="0 0 24 24"><path d="M12 3 1 9l11 6 9-4.9V17h2V9L12 3Zm-6 9.7V16c0 1.7 2.7 3.5 6 3.5s6-1.8 6-3.5v-3.3l-6 3.3-6-3.3Z"/></svg></div>`,
  });
  const schoolMarker = L.marker([D.school.lat, D.school.lng], { icon: schoolIcon, zIndexOffset: 1000, title: D.school.name })
    .bindPopup(`<p class="pp-name">${esc(D.school.name)}</p><p class="pp-note">${esc(D.school.address)}${D.school.arrive ? `<br>모든 호차 ${D.school.arrive} 도착` : ""}</p>
      <div class="pp-actions"><a class="wide" target="_blank" rel="noopener" href="https://map.kakao.com/link/to/${encodeURIComponent(D.school.name)},${D.school.lat},${D.school.lng}">카카오맵 길찾기</a></div>`)
    .addTo(map);

  let meMarker = null, meLatLng = null;

  // ---------- 팝업 ----------
  function minutesLeft(t) {
    const now = new Date();
    if (now.getDay() === 0 || now.getDay() === 6) return null;
    const diff = toMin(t) - (now.getHours() * 60 + now.getMinutes());
    return diff >= 0 && diff <= 120 ? diff : null;
  }
  function popupHtml(s) {
    const r = s.route, left = minutesLeft(s.time);
    const fav = store.get("myStop") === s.key;
    const nm = encodeURIComponent(s.name);
    return `<div class="pp-head"><span class="rbadge${r.light ? " light" : ""}" style="--c:${r.color}">${r.name}</span>
        <p class="pp-name">${esc(s.name)}</p></div>
      <div class="pp-sub"><b class="pp-time">${s.time}</b>${left != null ? `<span class="pp-left">${left === 0 ? "곧 출발" : left + "분 남음"}</span>` : ""}${s.ars ? `<span class="pp-ars" title="정류장 번호 · 카카오맵/네이버지도에서 검색하면 버스 도착 정보를 볼 수 있어요">#${s.ars}</span>` : ""}${s.approx ? `<span class="pp-approx">위치 대략</span>` : ""}
        <button type="button" class="pp-fav${fav ? " on" : ""}" data-fav="${s.key}" aria-label="${fav ? "내 정류장 해제" : "내 정류장으로 저장"}">${fav ? "★" : "☆"} 내 정류장</button></div>
      <div class="pp-actions">
        <a target="_blank" rel="noopener" href="https://map.kakao.com/link/to/${nm},${s.lat},${s.lng}">길찾기</a>
        <a target="_blank" rel="noopener" href="https://map.kakao.com/link/roadview/${s.lat},${s.lng}">로드뷰</a>
        <a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=walking">구글맵</a>
        <button type="button" data-share="${s.key}">공유</button>
      </div>
      ${s.addr ? `<button type="button" class="pp-addr" data-copy="${s.key}"><span>${esc(s.addr)}</span><b>복사</b></button>` : ""}`;
  }
  // PC: 박스를 정류장의 왼쪽 위/오른쪽 위 중 버스 경로가 덜 지나가는 쪽에 띄운다
  const SIDE_DX = 200;
  function sideFor(s) {
    const p0 = map.latLngToContainerPoint([s.lat, s.lng]);
    let left = 0, right = 0;
    for (const [la, ln] of s.route.path || []) {
      const p = map.latLngToContainerPoint([la, ln]);
      const dx = p.x - p0.x, up = p0.y - p.y; // up>0: 정류장보다 위
      if (Math.abs(dx) < 20 || Math.abs(dx) > 420 || up < -40 || up > 420) continue;
      dx < 0 ? left++ : right++;
    }
    return left <= right ? -1 : 1;
  }
  // 팝업 위치(offset)와 하얀 연결선(길이·각도)을 정한다
  function placePopup(popup, s) {
    const dx = mobile() ? 0 : sideFor(s) * SIDE_DX;
    popup.options.offset = L.point(dx, 7 - LEAD);
    // 꼬리는 박스 안쪽(박스 아래 끝에서 28px 위)에서 시작해 핀 위쪽 끝에서 끝난다
    const V = LEAD + 19 + 28, len = Math.hypot(dx, V), rot = Math.atan2(dx, V);
    const el = popup.getElement();
    el.style.setProperty("--len", `${len}px`);
    el.style.setProperty("--rot", `${rot}rad`);
    popup.update();
  }
  map.on("popupopen", (e) => {
    const el = e.popup.getElement();
    const own = el.querySelector("[data-fav]");
    if (own) placePopup(e.popup, byKey(own.dataset.fav));
    el.querySelector("[data-share]")?.addEventListener("click", (ev) => share(byKey(ev.currentTarget.dataset.share)));
    el.querySelector("[data-copy]")?.addEventListener("click", (ev) => copyAddr(byKey(ev.currentTarget.dataset.copy)));
    el.querySelector("[data-fav]")?.addEventListener("click", (ev) => {
      // 팝업 전체를 다시 그리면 지도가 '빈 곳 클릭'으로 보고 팝업을 닫아 버려서 버튼만 바꾼다
      const b = ev.currentTarget, key = b.dataset.fav;
      toggleFav(key);
      const on = store.get("myStop") === key;
      b.classList.toggle("on", on);
      b.textContent = `${on ? "★" : "☆"} 내 정류장`;
      b.setAttribute("aria-label", on ? "내 정류장 해제" : "내 정류장으로 저장");
    });
  });

  // ---------- 상태/라우팅 (URL 해시: #r=2&s=3) ----------
  let state = { r: null, s: null, q: "", near: false };
  function go(next, opt = {}) {
    state = { r: null, s: null, q: "", near: false, ...next };
    const h = state.r ? `#r=${state.r}${state.s != null ? `&s=${state.s}` : ""}` : " ";
    if (!opt.noHash) history.replaceState(null, "", h === " " ? location.pathname + location.search : h);
    render(opt);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const r = Number(p.get("r")); const s = p.get("s");
    if (r && D.routes.some((x) => x.id === r)) return { r, s: s != null ? Number(s) : null };
    return {};
  }

  // ---------- 렌더 ----------
  const chips = $("#chips"), content = $("#content");
  function renderChips() {
    chips.innerHTML = `<button class="chip" aria-pressed="${!state.r}" data-r="">전체</button>` +
      D.routes.map((r) => `<button class="chip${r.light ? " light" : ""}" style="--c:${r.color}" aria-pressed="${state.r === r.id}" data-r="${r.id}"><span class="dot"></span>${r.name}</button>`).join("");
    chips.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }
  chips.addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    $("#q").value = "";
    go(b.dataset.r ? { r: Number(b.dataset.r) } : {});
  });

  function applyMapFocus(opt) {
    D.routes.forEach((r) => {
      const on = !state.r || state.r === r.id;
      const L_ = routeLayers[r.id];
      L_.line.setStyle({ opacity: on ? 0.95 : 0.15, weight: state.r === r.id ? 7 : 5 });
      L_.casing.setStyle({ opacity: on ? 0.9 : 0 });
      if (state.r === r.id) { L_.casing.bringToFront(); L_.line.bringToFront(); }
      r.stops.forEach((s) => {
        const el = markers[s.key].getElement()?.firstElementChild;
        if (!el) return;
        el.classList.toggle("dim", !on);
        el.classList.toggle("hl", state.r === r.id && state.s === s.idx);
        markers[s.key].setZIndexOffset(on ? 500 : 0);
      });
    });
    if (opt.fromMap) return;
    const pad = mapPadding();
    if (state.r && state.s != null) {
      const s = D.routes.find((r) => r.id === state.r).stops[state.s];
      if (mobile()) { panel.classList.remove("full"); panel.classList.add("mini"); }
      // 주변 길이 보이도록 너무 확대돼 있으면 16으로 맞춤
      const z = Math.min(Math.max(map.getZoom(), 15), 16);
      // 팝업은 화면 위쪽, 핀은 그 아래(연결선 끝)에 오도록 지도 중심을 옮긴다
      // 핀 화면 y = 팝업 위 여백(topY) + 팝업 높이(약 220) + 연결선(LEAD)
      const H = map.getSize().y;
      // 모바일: 박스 윗선을 오른쪽 위 지도 버튼(.map-tools) 윗선과 맞춤
      const topY = mobile() ? $(".map-tools").getBoundingClientRect().top - map.getContainer().getBoundingClientRect().top : 56;
      const pinY = Math.min(topY + 220 + LEAD, H - (mobile() ? 150 : 0) - 60);
      const pt = map.project([s.lat, s.lng], z).add([0, H / 2 - pinY]);
      const target = map.unproject(pt, z);
      const open = () => markers[s.key].openPopup();
      if (opt.init) { map.setView(target, z, { animate: false }); setTimeout(open, 50); }
      else { map.flyTo(target, z, { duration: 0.6 }); map.once("moveend", open); }
    } else if (state.r) {
      map.closePopup();
      // 모바일: 시트를 '반' 상태로 고정한 뒤, 그 높이 기준으로 남은 지도 영역에 노선을 맞춘다
      if (mobile()) panel.classList.remove("full", "mini");
      const b = routeLayers[state.r].line.getBounds().extend([D.school.lat, D.school.lng]);
      const p = mapPadding();
      opt.init ? map.fitBounds(b, { ...p, animate: false }) : map.flyToBounds(b, { ...p, duration: 0.6 });
    } else if (!state.q && !state.near && !opt.keepView) {
      map.closePopup();
      if (mobile() && !opt.init) panel.classList.remove("full", "mini");
      fitAll();
    }
  }
  // 시트의 '목표' 높이 — 애니메이션 중인 offsetHeight 대신 CSS 값으로 계산
  function sheetHeight() {
    if (!mobile()) return 0;
    if (panel.classList.contains("full")) return innerHeight * 0.9;
    if (panel.classList.contains("mini")) return $(".brand").offsetHeight + $("#chips").offsetHeight;
    return innerHeight * 0.58;
  }
  function mapPadding() {
    if (!mobile()) return { paddingTopLeft: [40, 40], paddingBottomRight: [80, 40] };
    // 위: 여백, 오른쪽: 지도 도구 버튼 열, 아래: 시트
    return { paddingTopLeft: [24, 24], paddingBottomRight: [64, sheetHeight() + 20] };
  }
  function fitAll() {
    const b = L.latLngBounds(allStops.map((s) => [s.lat, s.lng])).extend([D.school.lat, D.school.lng]);
    map.flyToBounds(b, { ...mapPadding(), duration: 0.5 });
  }

  function overview() {
    const my = store.get("myStop") && byKey(store.get("myStop"));
    return (my ? `<div class="sec-title">내 정류장</div>${resultRow(my, `<span>${my.time}</span>`)}` : "") +
      `<div class="sec-title">스쿨버스 ${D.routes.length}대 · 정류장 ${allStops.length}곳 · 학교 도착 ${esc(D.school.arrive || "")}</div>` +
      D.routes.map((r) => `<button class="route-card" style="--c:${r.color}" data-r="${r.id}">
        <span class="badge${r.light ? " light" : ""}">${r.id}</span>
        <span class="rc-main"><span class="rc-top"><span class="rc-name">${r.name}</span><span class="rc-area">${esc(r.area || "")}</span></span>
        <span class="rc-sub">${esc(r.stops[0].name)} → ${esc(r.stops[r.stops.length - 1].name)}</span></span>
        <span class="rc-meta"><b>${r.first}</b> 출발<br>${r.stops.length}곳</span></button>`).join("");
  }
  function detail(r) {
    const fav = store.get("myStop");
    const dur = toMin(r.arrive || r.last) - toMin(r.first);
    return `<div class="route-head"><span class="badge${r.light ? " light" : ""}" style="--c:${r.color}">${r.id}</span>
        <div><h2>${r.name} <span class="rc-area">${esc(r.area || "")}</span></h2><p>${esc(r.stops[0].name)} 출발 · 정원 ${r.capacity ?? "-"}명</p></div></div>
      <div class="stats"><div class="stat"><b>${r.first}</b><span>첫 정류장</span></div>
        <div class="stat"><b>${r.stops.length}곳</b><span>정류장</span></div>
        <div class="stat"><b>약 ${dur}분</b><span>${r.distanceKm ?? "-"}km 운행</span></div></div>
      ${r.memo ? `<div class="memo">${esc(r.memo).replace(/ \/ /g, "<br>")}</div>` : ""}
      <ol class="timeline" style="--c:${r.color}">` +
      r.stops.map((s) => `<li class="tl${state.s === s.idx ? " active" : ""}" data-key="${s.key}" tabindex="0">
          <span class="time">${s.time}</span><span class="rail"><span class="node"></span></span>
          <span class="info"><div class="nm"><span class="no">${pinNo(s)}</span>${esc(s.name)}${s.approx ? ' <span class="tag">위치 추정</span>' : ""}</div>${s.note ? `<div class="nt">${esc(s.note)}</div>` : ""}</span>
          <button class="fav${fav === s.key ? " on" : ""}" data-fav="${s.key}" aria-label="내 정류장 저장">${fav === s.key ? "★" : "☆"}</button></li>`).join("") +
      `<li class="tl school" data-school="1"><span class="time">${r.arrive || "도착"}</span>
          <span class="rail"><span class="node"></span></span><span class="info"><div class="nm">${esc(D.school.name)}</div>
          <div class="nt">학교 도착</div></span></li></ol>`;
  }
  function resultRow(s, right) {
    const r = s.route;
    return `<button class="result" data-key="${s.key}"><span class="rbadge${r.light ? " light" : ""}" style="--c:${r.color}">${r.name}</span>
      <span><div class="nm">${s._hl || esc(s.name)}</div>${s.note ? `<div class="nt">${esc(s.note)}</div>` : ""}</span>
      <span class="right">${right}</span></button>`;
  }
  function highlight(s, q) {
    if (!q || isChoQuery(q)) return esc(s.name);
    const i = s.name.replace(/\s/g, "").toLowerCase().indexOf(q);
    if (i < 0) return esc(s.name);
    // 공백 무시 인덱스를 원문 인덱스로 변환
    let a = -1, b = -1, k = 0;
    for (let j = 0; j < s.name.length; j++) { if (/\s/.test(s.name[j])) continue; if (k === i) a = j; if (k === i + q.length - 1) { b = j; break; } k++; }
    if (a < 0 || b < 0) return esc(s.name);
    return esc(s.name.slice(0, a)) + "<mark>" + esc(s.name.slice(a, b + 1)) + "</mark>" + esc(s.name.slice(b + 1));
  }
  function searchView(qRaw) {
    const q = norm(qRaw);
    const hits = /^\d+$/.test(q) ? allStops.filter((s) => String(pinNo(s)) === q)
      : allStops.filter((s) => isChoQuery(q) ? s.hayCho.includes(q) : s.hay.includes(q));
    hits.forEach((s) => (s._hl = highlight(s, q)));
    const html = hits.length
      ? `<div class="sec-title">‘${esc(qRaw)}’ 검색 결과 ${hits.length}곳</div>` + hits.map((s) => resultRow(s, `${s.time}`)).join("")
      : `<div class="empty">‘${esc(qRaw)}’와 일치하는 정류장이 없어요.<br>동네 이름(예: 매곡, 화봉, 달동)이나 <b>내 주변 정류장</b>을 이용해 보세요.</div>`;
    hits.forEach((s) => delete s._hl);
    if (hits.length) map.flyToBounds(L.latLngBounds(hits.map((s) => [s.lat, s.lng])), { ...mapPadding(), maxZoom: 15, duration: 0.5 });
    return html;
  }
  function dist(a, b) {
    const R = 6371000, t = Math.PI / 180;
    const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function nearView() {
    if (!meLatLng) return `<div class="empty">위치를 확인하는 중…</div>`;
    const list = allStops.map((s) => ({ s, d: dist(meLatLng, s) })).sort((a, b) => a.d - b.d).slice(0, 6);
    return `<button class="back" data-home="1">← 전체 노선</button><div class="sec-title">내 위치에서 가까운 정류장</div>` +
      list.map(({ s, d }) => {
        const walk = Math.max(1, Math.round(d * 1.3 / 70)); // 도보 70m/분, 우회계수 1.3
        const label = d < 1000 ? `${Math.round(d)}m` : `${(d / 1000).toFixed(1)}km`;
        return resultRow(s, `${s.time}<small>${label} · 도보 ${walk}분</small>`);
      }).join("");
  }

  function render(opt = {}) {
    renderChips();
    if (state.q) content.innerHTML = searchView(state.q);
    else if (state.near) content.innerHTML = nearView();
    else if (state.r) content.innerHTML = `<button class="back" data-home="1">← 전체 노선</button>` + detail(D.routes.find((r) => r.id === state.r));
    else content.innerHTML = overview();
    if (!opt.fromMap) content.scrollTop = 0;
    content.querySelector(".tl.active")?.scrollIntoView({ block: "center" });
    applyMapFocus(opt);
    const my = store.get("myStop");
    $("#myStopBtn").hidden = !my;
  }

  content.addEventListener("click", (e) => {
    const fav = e.target.closest("[data-fav]");
    if (fav) { e.stopPropagation(); toggleFav(fav.dataset.fav); render({ keepView: true, fromMap: true }); return; }
    if (e.target.closest("[data-home]")) { $("#q").value = ""; go({}); return; }
    const card = e.target.closest("[data-r]");
    if (card) { go({ r: Number(card.dataset.r) }); expandSheet(); return; }
    const row = e.target.closest("[data-key]");
    if (row) { const s = byKey(row.dataset.key); $("#q").value = ""; go({ r: s.route.id, s: s.idx }); collapseSheetForMap(); return; }
    if (e.target.closest("[data-school]")) { flyToSchool(); collapseSheetForMap(); }
  });
  content.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches(".tl")) e.target.click();
  });

  // ---------- 검색 ----------
  let t;
  $("#q").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      const v = e.target.value.trim();
      v ? go({ q: v }, { noHash: true }) : go({});
    }, 120);
  });
  $("#q").addEventListener("focus", () => expandSheet(true));

  // ---------- 내 위치 ----------
  $("#locate").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("이 브라우저는 위치 기능을 지원하지 않아요");
    go({ near: true }, { noHash: true });
    navigator.geolocation.getCurrentPosition((pos) => {
      meLatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (!meMarker) meMarker = L.marker(meLatLng, { icon: L.divIcon({ className: "", iconSize: [18, 18], html: '<div class="me-pin"></div>' }), zIndexOffset: 2000 }).addTo(map);
      else meMarker.setLatLng(meLatLng);
      const near = allStops.map((s) => ({ s, d: dist(meLatLng, s) })).sort((a, b) => a.d - b.d).slice(0, 3);
      map.flyToBounds(L.latLngBounds([[meLatLng.lat, meLatLng.lng], ...near.map(({ s }) => [s.lat, s.lng])]), { ...mapPadding(), maxZoom: 16, duration: 0.6 });
      if (state.near) content.innerHTML = nearView();
    }, (err) => {
      toast(err.code === 1 ? "위치 권한이 꺼져 있어요. 브라우저 설정에서 허용해 주세요" : "위치를 가져오지 못했어요");
      go({});
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  });

  // ---------- 내 정류장 ----------
  function toggleFav(key) {
    const cur = store.get("myStop");
    store.set("myStop", cur === key ? null : key);
    toast(cur === key ? "내 정류장을 해제했어요" : "내 정류장으로 저장했어요. 다음에 바로 보여드릴게요");
    $("#myStopBtn").hidden = !store.get("myStop");
  }
  $("#myStopBtn").addEventListener("click", () => {
    const s = byKey(store.get("myStop")); if (s) { go({ r: s.route.id, s: s.idx }); collapseSheetForMap(); }
  });

  // ---------- 공유 ----------
  // 주소 공유: 지도앱 검색창에 붙여넣기 좋은 '정류장 이름 + 주소'가 중심, 사이트 링크는 맨 아래 한 줄
  async function share(s) {
    const base = D.shareUrl || `${location.origin}${location.pathname}`;
    const url = `${base}#r=${s.route.id}&s=${s.idx}`;
    const msg = [
      `[${D.school.name} 스쿨버스] ${s.route.name} ${s.time}`,
      `정류장: ${s.name}${s.note ? ` (${s.note})` : ""}`,
      s.addr ? `주소: ${s.addr}` : null,
      `노선도: ${url}`,
    ].filter(Boolean).join("\n");
    try {
      // url을 따로 넘기면 브라우저가 한글 주소를 xn--/%EC.. 로 바꿔 버리므로 본문에 그대로 넣는다.
      // title도 넘기지 않음 (카카오톡이 제목을 본문 앞에 붙임)
      // 휴대폰만 공유창 사용. PC(Windows 공유창)는 카톡 등이 안 떠서 바로 복사
      const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || navigator.userAgentData?.mobile;
      if (phone && navigator.share) await navigator.share({ text: msg });
      else { await navigator.clipboard.writeText(msg); toast("정류장 주소를 복사했어요. 카톡 등에 붙여넣으세요"); }
    } catch {}
  }
  // 주소 줄을 누르면 지도앱에 바로 붙여넣을 수 있게 '주소 + 정류장 이름'만 복사
  async function copyAddr(s) {
    const t = `${s.addr} ${s.name}`;
    try { await navigator.clipboard.writeText(t); toast("주소를 복사했어요. 지도 앱 검색창에 붙여넣으세요"); }
    catch { toast(t); }
  }

  // ---------- 도구 ----------
  function flyToSchool() { map.flyTo([D.school.lat, D.school.lng], 16, { duration: 0.6 }); map.once("moveend", () => schoolMarker.openPopup()); }
  $("#fitAll").addEventListener("click", () => { $("#q").value = ""; go({}); });
  $("#toSchool").addEventListener("click", flyToSchool);

  const root = document.documentElement;
  const sysDark = matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const pref = store.get("theme");
    if (pref) root.dataset.theme = pref; else delete root.dataset.theme;
    const dark = pref ? pref === "dark" : sysDark.matches;
    document.getElementById("map").classList.toggle("dark-tiles", dark);
  }
  $("#themeBtn").addEventListener("click", () => {
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : sysDark.matches;
    store.set("theme", dark ? "light" : "dark"); applyTheme();
  });
  sysDark.addEventListener?.("change", applyTheme);

  let toastT;
  function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 2400); }

  // ---------- 모바일 하단 시트 ----------
  function expandSheet(full) { if (mobile()) { panel.classList.remove("mini"); panel.classList.toggle("full", !!full); } }
  function collapseSheetForMap() { if (mobile()) { panel.classList.remove("full"); panel.classList.add("mini"); } }
  $("#grabber").addEventListener("click", () => {
    if (panel.classList.contains("mini")) panel.classList.remove("mini");
    else if (panel.classList.contains("full")) { panel.classList.remove("full"); panel.classList.add("mini"); }
    else panel.classList.add("full");
  });
  let sy = null;
  panel.addEventListener("touchstart", (e) => { if (e.target.closest(".brand,.grabber")) sy = e.touches[0].clientY; }, { passive: true });
  panel.addEventListener("touchend", (e) => {
    if (sy == null) return; const dy = e.changedTouches[0].clientY - sy; sy = null;
    if (dy < -40) { panel.classList.contains("mini") ? panel.classList.remove("mini") : panel.classList.add("full"); }
    else if (dy > 40) { panel.classList.contains("full") ? panel.classList.remove("full") : panel.classList.add("mini"); }
  });
  panel.addEventListener("transitionend", () => map.invalidateSize());

  // ---------- 시작 ----------
  // ---------- 편집 모드 (?edit) : 마커를 끌어 위치 수정 → CSV 내려받기 ----------
  function renderEditBar() {
    if (!EDIT) return;
    let bar = $("#editbar");
    if (!bar) {
      bar = document.createElement("div"); bar.id = "editbar"; bar.className = "editbar";
      $("#panel").insertBefore(bar, $("#chips"));
      bar.addEventListener("click", (e) => { if (e.target.closest("[data-dl]")) downloadCsv(); });
    }
    const moved = allStops.filter((s) => s.moved).length, approx = allStops.filter((s) => s.approx).length;
    bar.innerHTML = `<b>편집 모드</b> 정류장 핀을 끌어서 위치를 고치세요. 옮김 ${moved}곳 · 추정 남음 ${approx}곳
      <button class="btn primary" data-dl="1">stops.csv 내려받기</button>`;
  }
  function downloadCsv() {
    const q = (v) => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
    const rows = [["호차", "번호", "정류장", "부가설명", "시간", "위도", "경도", "위치확인", "정류장번호", "주소"]];
    allStops.forEach((s) => rows.push([s.route.id, pinNo(s), s.name, s.note || "", s.time, s.lat.toFixed(5), s.lng.toFixed(5), s.approx ? "추정" : "확인", s.moved ? "" : (s.ars || ""), s.moved ? "" : (s.addr || "")])); // 옮긴 정류장은 주소를 비워 두면 reverse_geocode.py가 다시 채움
    const blob = new Blob(["﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "stops.csv" });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("data 폴더의 stops.csv를 이 파일로 바꾸고 build_data.py를 실행하세요");
  }

  $("#schoolName").textContent = D.school.name;
  $("#strip").innerHTML = D.routes.map((r) => `<i style="--c:${r.color}"></i>`).join("");
  $("#notice").textContent = `※ ${D.title} (${D.validFrom.replace(/-/g, ".")}~ 적용, 반영일 ${D.updated})`;
  renderEditBar();
  applyTheme();
  addEventListener("hashchange", () => go(readHash(), { noHash: true }));
  const init = readHash();
  map.fitBounds(L.latLngBounds(allStops.map((s) => [s.lat, s.lng])).extend([D.school.lat, D.school.lng]), { ...mapPadding(), animate: false });
  go(init, { noHash: true, keepView: true, init: true });
})();
