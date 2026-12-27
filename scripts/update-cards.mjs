// Draws the profile cards from GitHub data. No dependencies, no external image services.
//   GITHUB_TOKEN=... node scripts/update-cards.mjs        reads live data
//   node scripts/update-cards.mjs --data file.json        reads saved data
import fs from "node:fs";
import path from "node:path";

const LOGIN = process.env.PROFILE_LOGIN || "DeysonLH";
const OUT = path.resolve(import.meta.dirname, "../assets/cards");
const C = { bg: "#0d1117", line: "#30363d", text: "#e6edf3", dim: "#8b949e", ice: "#7dd3fc", grid: "#21262d" };
const LEVELS = ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"];
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
const DAY = 86400000;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const short = (iso, year) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year && { year: "numeric" }), timeZone: "UTC" });
const n1 = (v) => Math.round(v * 10) / 10;

async function load() {
  const i = process.argv.indexOf("--data");
  if (i > 0) return JSON.parse(fs.readFileSync(process.argv[i + 1], "utf8"));
  const query = `query($login:String!){user(login:$login){
    contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}}
    repositories(first:100,ownerAffiliations:OWNER,privacy:PUBLIC,isFork:false){totalCount nodes{name languages(first:12,orderBy:{field:SIZE,direction:DESC}){edges{size node{name color}}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "content-type": "application/json", "user-agent": LOGIN },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  const u = json.data.user, cal = u.contributionsCollection.contributionCalendar;
  const names = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
  const langs = {};
  for (const r of u.repositories.nodes) for (const e of r.languages.edges) {
    langs[e.node.name] ??= { name: e.node.name, color: e.node.color || C.dim, size: 0 };
    langs[e.node.name].size += e.size;
  }
  return {
    total: cal.totalContributions, repos: u.repositories.totalCount, languages: Object.values(langs),
    days: cal.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: names.indexOf(d.contributionLevel) }))),
  };
}

function streaks(days) {
  let longest = { n: 0 }, run = { n: 0 };
  for (const d of days) {
    run = d.count ? { n: run.n + 1, from: run.n ? run.from : d.date, to: d.date } : { n: 0 };
    if (run.n > longest.n) longest = run;
  }
  // Today still counts as open: yesterday's streak is alive until the day ends.
  let i = days.length - 1;
  if (days[i] && !days[i].count) i--;
  let n = 0; while (i - n >= 0 && days[i - n].count) n++;
  return { longest, current: n ? { n, from: days[i - n + 1].date, to: days[i].date } : { n: 0 } };
}

const card = (w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><style>text{font-family:${SANS}}.m{font-family:${MONO}}</style><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${C.bg}" stroke="${C.line}"/>${body}</svg>\n`;
const range = (s) => (s.n ? (s.from === s.to ? short(s.from) : `${short(s.from)} - ${short(s.to)}`) : "Next commit starts it");

function statsCard(d) {
  const s = streaks(d.days), w = 640, h = 196, col = w / 3;
  const side = (x, value, label, note) => `<g text-anchor="middle"><text x="${x}" y="84" font-size="34" font-weight="700" fill="${C.text}">${value}</text><text x="${x}" y="116" font-size="14" fill="${C.text}">${label}</text><text x="${x}" y="141" font-size="12" fill="${C.dim}">${note}</text></g>`;
  const R = 42;
  return card(w, h, `${d.total} contributions in the last year, current streak ${s.current.n}, longest streak ${s.longest.n}`,
    `${side(col / 2, d.total, "Contributions", "Last 12 months")}
<path d="M${col} 34V162M${2 * col} 34V162" stroke="${C.line}"/>
<circle cx="${w / 2}" cy="74" r="${R}" fill="none" stroke="${C.grid}" stroke-width="5"/><circle cx="${w / 2}" cy="74" r="${R}" fill="none" stroke="${C.ice}" stroke-width="5"/>
<g text-anchor="middle"><text x="${w / 2}" y="86" font-size="34" font-weight="700" fill="${C.text}">${s.current.n}</text><text x="${w / 2}" y="144" font-size="14" font-weight="600" fill="${C.ice}">Current streak</text><text x="${w / 2}" y="167" font-size="12" fill="${C.dim}">${range(s.current)}</text></g>
${side(w - col / 2, s.longest.n, "Longest streak", s.longest.n ? range(s.longest) : "No commits yet")}`);
}

function languagesCard(d) {
  const w = 640, total = d.languages.reduce((a, l) => a + l.size, 0) || 1;
  const top = d.languages.filter((l) => l.size / total >= 0.004).sort((a, b) => b.size - a.size).slice(0, 8);
  const sum = top.reduce((a, l) => a + l.size, 0) || 1, rows = Math.ceil(top.length / 4), h = 92 + rows * 28;
  let x = 28; const W = w - 56;
  const bars = top.map((l) => { const bw = (l.size / sum) * W, r = `<rect x="${n1(x)}" y="58" width="${n1(bw + 0.4)}" height="12" fill="${l.color}"/>`; x += bw; return r; }).join("");
  const items = top.map((l, i) => { const cx = 28 + (i % 4) * (W / 4), cy = 100 + Math.floor(i / 4) * 28; return `<circle cx="${cx + 5}" cy="${cy - 4}" r="5" fill="${l.color}"/><text x="${cx + 17}" y="${cy}" font-size="12.5" fill="${C.text}">${esc(l.name)} <tspan fill="${C.dim}">${((l.size / total) * 100).toFixed(1)}%</tspan></text>`; }).join("");
  return card(w, h, `Languages: ${top.map((l) => l.name).join(", ")}`, `<text x="28" y="38" font-size="15" font-weight="600" fill="${C.text}">Languages in my public repositories</text><clipPath id="c"><rect x="28" y="58" width="${W}" height="12" rx="6"/></clipPath><g clip-path="url(#c)">${bars}</g><g>${items}</g>`);
}

function activityCard(d) {
  const w = 860, h = 260, days = d.days.slice(-31), L = 46, R = 24, T = 54, B = 40;
  const max = Math.max(4, ...days.map((x) => x.count)), step = Math.ceil(max / 4), top = step * 4;
  const X = (i) => L + (i * (w - L - R)) / (days.length - 1), Y = (v) => h - B - (v / top) * (h - T - B);
  const pts = days.map((x, i) => [n1(X(i)), n1(Y(x.count))]);
  // Monotone-ish curve: control points share the y of their own day, so it never dips below zero.
  const line = pts.reduce((a, p, i) => { if (!i) return `M${p[0]} ${p[1]}`; const q = pts[i - 1], m = n1((q[0] + p[0]) / 2); return `${a}C${m} ${q[1]} ${m} ${p[1]} ${p[0]} ${p[1]}`; }, "");
  const gy = [0, 1, 2, 3, 4].map((k) => `<path d="M${L} ${n1(Y(k * step))}H${w - R}" stroke="${C.grid}"/><text x="${L - 10}" y="${n1(Y(k * step) + 4)}" text-anchor="end" font-size="11" fill="${C.dim}">${k * step}</text>`).join("");
  const gx = days.map((x, i) => ((days.length - 1 - i) % 5 ? "" : `<text x="${n1(X(i))}" y="${h - 15}" text-anchor="middle" font-size="11" fill="${C.dim}">${short(x.date)}</text>`)).join("");
  const dots = pts.map((p, i) => (days[i].count ? `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${C.bg}" stroke="${C.ice}" stroke-width="2"/>` : "")).join("");
  return card(w, h, `Contributions per day over the last ${days.length} days`, `<defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${C.ice}" stop-opacity=".38"/><stop offset="1" stop-color="${C.ice}" stop-opacity="0"/></linearGradient></defs><text x="${L - 18}" y="32" font-size="15" font-weight="600" fill="${C.text}">Contributions per day, last ${days.length} days</text>${gy}${gx}<path d="${line}V${n1(Y(0))}H${pts[0][0]}Z" fill="url(#g)"/><path d="${line}" fill="none" stroke="${C.ice}" stroke-width="2.5" stroke-linejoin="round"/><g>${dots}</g>`);
}

// Side-view cat with a cap, two running frames. One character is one pixel.
const PAL = { f: "#b08a5e", s: "#6b4d33", m: "#efe0c4", k: "#12161c", c: "#e2d5b2", b: "#3d5070", n: "#d07f78" };
const TOP = ["..........cccc....", "......f..cccccc...", "s.....ffcccccccc..", "ss....ffbbbbbbbbbb", ".s....ffffffffff..", ".s....fffkfffkff..", ".ss...ffffmnmfff..", "..s.fffsffmmmff...", "..fffsffsffffff...", "..ffsffsfffff.....", "..fffffffmfff....."];
const LEGS = [[".ff.ff...ff..ff...", ".f...f...f....f..."], ["...ff.....fff.....", "...ff.....f.f....."]];
const sprite = (rows) => { const by = {}; rows.forEach((r, y) => { for (let x = 0; x < r.length; ) { const c = r[x]; let e = x; while (r[e] === c) e++; if (c !== ".") (by[c] ??= []).push(`M${x} ${y}h${e - x}v1H${x}z`); x = e; } }); return Object.entries(by).map(([c, p]) => `<path fill="${PAL[c]}" d="${p.join("")}"/>`).join(""); };

function catCard(d) {
  const S = 15, G = 12, X0 = 34, Y0 = 62, first = new Date(d.days[0].date + "T00:00:00Z").getUTCDay();
  const cells = d.days.map((x, i) => ({ ...x, c: Math.floor((i + first) / 7), r: (i + first) % 7 }));
  const cols = cells.at(-1).c + 1, w = X0 + cols * S + 28, h = Y0 + 7 * S + 34;
  const cx = (c) => X0 + c * S + G / 2, cy = (r) => Y0 + r * S + G / 2;
  const food = cells.filter((x) => x.count), route = [[-34, cy(3)]], stops = [];
  for (const f of food) { const p = route.at(-1), x = cx(f.c), y = cy(f.r); if (x !== p[0]) route.push([x, p[1]]); if (y !== route.at(-1)[1]) route.push([x, y]); stops.push(route.length - 1); }
  route.push([w + 40, route.at(-1)[1]]);
  const at = [0]; for (let i = 1; i < route.length; i++) at.push(at[i - 1] + Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]));
  const len = at.at(-1), run = Math.min(40, Math.max(9, len / 105)), dur = n1(run + 2.2), k = (i) => (((at[i] / len) * run) / dur).toFixed(4);
  const move = `<animateTransform attributeName="transform" type="translate" dur="${dur}s" repeatCount="indefinite" values="${route.map((p) => `${n1(p[0])} ${n1(p[1])}`).join(";")};${w + 40} ${n1(route.at(-1)[1])}" keyTimes="${route.map((_, i) => k(i)).join(";")};1"/>`;
  const flip = []; let dir = 1; route.forEach((p, i) => { const q = route[i + 1]; const nd = q && q[0] !== p[0] ? Math.sign(q[0] - p[0]) : dir; if (nd !== dir || !i) flip.push([k(i), nd]); dir = nd; });
  const face = flip.length > 1 ? `<animateTransform attributeName="transform" type="scale" calcMode="discrete" dur="${dur}s" repeatCount="indefinite" values="${flip.map((f) => `${f[1]} 1`).join(";")}" keyTimes="${flip.map((f) => f[0]).join(";")}"/>` : "";
  const grid = cells.map((x) => { const i = food.indexOf(x), base = `<rect x="${X0 + x.c * S}" y="${Y0 + x.r * S}" width="${G}" height="${G}" rx="2.5" fill="${LEVELS[x.level]}"`; return i < 0 ? `${base}/>` : `${base}><animate attributeName="fill" calcMode="discrete" dur="${dur}s" repeatCount="indefinite" values="${LEVELS[x.level]};${LEVELS[0]}" keyTimes="0;${k(stops[i])}"/></rect>`; }).join("");
  let eaten = 0; const marks = [["0.0000", 0], ...food.map((f, i) => [k(stops[i]), (eaten += f.count)])];
  const score = marks.map(([t, v], i) => { const next = marks[i + 1]?.[0], vals = i ? (next ? "0;1;0" : "0;1") : next ? "1;0" : "1", keys = i ? (next ? `0;${t};${next}` : `0;${t}`) : next ? `0;${next}` : "0"; return `<text class="m" x="${w - 28}" y="34" text-anchor="end" font-size="14" font-weight="700" fill="${LEVELS[4]}" opacity="${i ? 0 : 1}">${String(v).padStart(3, "0")} / ${String(eaten).padStart(3, "0")}${marks.length > 1 ? `<animate attributeName="opacity" calcMode="discrete" dur="${dur}s" repeatCount="indefinite" values="${vals}" keyTimes="${keys}"/>` : ""}</text>`; }).join("");
  let last = -9, prev = ""; const months = cells.filter((x) => x.r === 0 || x === cells[0]).map((x) => { const m = short(x.date).slice(0, 3); if (m === prev || x.c - last < 3) { return ""; } prev = m; last = x.c; return `<text x="${X0 + x.c * S}" y="${Y0 - 9}" font-size="11" fill="${C.dim}">${m}</text>`; }).join("");
  const Z = 1.9, leg = (i) => `<g>${sprite(LEGS[i])}<animate attributeName="opacity" calcMode="discrete" dur=".26s" repeatCount="indefinite" values="${i ? "0;1" : "1;0"}" keyTimes="0;.5"/></g>`;
  const cat = `<g transform="translate(-60 0)">${move}<g>${face}<g transform="scale(${Z}) translate(-11 -8)" shape-rendering="crispEdges">${sprite(TOP)}<g transform="translate(0 11)">${leg(0)}${leg(1)}</g></g></g></g>`;
  return card(w, h, `A pixel cat runs over my contribution calendar and eats ${eaten} contributions`, `<text class="m" x="${X0}" y="34" font-size="13" fill="${C.dim}">$ feed the cat <tspan fill="${C.ice}">--with commits</tspan></text>${score}${months}${grid}<clipPath id="k"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="10"/></clipPath><g clip-path="url(#k)">${cat}</g>`);
}

const data = await load();
fs.mkdirSync(OUT, { recursive: true });
for (const [name, svg] of Object.entries({ stats: statsCard(data), languages: languagesCard(data), activity: activityCard(data), "cat-run": catCard(data) })) fs.writeFileSync(path.join(OUT, `${name}.svg`), svg);
console.log(`Cards updated: ${data.total} contributions, ${data.languages.length} languages.`);
