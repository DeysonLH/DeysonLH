// Draws the profile cards from GitHub data. No dependencies, no external image services.
//   GITHUB_TOKEN=... node scripts/update-cards.mjs        reads live data
//   node scripts/update-cards.mjs --data file.json        reads saved data
import fs from "node:fs";
import path from "node:path";
import { BOLD, pixelText as px } from "./pixel-font.mjs";

const LOGIN = process.env.PROFILE_LOGIN || "DeysonLH";
const OUT = path.resolve(import.meta.dirname, "../assets/cards");
const C = { bg: "#0d1117", line: "#2b3a4c", text: "#eaf1f6", dim: "#7f97ac", ice: "#7dd3fc" };
const LEVELS = ["#161d27", "#2b3a4c", "#526a82", "#9db4c8", "#eaf1f6"];
const TONES = ["#eaf1f6", "#9db4c8", "#6f889f", "#526a82", "#3f5367", "#2f3f51"];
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

const M = 1.5; // side of one text pixel
const W = 600;
// Plain panel with stepped corners.
const card = (w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><path fill="${C.line}" d="M3 0H${w - 3}V3H${w}V${h - 3}H${w - 3}V${h}H3V${h - 3}H0V3H3z"/><path fill="${C.bg}" d="M4 1H${w - 4}V4H${w - 1}V${h - 4}H${w - 4}V${h - 1}H4V${h - 4}H1V4H4z"/>${body}</svg>\n`;
const range = (s) => (s.from === s.to ? short(s.from) : `${short(s.from)} - ${short(s.to)}`);

// Contributions, streaks and languages in a single panel.
function statsCard(d) {
  const s = streaks(d.days), mid = { anchor: "middle", size: M };
  const col = (i, value, label, note, fill = C.text) => { const x = 100 + i * 200; return px(value, x, 14, { ...mid, font: BOLD, size: 2, fill }) + px(label, x, 42, { ...mid, fill: C.text }) + px(note, x, 62, { ...mid, fill: C.dim }); };
  const total = d.languages.reduce((a, l) => a + l.size, 0) || 1, share = (l) => Math.round((l.size / total) * 100);
  const top = d.languages.filter((l) => share(l) >= 1).sort((a, b) => b.size - a.size).slice(0, 6), sum = top.reduce((a, l) => a + l.size, 0) || 1;
  const L = 24, B = W - 2 * L; let x = L;
  const bar = top.map((l, i) => { const end = i === top.length - 1 ? L + B : x + Math.max(3, Math.round((l.size / sum) * B)), r = `<rect x="${x}" y="98" width="${end - x}" height="6" fill="${TONES[i]}"/>`; x = end; return r; }).join("");
  const names = top.map((l, i) => { const cx = L + (i % 3) * 190, cy = 113 + Math.floor(i / 3) * 22; return `<rect x="${cx}" y="${cy + 8}" width="6" height="6" fill="${TONES[i]}"/>${px(l.name, cx + 13, cy, { size: M, fill: C.text })}${px(`${share(l)}%`, cx + 13 + (l.name.length + 1) * 7 * M, cy, { size: M, fill: C.dim })}`; }).join("");
  return card(W, 122 + Math.ceil(top.length / 3) * 22, `${d.total} contributions in the last year, current streak ${s.current.n}, longest streak ${s.longest.n}. Languages: ${top.map((l) => `${l.name} ${share(l)}%`).join(", ")}`,
    col(0, d.total, "Contributions", "Last 12 months") + col(1, s.current.n, "Current streak", s.current.n ? range(s.current) : "Starts next", C.ice) + col(2, s.longest.n, "Longest streak", s.longest.n ? range(s.longest) : "No commits yet") + bar + names);
}

// Side-view cat with a cap, two running frames. One character is one pixel.
const PAL = { f: "#8099af", s: "#526a82", m: "#dbe5ed", k: "#0a0d13", c: "#eaf1f6", b: "#526a82", n: "#526a82" };
const TOP = ["..........cccc....", "......f..cccccc...", "s.....ffcccccccc..", "ss....ffbbbbbbbbbb", ".s....ffffffffff..", ".s....fffkfffkff..", ".ss...ffffmnmfff..", "..s.fffsffmmmff...", "..fffsffsffffff...", "..ffsffsfffff.....", "..fffffffmfff....."];
const LEGS = [[".ff.ff...ff..ff...", ".f...f...f....f..."], ["...ff.....fff.....", "...ff.....f.f....."]];
const sprite = (rows) => { const by = {}; rows.forEach((r, y) => { for (let x = 0; x < r.length; ) { const c = r[x]; let e = x; while (r[e] === c) e++; if (c !== ".") (by[c] ??= []).push(`M${x} ${y}h${e - x}v1H${x}z`); x = e; } }); return Object.entries(by).map(([c, p]) => `<path fill="${PAL[c]}" d="${p.join("")}"/>`).join(""); };

function catCard(d) {
  const S = 10, G = 8, X0 = 35, Y0 = 48, first = new Date(d.days[0].date + "T00:00:00Z").getUTCDay();
  const cells = d.days.map((x, i) => ({ ...x, c: Math.floor((i + first) / 7), r: (i + first) % 7 }));
  const cols = cells.at(-1).c + 1, w = W, h = Y0 + 7 * S + 18;
  const cx = (c) => X0 + c * S + G / 2, cy = (r) => Y0 + r * S + G / 2;
  const food = cells.filter((x) => x.count), route = [[-34, cy(3)]], stops = [];
  for (const f of food) { const p = route.at(-1), x = cx(f.c), y = cy(f.r); if (x !== p[0]) route.push([x, p[1]]); if (y !== route.at(-1)[1]) route.push([x, y]); stops.push(route.length - 1); }
  route.push([w + 40, route.at(-1)[1]]);
  const at = [0]; for (let i = 1; i < route.length; i++) at.push(at[i - 1] + Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]));
  const len = at.at(-1), run = Math.min(40, Math.max(9, len / 70)), dur = n1(run + 2.2), k = (i) => (((at[i] / len) * run) / dur).toFixed(4);
  const move = `<animateTransform attributeName="transform" type="translate" dur="${dur}s" repeatCount="indefinite" values="${route.map((p) => `${n1(p[0])} ${n1(p[1])}`).join(";")};${w + 40} ${n1(route.at(-1)[1])}" keyTimes="${route.map((_, i) => k(i)).join(";")};1"/>`;
  const flip = []; let dir = 1; route.forEach((p, i) => { const q = route[i + 1]; const nd = q && q[0] !== p[0] ? Math.sign(q[0] - p[0]) : dir; if (nd !== dir || !i) flip.push([k(i), nd]); dir = nd; });
  const face = flip.length > 1 ? `<animateTransform attributeName="transform" type="scale" calcMode="discrete" dur="${dur}s" repeatCount="indefinite" values="${flip.map((f) => `${f[1]} 1`).join(";")}" keyTimes="${flip.map((f) => f[0]).join(";")}"/>` : "";
  const grid = cells.map((x) => { const i = food.indexOf(x), base = `<rect x="${X0 + x.c * S}" y="${Y0 + x.r * S}" width="${G}" height="${G}" fill="${LEVELS[x.level]}"`; return i < 0 ? `${base}/>` : `${base}><animate attributeName="fill" calcMode="discrete" dur="${dur}s" repeatCount="indefinite" values="${LEVELS[x.level]};${LEVELS[0]}" keyTimes="0;${k(stops[i])}"/></rect>`; }).join("");
  let eaten = 0; const marks = [["0.0000", 0], ...food.map((f, i) => [k(stops[i]), (eaten += f.count)])];
  const score = marks.map(([t, v], i) => { const next = marks[i + 1]?.[0], vals = i ? (next ? "0;1;0" : "0;1") : next ? "1;0" : "1", keys = i ? (next ? `0;${t};${next}` : `0;${t}`) : next ? `0;${next}` : "0"; return `<g opacity="${i ? 0 : 1}">${px(String(v).padStart(3, "0"), w - X0 + 2, 10, { font: BOLD, size: M, fill: C.text, anchor: "end" })}${marks.length > 1 ? `<animate attributeName="opacity" calcMode="discrete" dur="${dur}s" repeatCount="indefinite" values="${vals}" keyTimes="${keys}"/>` : ""}</g>`; }).join("");
  let last = -9, prev = ""; const months = cells.filter((x) => x.r === 0 || x === cells[0]).map((x) => { const m = short(x.date).slice(0, 3); if (m === prev || x.c - last < 3) { return ""; } prev = m; last = x.c; return px(m, X0 + x.c * S, Y0 - 13, { font: BOLD, size: 1, fill: C.dim }); }).join("");
  const Z = 1.3, leg = (i) => `<g>${sprite(LEGS[i])}<animate attributeName="opacity" calcMode="discrete" dur=".26s" repeatCount="indefinite" values="${i ? "0;1" : "1;0"}" keyTimes="0;.5"/></g>`;
  const cat = `<g transform="translate(-60 0)">${move}<g>${face}<g transform="scale(${Z}) translate(-11 -8)" shape-rendering="crispEdges">${sprite(TOP)}<g transform="translate(0 11)">${leg(0)}${leg(1)}</g></g></g></g>`;
  return card(w, h, `A pixel cat runs over my contribution calendar and eats ${eaten} contributions`, `${px("> feed the cat", X0, 9, { size: M, fill: C.dim })}${score}${months}${grid}<clipPath id="k"><rect x="1" y="1" width="${w - 2}" height="${h - 2}"/></clipPath><g clip-path="url(#k)">${cat}</g>`);
}

const data = await load();
fs.mkdirSync(OUT, { recursive: true });
for (const [name, svg] of Object.entries({ stats: statsCard(data), "cat-run": catCard(data) })) fs.writeFileSync(path.join(OUT, `${name}.svg`), svg);
console.log(`Cards updated: ${data.total} contributions, ${data.languages.length} languages.`);
