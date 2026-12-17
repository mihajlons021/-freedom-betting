// Visual layer for Freedom Bets: animated backdrop, hero carousel, live price strip,
// count-up numbers, activity feed, categories and confetti. Everything is real data or pure decoration —
// no fake prices, no fake bets.
import { useEffect, useRef, useState } from "react";
import { usePayOn } from "./use-pay.js";

/* ---------- categories (guessed from the market text) ---------- */
const CATS = [
  { id: "crypto",   label: "Crypto",   icon: "₿",  re: /btc|bitcoin|eth|solana|\bsol\b|crypto|coin|token|pump|moon|freedom|memecoin|elon|doge|airdrop|chart/i },
  { id: "sports",   label: "Sports",   icon: "⚽", re: /match|win|league|cup|champions|nba|fifa|goal|zvezda|partizan|real|barca|psg|ufc|fight|tennis|f1|race|game/i },
  { id: "politics", label: "Politics", icon: "🏛", re: /trump|biden|election|president|vote|war|putin|government|minister|vučić|vucic|congress|nato/i },
  { id: "fun",      label: "Degen fun", icon: "🎲", re: /./ },
];
export const CATEGORY_LIST = CATS;
export const categoryOf = desc => CATS.find(c => c.re.test(desc || "")) || CATS[3];

/* ---------- animated backdrop: drifting glow orbs + slow perspective grid (CSS only, GPU-cheap) ---------- */
export function Backdrop() {
  return (
    <div className="fx-bg" aria-hidden="true">
      <div className="fx-grid" />
      <i className="o1" /><i className="o2" /><i className="o3" />
    </div>
  );
}

/* ---------- count-up number ---------- */
export function CountUp({ value, duration = 1200, format = v => Math.round(v).toLocaleString() }) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now(), a = from.current, b = Number(value) || 0;
    let raf;
    const step = t => {
      const k = Math.min(1, (t - start) / duration), e = 1 - Math.pow(1 - k, 3);
      setV(a + (b - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(v)}</>;
}

/* ---------- live price strip (CoinGecko public API, refreshed every minute) ---------- */
export function PriceStrip() {
  const [p, setP] = useState(null);
  useEffect(() => {
    let dead = false;
    const load = () => fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,bonk,dogwifcoin&vs_currencies=usd&include_24hr_change=true")
      .then(r => r.json()).then(d => { if (!dead) setP(d); }).catch(() => {});
    load(); const t = setInterval(load, 60000);
    return () => { dead = true; clearInterval(t); };
  }, []);
  const rows = [["BTC", "bitcoin"], ["ETH", "ethereum"], ["SOL", "solana"], ["BONK", "bonk"], ["WIF", "dogwifcoin"]];
  const fmt = n => (n >= 1 ? n.toLocaleString(undefined, { maximumFractionDigits: n > 1000 ? 0 : 2 }) : n.toPrecision(3));
  const items = rows.map(([s, id]) => {
    const d = p?.[id]; const ch = d?.usd_24h_change ?? 0;
    return <span key={s} className="px-it"><b>{s}</b>{d ? <>${fmt(d.usd)} <em className={ch >= 0 ? "up" : "dn"}>{ch >= 0 ? "▲" : "▼"} {Math.abs(ch).toFixed(2)}%</em></> : <em>…</em>}</span>;
  });
  return (
    <div className="px-strip" aria-label="Live crypto prices">
      <span className="px-live"><i />LIVE PRICES</span>
      <div className="px-track"><div>{items}{items}</div></div>
    </div>
  );
}

/* ---------- hero carousel ---------- */
// Optional artwork: drop /public/promo/slide1.webp … slide3.webp (from the ChatGPT prompt) and it is shown;
// until then each slide uses its own animated CSS scene.
function Art({ n, children }) {
  const [ok, setOk] = useState(true);
  return (
    <div className="hs-art">
      {children}
      {ok && <img src={`/promo/slide${n}.webp`} alt="" onError={() => setOk(false)} />}
    </div>
  );
}
function CoinRain() {
  return (
    <div className="coins" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => <span key={i} className="coin" style={{ left: `${8 + i * 10}%`, animationDelay: `${(i * 0.73) % 4}s`, animationDuration: `${3.6 + (i % 3)}s` }}>F</span>)}
      <div className="stack">{[0, 1, 2, 3, 4].map(i => <span key={i} className="chip3d" style={{ bottom: i * 12 }} />)}</div>
    </div>
  );
}
function Scoreboard() {
  return (
    <div className="board3d" aria-hidden="true">
      <div className="bd-top">LIVE · 87'</div>
      <div className="bd-row"><span>⚽ HOME</span><b>2</b></div>
      <div className="bd-row"><span>⚽ AWAY</span><b>1</b></div>
      <div className="bd-odds"><span className="y">YES ×1.90</span><span className="n">NO ×1.90</span></div>
    </div>
  );
}
function Trophy() {
  return (
    <div className="trophy" aria-hidden="true">
      <div className="rays" />
      <div className="cup">🏆</div>
      <div className="spark s1">✦</div><div className="spark s2">✦</div><div className="spark s3">✦</div>
    </div>
  );
}

export function HeroCarousel({ stats, onBrowse, onCreate, onRanks }) {
  const pay = usePayOn();
  const slides = [
    { k: "PEER-TO-PEER PREDICTION MARKET", h: <>Bet on anything.<br /><em>{pay ? "Win in $FREEDOM." : "Prove you called it."}</em></>, p: pay ? "Create a YES/NO market, someone takes the other side, the winner takes 95% of the pool. No bookmaker. No house edge." : "Create a YES/NO market and someone takes the other side. Free bets are open: no tokens move, the win goes on the leaderboard.", cta: ["Browse markets →", onBrowse], art: <CoinRain /> },
    { k: "SPORTS · CRYPTO · POLITICS · DEGEN FUN", h: <>Your call.<br /><em>Your market.</em></>, p: "Will your team win tonight? Will SOL flip the next level? Put a clear YES/NO question on the board and lock your side.", cta: ["Create a market →", onCreate], art: <Scoreboard /> },
    { k: "RANKINGS", h: <>Climb the board.<br /><em>Become the whale.</em></>, p: "Every settled win counts. Top degens get the crown on the Freedom Bets leaderboard.", cta: ["See rankings →", onRanks], art: <Trophy /> },
  ];
  const [i, setI] = useState(0);
  const [pause, setPause] = useState(false);
  useEffect(() => { if (pause) return; const t = setTimeout(() => setI(x => (x + 1) % slides.length), 6500); return () => clearTimeout(t); }, [i, pause]);
  return (
    <section className="hs" onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)} aria-roledescription="carousel">
      {slides.map((s, n) => (
        <div key={n} className={"hs-slide" + (n === i ? " on" : "")} aria-hidden={n !== i}>
          <div className="hs-copy">
            <div className="kicker">● {s.k}</div>
            <h2>{s.h}</h2>
            <p>{s.p}</p>
            <div className="stats">
              <div><b><CountUp value={stats.open} /></b><span>OPEN MARKETS</span></div>
              {(pay || stats.pool > 0) && <div><b><CountUp value={stats.pool} /></b><span>$FREE IN PLAY</span></div>}
              <div><b><CountUp value={stats.resolved} /></b><span>SETTLED</span></div>
            </div>
            {s.cta[1] && <button className="fb-btn hs-cta" onClick={s.cta[1]} tabIndex={n === i ? 0 : -1}>{s.cta[0]}</button>}
          </div>
          <Art n={n + 1}>{s.art}</Art>
        </div>
      ))}
      <div className="hs-dots">
        {slides.map((_, n) => <button key={n} className={n === i ? "on" : ""} onClick={() => setI(n)} aria-label={`Slide ${n + 1}`}><i style={{ animationPlayState: pause ? "paused" : "running" }} key={i} /></button>)}
      </div>
    </section>
  );
}

/* ---------- activity feed from real bets ---------- */
const ago = d => { if (!d) return "now"; const s = (Date.now() - d.getTime()) / 1000; if (s < 60) return "now"; if (s < 3600) return `${Math.floor(s / 60)}m`; if (s < 86400) return `${Math.floor(s / 3600)}h`; return `${Math.floor(s / 86400)}d`; };
export function ActivityFeed({ bets }) {
  const ev = [];
  bets.filter(b => b.status !== "cancelled").slice(0, 30).forEach(b => {
    const d = b.createdAt?.toDate ? b.createdAt.toDate() : null;
    if (b.status === "resolved" && b.winner) ev.push({ k: b.id + "r", ic: "🏆", c: "gold", t: <><b>@{b.winner === b.side ? b.creator : b.opponent}</b> won <b>{Math.floor((b.amount || 0) * 1.9).toLocaleString()}</b> $FREE</>, s: b.desc, d });
    else if (b.opponent) ev.push({ k: b.id + "a", ic: "🤝", c: "green", t: <><b>@{b.opponent}</b> took {b.side === "YES" ? "NO" : "YES"} vs <b>@{b.creator}</b></>, s: b.desc, d });
    else ev.push({ k: b.id + "c", ic: "＋", c: "purple", t: <><b>@{b.creator}</b> opened a market</>, s: b.desc, d });
  });
  return (
    <div className="feed">
      <div className="fb-sec" style={{ marginBottom: 8 }}><h3>⚡ Live activity</h3></div>
      {ev.length === 0 ? <div className="fb-empty">Nothing yet.</div> : ev.slice(0, 7).map((e, i) => (
        <div key={e.k} className={"feed-it " + e.c} style={{ animationDelay: `${i * 70}ms` }}>
          <span className="ic">{e.ic}</span>
          <div className="tx"><div>{e.t}</div><small>{String(e.s).slice(0, 52)}</small></div>
          <span className="ago">{ago(e.d)}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- confetti burst (canvas, removed when done) ---------- */
export function confetti(x = window.innerWidth / 2, y = window.innerHeight / 3) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas"); c.className = "fx-confetti"; document.body.appendChild(c);
  const dpr = Math.min(devicePixelRatio || 1, 2); c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const g = c.getContext("2d"); g.scale(dpr, dpr);
  const cols = ["#22e584", "#9b5cff", "#ffc94d", "#3ad4ff", "#ff4d6d", "#ffffff"];
  const ps = Array.from({ length: 140 }, () => ({ x, y, vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 3, r: Math.random() * 6 + 3, a: Math.random() * 6, va: (Math.random() - .5) * .3, c: cols[Math.floor(Math.random() * cols.length)], life: 0 }));
  const t0 = performance.now();
  const tick = t => {
    g.clearRect(0, 0, innerWidth, innerHeight);
    ps.forEach(p => { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); });
    if (t - t0 < 2600) requestAnimationFrame(tick); else c.remove();
  };
  requestAnimationFrame(tick);
}

/* ---------- little coin pop on a button press ---------- */
export function coinPop(e) {
  const r = e.currentTarget.getBoundingClientRect();
  for (let i = 0; i < 7; i++) {
    const s = document.createElement("span"); s.className = "fx-pop"; s.textContent = "F";
    s.style.left = `${r.left + r.width / 2}px`; s.style.top = `${r.top + r.height / 2}px`;
    s.style.setProperty("--dx", `${(Math.random() - .5) * 140}px`); s.style.setProperty("--dy", `${-40 - Math.random() * 80}px`);
    document.body.appendChild(s); setTimeout(() => s.remove(), 900);
  }
}
