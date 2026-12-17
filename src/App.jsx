import { useState, useEffect } from "react";
import {
  collection, onSnapshot, doc, setDoc,
  updateDoc, query, orderBy, serverTimestamp
} from "firebase/firestore";
import { pfStatus, pfDeposit, pfSign, pfSettle, pfInspect, pfCheckStake } from "./pf-pay.js";
import { usePayOn, tokensInPlay } from "./use-pay.js";
import { db } from "./firebase";
import { ensureWalletLogin } from "./wallet-login.js";
import { bootMusic, isMuted, setMuted, onMute } from "./music";
import { Backdrop, HeroCarousel, PriceStrip, ActivityFeed, categoryOf, CATEGORY_LIST, confetti, coinPop } from "./fx";
import "./fx.css";

// ─── Constants ────────────────────────────────────────────────────────────────
const T = {
  bg:        "#070a12",
  surface:   "#0f1424",
  card:      "#131a2e",
  border:    "#222b47",
  green:     "#22e584",
  greenDim:  "#12b866",
  purple:    "#9b5cff",
  purpleDim: "#6d34e0",
  text:      "#f3f5ff",
  muted:     "#8790b3",
  dim:       "#3a4366",
  red:       "#ff4d6d",
  gold:      "#ffc94d",
};

const AMOUNTS      = [100, 500, 1000];
const FREEDOM_MINT = "DGNPSiTrX5xnKcpVKBaXUsWBZbFuA2cJcb7fUJmoAJrd";
// Solana RPC for staking. Set VITE_SOLANA_RPC in Vercel env (never commit the key).
// The public mainnet RPC rejects browser requests (403), so this must be set in production.
const SOLANA_RPC   = import.meta.env.VITE_SOLANA_RPC || undefined;
const PRIORITY_FEE = 500000;

// ─── Wallet helpers: any Solana wallet via pf-wallet.js ─────────────────────────────
async function connectPhantom() {
  try {
    const W = (window.PFWallet?.provider||(window.solana?.isPhantom?window.solana:null));
    if (!W) { alert("No Solana wallet found."); return null; }
    const resp = await W.connect();
    return resp.publicKey.toString();
  } catch { return null; }
}

// Stake: goes to the escrow announced by the payout server, tagged with this bet's id.
async function sendDepositToEscrow(amount, betId, setStatus) {
  try {
    const r = await pfDeposit({ game: "bets", room: betId, amount, rpc: SOLANA_RPC, onStatus: setStatus });
    return { ok: true, signature: r.signature, wallet: r.wallet };
  } catch (e) {
    setStatus("Error: " + e.message);
    return { ok: false, err: e.message };
  }
}

// ─── Logo ─────────────────────────────────────────────────────────────────────
function Logo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <polygon points="50,4 92,27 92,73 50,96 8,73 8,27" fill={T.purple} opacity="0.1" />
      <polygon points="50,4 92,27 92,73 50,96 8,73 8,27" fill="none" stroke={T.purple} strokeWidth="3" />
      <ellipse cx="50" cy="44" rx="26" ry="24" fill={T.green} opacity="0.12" />
      <ellipse cx="50" cy="44" rx="26" ry="24" fill="none" stroke={T.green} strokeWidth="2.5" />
      <circle cx="40" cy="42" r="7" fill={T.green} />
      <circle cx="60" cy="42" r="7" fill={T.green} />
      <circle cx="40" cy="42" r="3" fill={T.bg} />
      <circle cx="60" cy="42" r="3" fill={T.bg} />
      <path d="M33 60 Q50 68 67 60" stroke={T.green} strokeWidth="2" fill="none" />
      <rect x="38" y="62" width="7"  height="10" rx="2" fill={T.green} />
      <rect x="47" y="62" width="6"  height="10" rx="2" fill={T.green} />
      <rect x="55" y="62" width="7"  height="10" rx="2" fill={T.green} />
      <circle cx="78" cy="22" r="11" fill={T.purple} />
      <text x="78" y="27" textAnchor="middle" fill="white" fontSize="13" fontWeight="bold" fontFamily="Arial">7</text>
    </svg>
  );
}

// ─── Deposit Overlay — shown during SPL token transfer ────────────────────────
function DepositOverlay({ amount, status, onAbort }) {
  const isConfirmed = status?.includes("confirmed") || status?.includes("✅");
  const isError     = status?.startsWith("Error");
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1000,
      background: "rgba(6,11,18,0.96)",
      backdropFilter: "blur(12px)",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
      padding: "24px", fontFamily: "'Outfit', sans-serif",
    }}>
      <Logo size={56} />
      <div style={{ fontSize: "1.1rem", fontWeight: 800, color: T.text, marginTop: "16px", marginBottom: "6px" }}>
        Depositing to Escrow
      </div>
      <div style={{ fontSize: "0.75rem", color: T.muted, marginBottom: "24px" }}>
        Sending <strong style={{ color: T.gold }}>{amount} $FREE</strong> to escrow
      </div>

      {/* Escrow address */}
      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "8px", padding: "10px 14px", marginBottom: "20px", maxWidth: "340px", width: "100%" }}>
        <div style={{ fontSize: "0.62rem", color: T.muted, marginBottom: "4px", letterSpacing: "0.1em" }}>ESCROW ADDRESS</div>
        <div style={{ fontSize: "0.7rem", color: T.green, fontFamily: "monospace", wordBreak: "break-all" }}>Checked by the Project Freedom payout server</div>
      </div>

      {/* Status */}
      <div style={{
        padding: "12px 20px", borderRadius: "8px", marginBottom: "20px",
        background: isConfirmed ? "rgba(45,255,126,0.08)" : isError ? "rgba(255,77,106,0.08)" : "rgba(196,78,255,0.08)",
        border: `1px solid ${isConfirmed ? T.green : isError ? T.red : T.purple}44`,
        color: isConfirmed ? T.green : isError ? T.red : T.purple,
        fontSize: "0.82rem", fontWeight: 600, textAlign: "center", maxWidth: "340px", width: "100%",
        minHeight: "46px", display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {!isConfirmed && !isError && (
          <span style={{ display: "inline-block", width: "14px", height: "14px", border: `2px solid ${T.purple}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", marginRight: "8px", flexShrink: 0 }} />
        )}
        {status || "Initializing..."}
      </div>

      {/* Prize pool info */}
      <div style={{ display: "flex", justifyContent: "space-between", maxWidth: "340px", width: "100%", marginBottom: "20px" }}>
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "8px", padding: "10px 14px", flex: 1, marginRight: "8px", textAlign: "center" }}>
          <div style={{ fontSize: "0.62rem", color: T.muted, marginBottom: "3px" }}>YOUR STAKE</div>
          <div style={{ fontSize: "0.9rem", fontWeight: 800, color: T.gold }}>{amount} $FREE</div>
        </div>
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "8px", padding: "10px 14px", flex: 1, textAlign: "center" }}>
          <div style={{ fontSize: "0.62rem", color: T.muted, marginBottom: "3px" }}>WIN UP TO</div>
          <div style={{ fontSize: "0.9rem", fontWeight: 800, color: T.green }}>{(amount * 1.9).toLocaleString()} $FREE</div>
        </div>
      </div>

      {!isConfirmed && (
        <button onClick={onAbort} style={{ padding: "10px 24px", background: "transparent", border: `1px solid ${T.border}`, borderRadius: "8px", color: T.muted, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer" }}>
          Cancel
        </button>
      )}
    </div>
  );
}

// ─── Status Pill ──────────────────────────────────────────────────────────────
function Pill({ status }) {
  const map = {
    open:          { label: "Open",          bg: "rgba(45,255,126,0.12)",  color: T.green  },
    active:        { label: "Active",        bg: "rgba(255,209,102,0.12)", color: T.gold   },
    pending_claim: { label: "Claim Pending", bg: "rgba(196,78,255,0.12)",  color: T.purple },
    resolved:      { label: "Resolved",      bg: "rgba(122,128,160,0.1)",  color: T.muted  },
    draw:          { label: "Draw",          bg: "rgba(122,128,160,0.1)",  color: T.muted  },
    cancelled:     { label: "Cancelled",     bg: "rgba(122,128,160,0.1)",  color: T.muted  },
  };
  const s = map[status] || map.open;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: s.bg, color: s.color, border: `1px solid ${s.color}33`, padding: "3px 9px", borderRadius: "20px", fontSize: "0.68rem", fontWeight: 600, whiteSpace: "nowrap" }}>
      <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: s.color, flexShrink: 0 }} />
      {s.label}
    </span>
  );
}

// ─── Shell: ticker, sidebar, top bar, hero, mobile nav ────────────────────────
const NAV = [
  { id: "bet",   icon: "＋", label: "New Bet"      },
  { id: "live",  icon: "◉",  label: "Live Markets" },
  { id: "board", icon: "🏆", label: "Rankings"     },
  { id: "admin", icon: "⚙",  label: "Admin"        },
];
const TITLES = { bet: "Create a market", live: "Live markets", board: "Rankings", admin: "Admin" };
const short = w => (w ? `${w.slice(0, 4)}…${w.slice(-4)}` : "");

function Ticker() {
  const pay = usePayOn();
  const txt = "◆ $FREEDOM BETS ◆ BET ON ANYTHING ◆ " + (pay ? "1.90× PAYOUT ◆ WINNER TAKES 95% OF THE POOL" : "FREE BETS ARE OPEN ◆ JUST FOR FUN, NO TOKENS") + " ◆ BUILT BY THE TRENCHES, FOR THE TRENCHES ◆ DEGENS ONLY ";
  return <div className="fb-ticker"><div>{[0, 1, 2].map(i => <span key={i}>{txt}</span>)}</div></div>;
}

function MuteBtn() {
  const [m, setM] = useState(isMuted());
  useEffect(() => onMute(setM), []);
  return <button className="fb-icon" onClick={() => setMuted(!m)} aria-label={m ? "Turn music on" : "Mute music"} title={m ? "Music off" : "Music on"}>{m ? "🔇" : "🔊"}</button>;
}

function Sidebar({ tab, setTab, liveBets, username, wallet, onLogout, onConnectWallet }) {
  return (
    <aside className="fb-side">
      <div className="fb-brand"><Logo size={40} /><div><b>FREEDOM <span>BETS</span></b><small>DEGENSAFE · $FREEDOM</small></div></div>
      <div className="fb-navlbl">MENU</div>
      {NAV.map(n => (
        <button key={n.id} className={"fb-nav" + (tab === n.id ? " on" : "")} onClick={() => setTab(n.id)}>
          <span className="ic">{n.icon}</span>{n.label}
          {n.id === "live" && liveBets > 0 && <span className="badge">{liveBets}</span>}
        </button>
      ))}
      <div className="fb-sidefoot">
        <div className="fb-user">
          <div className="fb-ava">{(username || "?").slice(0, 1).toUpperCase()}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="nm">@{username}</div>
            {wallet ? <div className="wl">{short(wallet)}</div> : <button className="wl off" style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }} onClick={onConnectWallet}>Connect wallet →</button>}
          </div>
          <button className="fb-icon" style={{ width: 32, height: 32, fontSize: ".8rem" }} onClick={onLogout} title="Log out" aria-label="Log out">⎋</button>
        </div>
      </div>
    </aside>
  );
}

function TopBar({ tab, liveBets, wallet, onConnectWallet }) {
  return (
    <header className="fb-top">
      <h1>{TITLES[tab]}</h1>
      <span className="fb-live"><i />LIVE {liveBets}</span>
      <div className="sp" />
      {wallet ? <span className="fb-chip green">● {short(wallet)}</span> : <button className="fb-btn" onClick={onConnectWallet}>Connect Wallet</button>}
      <MuteBtn />
    </header>
  );
}

function Hero({ bets, onCta }) {
  const pool = bets.reduce((s, b) => s + (b.amount || 0) * (b.opponent ? 2 : 1), 0);
  const open = bets.filter(b => b.status === "open").length;
  const resolved = bets.filter(b => ["resolved", "draw"].includes(b.status)).length;
  const sample = bets.find(b => b.status === "open") || { desc: "Will $FREEDOM flip the moon this month?", amount: 1000 };
  return (
    <section className="fb-hero">
      <div style={{ position: "relative", zIndex: 1 }}>
        <div className="kicker">● PEER-TO-PEER PREDICTION MARKET</div>
        <h2>Bet on anything. <em>Win in $FREEDOM.</em></h2>
        <p>Create a YES/NO market, someone takes the other side, the winner takes 95% of the pool. No bookmaker, no house odds — just you vs the trenches.</p>
        <div className="stats">
          <div><b>{open}</b><span>OPEN MARKETS</span></div>
          <div><b>{pool.toLocaleString()}</b><span>$FREE IN PLAY</span></div>
          <div><b>{resolved}</b><span>SETTLED</span></div>
        </div>
        {onCta && <button className="fb-btn" style={{ marginTop: 20, padding: "12px 20px", fontSize: ".95rem" }} onClick={onCta}>Browse live markets →</button>}
      </div>
      <div className="fb-ticket" aria-hidden="true">
        <div className="t1">FEATURED MARKET</div>
        <div className="t2">{String(sample.desc).slice(0, 70)}</div>
        <div className="odds"><div className="y">YES<small>×1.90</small></div><div className="n">NO<small>×1.90</small></div></div>
        <div style={{ marginTop: 10, fontSize: ".72rem", color: "var(--mute)" }}>Stake <b style={{ color: "var(--gold)" }}>{(sample.amount || 0).toLocaleString()} $FREE</b></div>
      </div>
    </section>
  );
}

function PausedNotice() {
  const [on, setOn] = useState(true);
  useEffect(() => { pfStatus().then(st => setOn(!!st.enabled)).catch(() => setOn(false)); }, []);
  if (on) return null;
  return <div className="fb-notice"><span style={{ fontSize: "1.2rem" }}>🔒</span><div><b>Token bets are paused</b> while we upgrade the escrow. <b>Free bets are open</b>: pick 🎮 Free when you place a bet.</div></div>;
}

function BottomNav({ tab, setTab, liveBets }) {
  return (
    <nav className="fb-bottom">
      {NAV.map(n => (
        <button key={n.id} className={tab === n.id ? "on" : ""} onClick={() => setTab(n.id)}>
          <span className="ic">{n.icon}</span>{n.label.replace(" Markets", "")}
          {n.id === "live" && liveBets > 0 && <span className="badge">{liveBets}</span>}
        </button>
      ))}
    </nav>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────
function SectionHeader({ title, count }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
      <div style={{ fontSize: "0.85rem", fontWeight: 800, color: T.text }}>{title}</div>
      {count > 0 && <span style={{ background: T.purple, color: "white", fontSize: "0.62rem", fontWeight: 700, padding: "2px 8px", borderRadius: "20px" }}>{count}</span>}
    </div>
  );
}

// ─── Place Bet ────────────────────────────────────────────────────────────────
function BetForm({ username, wallet, onConnectWallet }) {
  const [desc, setDesc]             = useState("");
  const [amount, setAmount]         = useState(500);
  const [customMode, setCustomMode] = useState(false);
  const [customVal, setCustomVal]   = useState("");
  const [free, setFree]             = useState(false);
  const [side, setSide]             = useState("YES");
  const [done, setDone]             = useState(false);
  const [loading, setLoading]       = useState(false);
  const [wloading, setWloading]     = useState(false);
  const [depositStatus, setDepositStatus] = useState(null); // null = no overlay
  const [depositMsg, setDepositMsg] = useState("");

  const effectiveAmount = free ? 0 : customMode ? (parseInt(customVal) || 0) : amount;
  const amountValid     = free || effectiveAmount >= 1;

  const handleSubmit = async () => {
    if (!desc.trim() || !amountValid) return;
    // Every bet belongs to a wallet: the player logs in with a free signature first.
    let me;
    try { me = await ensureWalletLogin(); } catch (e) { alert(e.message); return; }
    if (free) {                          // just for fun: no tokens move
      try {
        await setDoc(doc(collection(db, "bets")), {
          desc: desc.trim(), amount: 0, free: true, side, creator: username, creatorWallet: me, creatorTx: null,
          opponent: null, opponentWallet: null, opponentTx: null, status: "open", claimedBy: null, claimedSide: null,
          proofUrl: null, proofNote: null, winner: null, createdAt: serverTimestamp(),
        });
      } catch (e) { alert("Could not place the bet: " + e.message); return; }
      setDone(true); confetti(); setDesc(""); setTimeout(() => setDone(false), 3000);
      return;
    }

    // Show deposit overlay
    setDepositStatus("starting");
    setDepositMsg("Initializing...");

    const ref = doc(collection(db, "bets"));
    const result = await sendDepositToEscrow(effectiveAmount, ref.id, (msg) => {
      setDepositMsg(msg);
    });

    if (!result.ok) {
      // Keep overlay visible with error, then close after 3s
      setTimeout(() => setDepositStatus(null), 3000);
      return;
    }

    // Deposit confirmed — save bet to Firebase
    try {
      await setDoc(ref, {
        desc:          desc.trim(),
        amount:        effectiveAmount,
        side:          side,
        creator:       username,
        creatorWallet: result.wallet,
        creatorTx:     result.signature,
        opponent:      null,
        opponentWallet: null,
        opponentTx:    null,
        status:        "open",
        claimedBy:     null,
        claimedSide:   null,
        proofUrl:      null,
        proofNote:     null,
        winner:        null,
        createdAt:     serverTimestamp(),
      });
      setDepositStatus(null);
      setDone(true);
      confetti();
      setDesc("");
      setCustomVal("");
      setCustomMode(false);
      setTimeout(() => setDone(false), 3000);
    } catch (e) {
      setDepositMsg("Error saving bet: " + e.message);
      setTimeout(() => setDepositStatus(null), 3000);
    }
  };

  return (
    <>
      {depositStatus && (
        <DepositOverlay
          amount={effectiveAmount}
          status={depositMsg}
          onAbort={() => setDepositStatus(null)}
        />
      )}

      <div>
        <div style={{ marginBottom: "16px" }}>
          <div style={{ fontSize: "1.1rem", fontWeight: 800, color: T.text }}>Your bet slip</div>
          <div style={{ fontSize: "0.75rem", color: T.muted, marginTop: "2px" }}>
            Betting as <span style={{ color: T.green, fontWeight: 700 }}>@{username}</span>
          </div>
        </div>

        {/* Wallet card */}
        <div style={{ background: T.card, border: `1px solid ${wallet ? T.green + "44" : T.border}`, borderRadius: "12px", padding: "12px 14px", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: "0.68rem", color: T.muted, letterSpacing: "0.1em", marginBottom: "3px" }}>SOLANA WALLET</div>
            {wallet
              ? <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: T.green, boxShadow: `0 0 6px ${T.green}` }} />
                  <span style={{ fontSize: "0.78rem", fontWeight: 700, color: T.green, fontFamily: "monospace" }}>{wallet.slice(0,6)}...{wallet.slice(-4)}</span>
                  <span style={{ fontSize: "0.65rem", color: T.muted }}>✓ Connected</span>
                </div>
              : <div style={{ fontSize: "0.75rem", color: T.muted }}>Not connected</div>
            }
          </div>
          {!wallet && (
            <button onClick={async () => { setWloading(true); await onConnectWallet(); setWloading(false); }} disabled={wloading}
              style={{ padding: "9px 14px", background: `linear-gradient(135deg,${T.purple},${T.purpleDim})`, border: "none", borderRadius: "8px", color: "white", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}>
              {wloading ? "Connecting..." : "🔗 Connect"}
            </button>
          )}
        </div>

        {/* Description */}
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "12px", overflow: "hidden", marginBottom: "12px" }}>
          <div style={{ padding: "12px 14px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: "8px" }}>
            <span>📝</span>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: T.text }}>Bet Description</span>
          </div>
          <div style={{ padding: "14px" }}>
            <textarea value={desc} onChange={e => setDesc(e.target.value.slice(0, 200))}
              placeholder='e.g. "Will Real Madrid win their next league match?"'
              rows={3}
              style={{ width: "100%", background: T.surface, border: `1px solid ${T.border}`, borderRadius: "8px", color: T.text, fontSize: "0.88rem", padding: "11px 12px", resize: "none", outline: "none", boxSizing: "border-box", lineHeight: 1.6, fontFamily: "inherit", transition: "border-color 0.2s" }}
              onFocus={e => { e.target.style.borderColor = T.green; }} onBlur={e => { e.target.style.borderColor = T.border; }}
            />
            <div style={{ marginTop: "8px", padding: "10px 12px", background: "rgba(255,209,102,0.06)", border: "1px solid rgba(255,209,102,0.2)", borderRadius: "8px", display: "flex", gap: "8px" }}>
              <span style={{ flexShrink: 0 }}>⚠️</span>
              <div style={{ fontSize: "0.75rem", color: "#c8a84a", lineHeight: 1.55 }}>
                Bet must have a <strong>clear, verifiable YES/NO outcome.</strong> Ambiguous bets will be declared a <span style={{ color: T.red, fontWeight: 700 }}>DRAW</span> and tokens returned.
              </div>
            </div>
          </div>
        </div>

        {/* Stake */}
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "12px", overflow: "hidden", marginBottom: "12px" }}>
          <div style={{ padding: "12px 14px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: "8px" }}>
            <span>💎</span>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: T.text }}>Stake Amount</span>
          </div>
          <div style={{ padding: "14px" }}>
            <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
              <button onClick={() => { setFree(true); setCustomMode(false); setCustomVal(""); }} style={{ flex: 1, padding: "13px 0", background: free ? "rgba(255,201,77,0.12)" : T.surface, border: `2px solid ${free ? T.gold : T.border}`, borderRadius: "10px", color: free ? T.gold : T.muted, fontSize: "0.9rem", fontWeight: 800, cursor: "pointer" }}>
                🎮
                <div style={{ fontSize: "0.58rem", fontWeight: 600, marginTop: "2px", opacity: 0.8 }}>Free</div>
              </button>
              {AMOUNTS.map(a => (
                <button key={a} onClick={() => { setAmount(a); setFree(false); setCustomMode(false); setCustomVal(""); }} style={{ flex: 1, padding: "13px 0", background: !free && !customMode && amount === a ? "rgba(45,255,126,0.1)" : T.surface, border: `2px solid ${!free && !customMode && amount === a ? T.green : T.border}`, borderRadius: "10px", color: !free && !customMode && amount === a ? T.green : T.muted, fontSize: "1.05rem", fontWeight: 800, cursor: "pointer", transition: "all 0.18s" }}>
                  {a.toLocaleString()}
                  <div style={{ fontSize: "0.58rem", fontWeight: 600, marginTop: "2px", opacity: 0.7 }}>$FREE</div>
                </button>
              ))}
              <button onClick={() => { setCustomMode(true); setFree(false); setCustomVal(""); }} style={{ flex: 1, padding: "13px 0", background: customMode ? "rgba(196,78,255,0.1)" : T.surface, border: `2px solid ${customMode ? T.purple : T.border}`, borderRadius: "10px", color: customMode ? T.purple : T.muted, fontSize: "0.72rem", fontWeight: 800, cursor: "pointer", transition: "all 0.18s" }}>
                ✏️
                <div style={{ fontSize: "0.58rem", fontWeight: 600, marginTop: "2px", opacity: 0.8 }}>Custom</div>
              </button>
            </div>
            {customMode && (
              <div style={{ position: "relative" }}>
                <input type="number" value={customVal} onChange={e => setCustomVal(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="Enter amount..." min={1} autoFocus
                  style={{ width: "100%", padding: "12px 60px 12px 14px", background: T.surface, border: `2px solid ${customVal && parseInt(customVal) >= 1 ? T.purple : T.border}`, borderRadius: "10px", color: T.text, fontSize: "1.05rem", fontWeight: 700, outline: "none", boxSizing: "border-box", fontFamily: "inherit" }}
                  onFocus={e => { e.target.style.borderColor = T.purple; }} onBlur={e => { e.target.style.borderColor = customVal && parseInt(customVal) >= 1 ? T.purple : T.border; }}
                />
                <span style={{ position: "absolute", right: "14px", top: "50%", transform: "translateY(-50%)", fontSize: "0.72rem", fontWeight: 700, color: T.purple }}>$FREE</span>
              </div>
            )}
          </div>
        </div>

        {/* Side */}
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "12px", overflow: "hidden", marginBottom: "12px" }}>
          <div style={{ padding: "12px 14px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: "8px" }}>
            <span>⚔️</span>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: T.text }}>Your Prediction</span>
          </div>
          <div style={{ padding: "14px", display: "flex", gap: "10px" }}>
            {[
              { v: "YES", label: "YES", sub: "I think it will happen",  color: T.green, bg: "rgba(45,255,126,0.08)", icon: "✅" },
              { v: "NO",  label: "NO",  sub: "I think it won't happen", color: T.red,   bg: "rgba(255,77,106,0.08)", icon: "❌" },
            ].map(s => (
              <button key={s.v} onClick={() => setSide(s.v)} style={{ flex: 1, padding: "14px 10px", background: side === s.v ? s.bg : T.surface, border: `2px solid ${side === s.v ? s.color : T.border}`, borderRadius: "10px", textAlign: "left", cursor: "pointer", transition: "all 0.18s" }}>
                <div style={{ fontSize: "1.4rem", marginBottom: "4px" }}>{s.icon}</div>
                <div style={{ fontSize: "1rem", fontWeight: 800, color: side === s.v ? s.color : T.muted }}>{s.label}</div>
                <div style={{ fontSize: "0.65rem", color: T.muted, marginTop: "2px" }}>{s.sub}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Summary */}
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: "12px", padding: "14px", marginBottom: "14px" }}>
          <div style={{ fontSize: "0.72rem", fontWeight: 700, color: T.muted, marginBottom: "10px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Bet Summary</div>
          {[
            ["Your stake",       `${effectiveAmount.toLocaleString()} $FREE`,        T.text  ],
            ["Potential return", `${(effectiveAmount*1.9).toLocaleString()} $FREE`,  T.green ],
            ["Platform fee",     "5%",                                                T.muted ],
            ["Payout",           "Verified on-chain",                                 T.muted ],
          ].map(([k, v, c]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
              <span style={{ fontSize: "0.78rem", color: T.muted }}>{k}</span>
              <span style={{ fontSize: "0.78rem", fontWeight: 700, color: c }}>{v}</span>
            </div>
          ))}
        </div>

        <button onClick={handleSubmit} disabled={loading || !desc.trim() || !amountValid || (!wallet && !free)} style={{
          width: "100%", padding: "16px",
          background: done ? T.greenDim : (!desc.trim() || !amountValid || (!wallet && !free)) ? T.dim : `linear-gradient(135deg,${T.purple},${T.purpleDim})`,
          border: "none", borderRadius: "12px", color: "white",
          fontSize: "1rem", fontWeight: 800,
          cursor: (desc.trim() && amountValid && (wallet || free)) ? "pointer" : "not-allowed",
          transition: "all 0.3s",
        }}>
          {done ? "✅  Bet Placed!" : free ? "🎮 Place free bet · just for fun" : !wallet ? "🔗 Connect Wallet First" : `Lock ${effectiveAmount.toLocaleString()} $FREE → Escrow`}
        </button>
        <div style={{ textAlign: "center", marginTop: "8px", fontSize: "0.68rem", color: T.muted }}>
          🔐 Real SPL token transfer · any Solana wallet · Solana Mainnet
        </div>
      </div>
    </>
  );
}

// ─── Bet Card ─────────────────────────────────────────────────────────────────
function BetCard({ bet, onClaim, onAccept, onRefund, delay = 0 }) {
  const [confirming, setConfirming] = useState(false);
  const oppSide      = bet.side === "YES" ? "NO" : "YES";
  const oppSideColor = bet.side === "YES" ? T.red : T.green;
  const timeStr      = bet.createdAt?.toDate ? bet.createdAt.toDate().toLocaleDateString() : "just now";
  const pool         = (bet.amount || 0) * (bet.opponent ? 2 : 1);
  const odd = side => {
    const mine = bet.side === side, taken = mine || (bet.opponent && !mine);
    const canPick = bet.status === "open" && onAccept && !mine;
    const won = bet.status === "resolved" && bet.winner === side, lost = bet.status === "resolved" && bet.winner && bet.winner !== side;
    return (
      <div className={"fb-odd " + side.toLowerCase() + (canPick ? " pick" : "") + (won ? " won" : "") + (lost || (bet.status !== "open" && !taken) ? " taken" : "")}
        onClick={canPick ? e => { coinPop(e); setConfirming(true); } : undefined} role={canPick ? "button" : undefined}>
        <span>{side}<small>{mine ? `@${bet.creator}` : bet.opponent ? `@${bet.opponent}` : "Take this side"}</small></span>
        <span className="x">{won ? "🏆 WON" : "×1.90"}</span>
      </div>
    );
  };
  return (
    <div className="fb-mkt" style={{ animationDelay: `${delay}ms` }}>
      <div className="hd">
        <div className="fb-ava ava">{(bet.creator || "?").slice(0, 1).toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 0 }}><div className="who">@{bet.creator}</div><div className="when">{timeStr}</div></div>
        <Pill status={bet.status} />
      </div>
      <div className="catb">{categoryOf(bet.desc).icon} {categoryOf(bet.desc).label}</div>
      <div className="q">{bet.desc}</div>
      <div className="meta">{bet.free ? <><span>Stake <b>🎮 Free bet</b></span><span>Just for fun</span></> : <><span>Stake <b>{(bet.amount || 0).toLocaleString()} $FREE</b></span><span>Pool <b>{pool.toLocaleString()}</b></span></>}</div>
      <div className="mlbl"><span>{bet.opponent ? "Fully matched" : "Waiting for a taker"}</span><span>{bet.opponent ? "100%" : "50%"}</span></div>
      <div className="match"><i style={{ width: bet.opponent ? "100%" : "50%" }} /></div>
      <div className="fb-odds">{odd("YES")}{odd("NO")}</div>

      {bet.status === "open" && onAccept && confirming && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: 12 }}>
          <div style={{ padding: "10px 12px", background: `${oppSideColor}12`, border: `1px solid ${oppSideColor}44`, borderRadius: "10px", fontSize: "0.8rem", color: T.text, textAlign: "center", lineHeight: 1.5 }}>
            Take <strong style={{ color: oppSideColor }}>{oppSide}</strong> for <strong style={{ color: T.gold }}>{(bet.amount || 0).toLocaleString()} $FREE</strong> · win <strong style={{ color: T.green }}>{Math.floor((bet.amount || 0) * 1.9).toLocaleString()}</strong>
            <br /><span style={{ fontSize: "0.7rem", color: T.muted }}>{bet.free ? "Free bet: no tokens move" : "Your wallet will ask you to send tokens to escrow"}</span>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button onClick={() => setConfirming(false)} style={{ flex: 1, padding: "10px", background: "transparent", border: `1px solid ${T.border}`, borderRadius: "10px", color: T.muted, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
            <button onClick={() => { onAccept(bet); setConfirming(false); }} style={{ flex: 2, padding: "10px", background: `linear-gradient(135deg,${T.green},${T.greenDim})`, border: "none", borderRadius: "10px", color: "#04170d", fontSize: "0.86rem", fontWeight: 900, cursor: "pointer" }}>
              Confirm {oppSide} · {(bet.amount || 0).toLocaleString()} $FREE
            </button>
          </div>
        </div>
      )}

      {bet.status === "open" && onRefund && (() => {
        const age = bet.createdAt?.toMillis ? (Date.now() - bet.createdAt.toMillis()) / 60000 : 0;
        return age >= 31
          ? <button onClick={() => onRefund(bet)} style={{ width: "100%", marginTop: 12, padding: "10px", background: "transparent", border: `1px solid ${T.border}`, borderRadius: "10px", color: T.muted, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer" }}>↩ Cancel bet & get my stake back</button>
          : <div style={{ marginTop: 10, fontSize: "0.7rem", color: T.muted, textAlign: "center" }}>No taker yet · you can cancel and get your stake back {Math.max(1, Math.ceil(31 - age))} min from now</div>;
      })()}

      {bet.status === "active" && onClaim && (
        <button onClick={() => onClaim(bet)} style={{ width: "100%", marginTop: 12, padding: "11px", background: `linear-gradient(135deg,${T.purple},${T.purpleDim})`, border: "none", borderRadius: "10px", color: "white", fontSize: "0.86rem", fontWeight: 800, cursor: "pointer" }}>
          🏆 Claim victory
        </button>
      )}

      {bet.status === "pending_claim" && bet.claimedBy && (
        <div style={{ marginTop: 12, padding: "9px 12px", background: `rgba(155,92,255,0.1)`, border: `1px solid ${T.purple}44`, borderRadius: "10px" }}>
          <span style={{ fontSize: "0.74rem", color: T.purple, fontWeight: 600 }}>⏳ <strong>@{bet.claimedBy}</strong> claimed {bet.claimedSide} · awaiting admin review</span>
        </div>
      )}
    </div>
  );
}

// ─── Live Bets ────────────────────────────────────────────────────────────────
function LiveBets({ bets, username, wallet, onConnectWallet }) {
  const [filter, setFilter]           = useState("all");
  const [cat, setCat]                 = useState("all");
  const [claimBet, setClaimBet]       = useState(null);
  const [proofUrl, setProofUrl]       = useState("");
  const [proofNote, setProofNote]     = useState("");
  const [claimSide, setClaimSide]     = useState("YES");
  const [sent, setSent]               = useState(false);
  const [depositStatus, setDepositStatus] = useState(null);
  const [depositMsg, setDepositMsg]   = useState("");
  const [depositBet, setDepositBet]   = useState(null);

  const inCat  = b => cat === "all" || categoryOf(b.desc).id === cat;
  const open   = bets.filter(b => b.status === "open" && inCat(b));
  const active = bets.filter(b => ["active","pending_claim"].includes(b.status) && inCat(b));
  const settled = bets.filter(b => ["resolved","draw"].includes(b.status) && inCat(b));
  const catCount = id => bets.filter(b => id === "all" || categoryOf(b.desc).id === id).length;

  const handleAccept = async (bet) => {
    let me;
    try { me = await ensureWalletLogin(); } catch (e) { alert(e.message); return; }
    if (bet.creatorWallet === me) { alert("You can't take your own bet."); return; }
    // Free bets move no tokens, so they never open the escrow overlay.
    if (bet.free) {
      try {
        await updateDoc(doc(db, "bets", bet.id), { status: "active", opponent: username, opponentWallet: me, opponentTx: null });
        confetti();
      } catch (e) { alert("Could not take this bet: " + e.message); }
      return;
    }
    try { await pfCheckStake({ game: "bets", room: bet.id, deposit: bet.creatorTx, wallet: bet.creatorWallet, amount: bet.amount }); }
    catch (e) { alert(e.message); return; }
    setDepositBet(bet);
    setDepositStatus("starting");
    setDepositMsg("Initializing...");
    const result = await sendDepositToEscrow(bet.amount, bet.id, (msg) => {
      setDepositMsg(msg);
    });

    if (!result.ok) {
      setTimeout(() => { setDepositStatus(null); setDepositBet(null); }, 3000);
      return;
    }

    await updateDoc(doc(db, "bets", bet.id), {
      status:         "active",
      opponent:       username,
      opponentWallet: result.wallet,
      opponentTx:     result.signature,
    });
    setDepositStatus(null);
    setDepositBet(null);
  };

  const handleRefund = async (bet) => {
    if (!window.confirm(`Cancel this bet and get your ${bet.amount} $FREE back?`)) return;
    try {
      await ensureWalletLogin();
      const s = await pfSign({ game: "bets", room: bet.id, result: "refund", deposits: [bet.creatorTx] });
      const r = await pfSettle({ game: "bets", room: bet.id, result: "refund", deposits: [bet.creatorTx], signatures: { [s.wallet]: s.signature } });
      await updateDoc(doc(db, "bets", bet.id), { status: "cancelled", payoutTx: r.signature });
      alert("Your stake is on its way back ✅");
    } catch (e) { alert(e.message); }
  };

  const handleSubmitClaim = async () => {
    if (!proofUrl.trim() || !claimBet) return;
    if (!/^https:\/\/[^\s<>"]+$/i.test(proofUrl.trim())) { alert("The proof link must start with https://"); return; }
    let me;
    try { me = await ensureWalletLogin(); } catch (e) { alert(e.message); return; }
    if (me !== claimBet.creatorWallet && me !== claimBet.opponentWallet) { alert("Only the two players of this bet can claim it."); return; }
    try {
      await updateDoc(doc(db, "bets", claimBet.id), {
        status:        "pending_claim",
        claimedBy:     username,
        claimedSide:   claimSide,
        proofUrl:      proofUrl.trim(),
        proofNote:     proofNote,
      });
    } catch (e) { alert("Could not send the claim: " + e.message); return; }
    // Tell the owner on Telegram (only when VITE_PF_BOT_URL is set). The bot re-reads this bet from the database,
    // so this call carries only the id.
    if (import.meta.env.VITE_PF_BOT_URL) fetch(import.meta.env.VITE_PF_BOT_URL + "/api/claim", {
      method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ id: claimBet.id }),
    }).catch(() => {});
    setSent(true);
    confetti();
    setTimeout(() => { setSent(false); setClaimBet(null); setProofUrl(""); setProofNote(""); }, 2600);
  };

  return (
    <>
      {depositStatus && depositBet && (
        <DepositOverlay
          amount={depositBet.amount}
          status={depositMsg}
          onAbort={() => { setDepositStatus(null); setDepositBet(null); }}
        />
      )}

      <div>
        <div className="cat-row" style={{ marginBottom: 14 }}>
          {[{ id: "all", label: "All", icon: "✦" }, ...CATEGORY_LIST].map(c => (
            <button key={c.id} className={"cat" + (cat === c.id ? " on" : "")} onClick={() => setCat(c.id)}>
              <span className="ci">{c.icon}</span>{c.label}<small>{catCount(c.id)}</small>
            </button>
          ))}
        </div>
        <div className="fb-sec" style={{ marginBottom: 16 }}>
          <div className="fb-filters">
            {[["all", "All markets"], ["open", `Open · ${open.length}`], ["active", `In play · ${active.length}`], ["settled", "Settled"]].map(([k, l]) => (
              <button key={k} className={"fb-filter" + (filter === k ? " on" : "")} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>
        {!wallet && (
          <div style={{ background: `rgba(155,92,255,0.08)`, border: `1px solid ${T.purple}44`, borderRadius: "10px", padding: "12px 14px", marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: "0.78rem", color: T.muted }}>Connect your wallet to accept bets & send tokens to escrow</div>
            <button onClick={onConnectWallet} style={{ padding: "8px 14px", background: `linear-gradient(135deg,${T.purple},${T.purpleDim})`, border: "none", borderRadius: "8px", color: "white", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}>
              🔗 Connect
            </button>
          </div>
        )}

        {(filter === "all" || filter === "open") && <div style={{ marginBottom: "26px" }}>
          <div className="fb-sec"><h3>Open — take the other side</h3><span className="cnt">{open.length}</span></div>
          {open.length === 0
            ? <div className="fb-empty">No open markets right now. Create the first one!</div>
            : <div className="fb-grid">{open.map((b, i) => <BetCard key={b.id} bet={b} onAccept={handleAccept} onRefund={!b.free && b.creatorWallet && b.creatorWallet === wallet ? handleRefund : null} delay={i * 40} />)}</div>
          }
        </div>}

        {filter === "settled" && <div style={{ marginBottom: "26px" }}>
          <div className="fb-sec"><h3>Settled markets</h3><span className="cnt">{settled.length}</span></div>
          {settled.length === 0 ? <div className="fb-empty">Nothing settled yet.</div>
            : <div className="fb-grid">{settled.map((b, i) => <BetCard key={b.id} bet={b} delay={i * 40} />)}</div>}
        </div>}

        {(filter === "all" || filter === "active") && <div style={{ marginBottom: "26px" }}>
          <div className="fb-sec"><h3>In play & claims</h3><span className="cnt">{active.length}</span></div>
          {active.length === 0
            ? <div className="fb-empty">No markets in play.</div>
            : (
              <div className="fb-grid">
                {active.map(b => (
                  <div key={b.id}>
                    <BetCard bet={b} onClaim={b.status === "active" && wallet && (wallet === b.creatorWallet || wallet === b.opponentWallet) ? (bet) => { setClaimBet(bet); setProofUrl(""); setProofNote(""); setSent(false); } : null} />
                    {claimBet?.id === b.id && (
                      <div style={{ background: T.card, border: `1px solid ${T.purple}55`, borderTop: `3px solid ${T.purple}`, borderRadius: "0 0 12px 12px", padding: "16px", marginTop: "-2px" }}>
                        <div style={{ fontSize: "0.95rem", fontWeight: 800, color: T.text, marginBottom: "14px" }}>🏆 Claim Victory</div>
                        <div style={{ fontSize: "0.72rem", fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>I Won On Side</div>
                        <div style={{ display: "flex", gap: "8px", marginBottom: "14px" }}>
                          {["YES","NO"].map(s => (
                            <button key={s} onClick={() => setClaimSide(s)} style={{ flex: 1, padding: "11px", background: claimSide===s?(s==="YES"?"rgba(45,255,126,0.1)":"rgba(255,77,106,0.1)"):T.surface, border:`2px solid ${claimSide===s?(s==="YES"?T.green:T.red):T.border}`, borderRadius:"8px", color:claimSide===s?(s==="YES"?T.green:T.red):T.muted, fontSize:"0.95rem", fontWeight:800, cursor:"pointer" }}>
                              {s==="YES"?"✅ YES":"❌ NO"}
                            </button>
                          ))}
                        </div>
                        <div style={{ fontSize:"0.72rem", fontWeight:700, color:T.muted, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:"6px" }}>Proof Link *</div>
                        <input value={proofUrl} onChange={e=>setProofUrl(e.target.value)} placeholder="https://reuters.com/article-confirming-outcome"
                          style={{ width:"100%", padding:"11px 12px", marginBottom:"10px", background:T.surface, border:`1px solid ${proofUrl?T.green:T.border}`, borderRadius:"8px", color:T.text, fontSize:"0.82rem", outline:"none", boxSizing:"border-box", fontFamily:"inherit" }}
                          onFocus={e=>{e.target.style.borderColor=T.green;}} onBlur={e=>{e.target.style.borderColor=proofUrl?T.green:T.border;}}
                        />
                        <div style={{ fontSize:"0.72rem", fontWeight:700, color:T.muted, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:"6px" }}>Explanation (optional)</div>
                        <textarea value={proofNote} onChange={e=>setProofNote(e.target.value.slice(0,300))} placeholder="Briefly explain what the link proves..." rows={2}
                          style={{ width:"100%", padding:"11px 12px", marginBottom:"12px", background:T.surface, border:`1px solid ${T.border}`, borderRadius:"8px", color:T.text, fontSize:"0.82rem", outline:"none", resize:"none", boxSizing:"border-box", lineHeight:1.5, fontFamily:"inherit" }}
                          onFocus={e=>{e.target.style.borderColor=T.green;}} onBlur={e=>{e.target.style.borderColor=T.border;}}
                        />
                        <div style={{ padding:"10px 12px", marginBottom:"14px", background:`rgba(45,255,126,0.04)`, border:`1px solid ${T.green}22`, borderLeft:`3px solid ${T.green}55`, borderRadius:"8px" }}>
                          <div style={{ fontSize:"0.73rem", color:T.muted, lineHeight:1.65 }}>
                            Claim reviewed by admin. Opponent has <strong style={{color:T.text}}>24h</strong> to counter. Admin resolves within <strong style={{color:T.text}}>48h</strong>. Ambiguous → <span style={{color:T.red,fontWeight:700}}>DRAW</span>.
                          </div>
                        </div>
                        <div style={{ display:"flex", gap:"8px" }}>
                          <button onClick={()=>setClaimBet(null)} style={{ padding:"11px 16px", background:"transparent", border:`1px solid ${T.border}`, borderRadius:"8px", color:T.muted, fontSize:"0.8rem", fontWeight:700, cursor:"pointer" }}>Cancel</button>
                          <button onClick={handleSubmitClaim} style={{ flex:1, padding:"11px", background:sent?T.greenDim:proofUrl?`linear-gradient(135deg,${T.purple},${T.purpleDim})`:T.dim, border:"none", borderRadius:"8px", color:"white", fontSize:"0.85rem", fontWeight:800, cursor:proofUrl?"pointer":"not-allowed", transition:"all 0.3s" }}>
                            {sent?"✅ Submitted!":"Submit Claim →"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          }
        </div>}
      </div>
    </>
  );
}

// ─── Leaderboard ──────────────────────────────────────────────────────────────
function Leaderboard({ bets }) {
  const [tab, setTab] = useState("streak");
  const resolved = bets.filter(b => b.status==="resolved" && b.winner);
  const stats = {};
  resolved.forEach(b => {
    const winner = b.winner===b.side ? b.creator : b.opponent;
    if (!winner) return;
    if (!stats[winner]) stats[winner]={name:winner,wins:0,tokens:0};
    stats[winner].wins   += 1;
    stats[winner].tokens += b.amount||0;
  });
  const data=Object.values(stats).sort((a,b)=>tab==="streak"?b.wins-a.wins:b.tokens-a.tokens).slice(0,5).map((e,i)=>({...e,rank:i+1}));
  const avatars=["🐋","👑","🦊","⚡","🎯"];
  const po=[data[1],data[0],data[2]],pH=[80,100,65],pC=[T.muted,T.gold,"#cd7f32"],pL=["2nd","1st","3rd"];

  return (
    <div style={{padding:"16px"}}>
      <div style={{marginBottom:"16px"}}>
        <div style={{fontSize:"1.1rem",fontWeight:800,color:T.text}}>Leaderboard</div>
        <div style={{fontSize:"0.75rem",color:T.muted,marginTop:"2px"}}>Top performers in the Freedom Betting Arena</div>
      </div>
      <div style={{display:"flex",background:T.card,border:`1px solid ${T.border}`,borderRadius:"10px",padding:"4px",marginBottom:"16px"}}>
        {[{id:"streak",l:"🔥 Win Streak"},{id:"whale",l:"🐋 Token Whale"}].map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)} style={{flex:1,padding:"9px 8px",background:tab===t.id?`linear-gradient(135deg,${T.purple},${T.purpleDim})`:"transparent",border:"none",borderRadius:"7px",color:tab===t.id?"white":T.muted,fontSize:"0.75rem",fontWeight:700,cursor:"pointer",transition:"all 0.2s"}}>{t.l}</button>
        ))}
      </div>
      {data.length===0?(
        <div style={{textAlign:"center",padding:"32px",background:T.card,border:`1px solid ${T.border}`,borderRadius:"12px",color:T.muted}}>No resolved bets yet!</div>
      ):(
        <>
          <div style={{display:"flex",gap:"8px",marginBottom:"12px",alignItems:"flex-end"}}>
            {po.map((e,i)=>{if(!e)return<div key={i} style={{flex:1}}/>;return(
              <div key={e.rank} style={{flex:1,textAlign:"center"}}>
                <div style={{fontSize:"1.4rem",marginBottom:"4px"}}>{avatars[e.rank-1]||"🎯"}</div>
                <div style={{fontSize:"0.72rem",fontWeight:700,color:T.text,marginBottom:"4px",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>@{e.name}</div>
                <div style={{height:`${pH[i]}px`,background:`linear-gradient(180deg,${pC[i]}22,${pC[i]}0a)`,border:`1px solid ${pC[i]}44`,borderRadius:"8px 8px 0 0",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:"2px"}}>
                  <div style={{fontSize:"0.72rem",fontWeight:800,color:pC[i]}}>{pL[i]}</div>
                  <div style={{fontSize:"0.6rem",color:T.muted}}>{tab==="streak"?`${e.wins} wins`:`${(e.tokens/1000).toFixed(0)}k`}</div>
                </div>
              </div>
            );})}
          </div>
          <div style={{background:T.card,border:`1px solid ${T.border}`,borderRadius:"12px",overflow:"hidden"}}>
            {data.map((e,i)=>(
              <div key={e.name} style={{display:"flex",alignItems:"center",gap:"12px",padding:"13px 14px",borderBottom:i<data.length-1?`1px solid ${T.border}`:"none",background:i===0?"rgba(255,209,102,0.04)":"transparent"}}>
                <div style={{width:"28px",textAlign:"center",fontSize:i===0?"1.3rem":"0.82rem",color:["#ffd700","#c0c0c0","#cd7f32",T.muted,T.muted][i]}}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":`#${e.rank}`}</div>
                <div style={{fontSize:"1.3rem"}}>{avatars[i]||"🎯"}</div>
                <div style={{flex:1}}>
                  <div style={{fontSize:"0.88rem",fontWeight:700,color:i===0?T.gold:T.text}}>@{e.name}</div>
                  {tab==="streak"&&<div style={{fontSize:"0.65rem",color:T.muted}}>{e.tokens.toLocaleString()} tokens won</div>}
                </div>
                <div style={{textAlign:"right"}}>
                  {tab==="streak"?<><div style={{fontSize:"1.2rem",fontWeight:800,color:T.red}}>🔥 {e.wins}</div><div style={{fontSize:"0.6rem",color:T.muted}}>WIN STREAK</div></>:<><div style={{fontSize:"0.9rem",fontWeight:800,color:T.gold}}>{e.tokens.toLocaleString()}</div><div style={{fontSize:"0.6rem",color:T.muted}}>$FREE WON</div></>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Admin Panel ──────────────────────────────────────────────────────────────
function PlayerSide({ name, side, amount, walletAddr }) {
  const color = side==="YES"?T.green:T.red;
  return(
    <div style={{flex:1,background:T.surface,border:`1px solid ${color}44`,borderRadius:"8px",padding:"10px",textAlign:"center"}}>
      <div style={{fontSize:"0.72rem",color:T.muted,marginBottom:"3px"}}>@{name}</div>
      <div style={{fontSize:"1rem",fontWeight:800,color}}>{side}</div>
      <div style={{fontSize:"0.65rem",color:T.gold,marginTop:"2px"}}>{(amount||0).toLocaleString()} $FREE</div>
      {walletAddr&&<div style={{fontSize:"0.55rem",color:T.muted,marginTop:"3px",fontFamily:"monospace"}}>{walletAddr.slice(0,6)}...{walletAddr.slice(-4)}</div>}
    </div>
  );
}

function AdminPanel({ bets }) {
  const [admin,setAdmin]       = useState(null);
  const [st,setSt]             = useState(null);
  const [verdict,setVerdict]   = useState({});
  const [confirmed,setConf]    = useState({});
  const [payoutMsg,setPayoutMsg] = useState({});
  useEffect(()=>{ pfStatus().then(setSt).catch(()=>setSt({})); },[]);
  // Use the wallet that is already connected, and follow account switches in the wallet.
  useEffect(()=>{
    const read=()=>{ try{ const W=window.PFWallet?.provider||(window.solana?.isPhantom?window.solana:null); if(W?.publicKey) setAdmin(W.publicKey.toString()); }catch{} };
    read(); const off=window.PFWallet?.on?.("change",s=>setAdmin(s?.address||null)); const t=setInterval(read,1500);
    return()=>{ clearInterval(t); if(typeof off==="function") off(); };
  },[]);
  const short=a=>a?a.slice(0,4)+"…"+a.slice(-4):"";

  const pending  = bets.filter(b=>b.status==="pending_claim");
  const resolved = bets.filter(b=>["resolved","draw"].includes(b.status));
  const cancellable = bets.filter(b=>b.free&&["open","active","pending_claim"].includes(b.status));
  // Free bets only: a token bet holds stakes, which must go back through the payout server, not a database edit.
  const handleCancel = async (bet) => {
    if (!window.confirm("Cancel this free bet? It disappears from the site.")) return;
    try { await ensureWalletLogin(); await updateDoc(doc(db,"bets",bet.id),{ status:"cancelled" }); say(bet.id,"🗑 Cancelled"); }
    catch (e) { say(bet.id,"❌ "+e.message); }
  };
  const ok = !!admin && !!st?.admin && admin === st.admin;
  const say = (id, m) => setPayoutMsg(p=>({...p,[id]:m}));

  // The verdict is signed by the owner's wallet. The server pays only the two wallets that really
  // staked on this bet, read from the blockchain, so a changed database entry can't redirect money.
  const handleResolve = async (bet) => {
    const v = verdict[bet.id]; if (!v) return;
    // The database accepts verdicts only from the admin wallet, so log in with it first.
    try { await ensureWalletLogin(); } catch (e) { say(bet.id, "❌ " + e.message); return; }
    if (bet.free) {
      try { await updateDoc(doc(db,"bets",bet.id),{ status: v==="DRAW"?"draw":"resolved", winner: v==="DRAW"?null:v }); }
      catch (e) { say(bet.id, "❌ " + e.message); return; }
      setConf(p=>({...p,[bet.id]:v})); say(bet.id, "🎮 Free bet resolved");
      return;
    }
    try {
      const deps = [bet.creatorTx, bet.opponentTx];
      if (!deps.every(Boolean)) { say(bet.id, "⚠️ This bet has no stake from both sides."); return; }
      say(bet.id, "Checking both stakes on the blockchain…");
      const chk = await pfInspect({ game: "bets", room: bet.id, deposits: deps });
      const bad = chk.find(d => !d.ok); if (bad || chk.length !== 2) { say(bet.id, "❌ " + (bad?.error || "Stakes not found.")); return; }
      if (chk.some(d => d.paid)) { say(bet.id, "❌ This bet was already paid out."); return; }
      const creator = chk.find(d => d.sig === bet.creatorTx).player, opponent = chk.find(d => d.sig === bet.opponentTx).player;
      if (creator !== bet.creatorWallet || opponent !== bet.opponentWallet) { say(bet.id, "❌ The stakes on the blockchain don't match the two sides of this bet. Check before paying."); return; }
      if (chk.some(d => d.amount !== Number(bet.amount))) { say(bet.id, `❌ The stakes are not ${bet.amount} each (${chk.map(d => d.amount).join(" / ")}).`); return; }
      const result = v === "DRAW" ? "draw" : (v === bet.side ? creator : opponent);
      say(bet.id, "Sign the verdict in your wallet…");
      const sg = await pfSign({ game: "bets", room: bet.id, result, deposits: deps });
      const r = await pfSettle({ game: "bets", room: bet.id, result, deposits: deps, signatures: { [sg.wallet]: sg.signature } }, m => say(bet.id, m));
      await updateDoc(doc(db,"bets",bet.id),{ status: v==="DRAW"?"draw":"resolved", winner: v==="DRAW"?null:v, payoutTx: r.signature });
      setConf(p=>({...p,[bet.id]:v}));
      say(bet.id, v==="DRAW" ? `🤝 Stakes returned · TX ${r.signature.slice(0,8)}…` : `✅ PAID ${r.transfers[0].amount} $FREE → ${result.slice(0,4)}…${result.slice(-4)} · TX ${r.signature.slice(0,8)}…`);
    } catch (e) { say(bet.id, "❌ " + e.message); }
  };

  if(!ok)return(
    <div style={{padding:"52px 24px",textAlign:"center"}}>
      <Logo size={58}/>
      <div style={{fontSize:"1.3rem",fontWeight:800,color:T.text,marginTop:"14px"}}>Admin Panel</div>
      <div style={{fontSize:"0.78rem",color:T.muted,marginBottom:"28px",marginTop:"4px"}}>
        {!st ? "Loading…" : !st.admin ? "The owner wallet is not set on the payout server yet." : admin ? <>Connected: <b>{short(admin)}</b> — that is not the owner wallet.<br/>In Phantom, switch to the account <b>{short(st.admin)}</b>; this page picks it up by itself.</> : <>Connect the owner wallet <b>{short(st.admin)}</b></>}
      </div>
      <button onClick={async()=>setAdmin(await connectPhantom())} style={{padding:"13px 36px",background:`linear-gradient(135deg,${T.purple},${T.purpleDim})`,border:"none",borderRadius:"10px",color:"white",fontSize:"0.95rem",fontWeight:800,cursor:"pointer",boxShadow:`0 4px 16px ${T.purple}44`}}>
        Connect owner wallet →
      </button>
    </div>
  );

  return(
    <div style={{padding:"16px"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"16px"}}>
        <div>
          <div style={{fontSize:"1.1rem",fontWeight:800,color:T.text}}>Claim Review</div>
          <div style={{fontSize:"0.73rem",color:T.muted,marginTop:"2px"}}>Review claims · your wallet signature releases the payout</div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:"6px",background:"rgba(45,255,126,0.08)",border:`1px solid ${T.green}33`,borderRadius:"20px",padding:"5px 10px"}}>
          <span style={{width:"6px",height:"6px",borderRadius:"50%",background:T.green,animation:"pulse 1.5s infinite",flexShrink:0}}/>
          <span style={{fontSize:"0.65rem",fontWeight:700,color:T.green}}>ADMIN</span>
        </div>
      </div>

      {pending.length===0&&(
        <div style={{textAlign:"center",padding:"32px",background:T.card,border:`1px solid ${T.border}`,borderRadius:"12px",color:T.muted,marginBottom:"16px"}}>
          ✅ No pending claims to review
        </div>
      )}

      <div style={{display:"flex",flexDirection:"column",gap:"14px"}}>
        {pending.map(bet=>{
          const isDone=!!confirmed[bet.id];
          return(
            <div key={bet.id} style={{background:T.card,border:`1px solid ${isDone?T.border:T.purple+"55"}`,borderTop:`3px solid ${isDone?T.border:T.purple}`,borderRadius:"12px",overflow:"hidden",opacity:isDone?0.6:1,transition:"opacity 0.4s"}}>
              <div style={{padding:"14px"}}>
                <div style={{fontSize:"0.9rem",fontWeight:600,color:T.text,lineHeight:1.5,marginBottom:"12px"}}>{bet.desc}</div>
                <div style={{display:"flex",gap:"8px",alignItems:"center",marginBottom:"12px"}}>
                  <PlayerSide name={bet.creator} side={bet.side} amount={bet.amount} walletAddr={bet.creatorWallet}/>
                  <div style={{fontSize:"0.75rem",fontWeight:800,color:T.muted}}>VS</div>
                  <PlayerSide name={bet.opponent||"???"} side={bet.side==="YES"?"NO":"YES"} amount={bet.amount} walletAddr={bet.opponentWallet}/>
                </div>

                <div style={{background:T.surface,border:`1px solid ${T.border}`,borderLeft:`3px solid ${T.purple}`,borderRadius:"8px",padding:"12px",marginBottom:"12px"}}>
                  <div style={{fontSize:"0.72rem",fontWeight:700,color:T.text,marginBottom:"8px"}}>
                    Claim by <span style={{color:T.purple}}>@{bet.claimedBy}</span> — claims <span style={{color:bet.claimedSide==="YES"?T.green:T.red,fontWeight:800}}>{bet.claimedSide}</span> wins
                  </div>
                  <div style={{fontSize:"0.68rem",fontWeight:600,color:T.muted,marginBottom:"5px",textTransform:"uppercase",letterSpacing:"0.06em"}}>🔗 Proof Link — Tap to Verify:</div>
                  <a href={/^https:\/\//i.test(bet.proofUrl || "") ? bet.proofUrl : undefined} target="_blank" rel="noreferrer" style={{display:"block",padding:"9px 11px",background:T.card,border:"1px solid rgba(79,195,247,0.3)",borderRadius:"6px",color:"#4fc3f7",fontSize:"0.75rem",textDecoration:"none",wordBreak:"break-all",lineHeight:1.45,marginBottom:"8px",fontWeight:500}}>
                    🌐 {bet.proofUrl}
                  </a>
                  {bet.proofNote&&<div style={{fontSize:"0.75rem",color:T.muted,fontStyle:"italic",lineHeight:1.5,padding:"8px 10px",background:T.card,borderRadius:"6px"}}>"{bet.proofNote}"</div>}
                </div>

                {!isDone?(
                  <>
                    <div style={{fontSize:"0.72rem",fontWeight:700,color:T.muted,textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:"8px"}}>Your Verdict</div>
                    <div style={{display:"flex",gap:"6px",marginBottom:"12px"}}>
                      {[{v:"YES",label:"YES Wins",icon:"✅",color:T.green,bg:"rgba(45,255,126,0.08)"},{v:"NO",label:"NO Wins",icon:"❌",color:T.red,bg:"rgba(255,77,106,0.08)"},{v:"DRAW",label:"Draw",icon:"🤝",color:T.muted,bg:"rgba(122,128,160,0.08)"}].map(opt=>(
                        <button key={opt.v} onClick={()=>setVerdict(p=>({...p,[bet.id]:opt.v}))} style={{flex:1,padding:"10px 4px",background:verdict[bet.id]===opt.v?opt.bg:T.surface,border:`2px solid ${verdict[bet.id]===opt.v?opt.color:T.border}`,borderRadius:"8px",color:verdict[bet.id]===opt.v?opt.color:T.muted,fontSize:"0.7rem",fontWeight:700,cursor:"pointer",transition:"all 0.18s"}}>
                          <div style={{fontSize:"1.1rem",marginBottom:"3px"}}>{opt.icon}</div>{opt.label}
                        </button>
                      ))}
                    </div>
                    <button onClick={()=>handleResolve(bet)} disabled={!verdict[bet.id]} style={{width:"100%",padding:"14px",background:verdict[bet.id]?`linear-gradient(135deg,${T.purple},${T.purpleDim})`:T.dim,border:"none",borderRadius:"10px",color:verdict[bet.id]?"white":T.muted,fontSize:"0.9rem",fontWeight:800,cursor:verdict[bet.id]?"pointer":"not-allowed",transition:"all 0.2s",boxShadow:verdict[bet.id]?`0 4px 16px ${T.purple}44`:"none"}}>
                      {verdict[bet.id]?`⚡ Sign — ${verdict[bet.id]==="DRAW"?"Draw · return both stakes":`${verdict[bet.id]} Wins · pay winner`}`:"Select a verdict first"}
                    </button>
                  </>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
                    <div style={{padding:"12px",textAlign:"center",background:confirmed[bet.id]==="DRAW"?"rgba(122,128,160,0.08)":confirmed[bet.id]==="YES"?"rgba(45,255,126,0.08)":"rgba(255,77,106,0.08)",border:`1px solid ${confirmed[bet.id]==="DRAW"?T.muted:confirmed[bet.id]==="YES"?T.green:T.red}44`,borderRadius:"10px",color:confirmed[bet.id]==="DRAW"?T.muted:confirmed[bet.id]==="YES"?T.green:T.red,fontSize:"0.88rem",fontWeight:700}}>
                      {confirmed[bet.id]==="DRAW"?"🤝 Draw Declared":`✅ ${confirmed[bet.id]} Wins`}
                    </div>
                    {payoutMsg[bet.id]&&(
                      <div style={{padding:"10px 12px",background:`rgba(45,255,126,0.05)`,border:`1px solid ${T.green}22`,borderRadius:"8px",fontSize:"0.75rem",color:T.green,fontFamily:"monospace",wordBreak:"break-all",textAlign:"center"}}>
                        {payoutMsg[bet.id]}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {cancellable.length>0&&(
        <div style={{marginTop:"20px"}}>
          <div style={{fontSize:"0.85rem",fontWeight:800,color:T.text,marginBottom:"10px"}}>Free bets · cancel spam or tests</div>
          <div style={{background:T.card,border:`1px solid ${T.border}`,borderRadius:"12px",overflow:"hidden"}}>
            {cancellable.map((b,i)=>(
              <div key={b.id} style={{display:"flex",alignItems:"center",gap:"10px",padding:"10px 14px",borderTop:i?`1px solid ${T.border}`:"none"}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:"0.8rem",color:T.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{b.desc}</div>
                  <div style={{fontSize:"0.68rem",color:T.muted}}>@{b.creator} · {b.status}{payoutMsg[b.id]?" · "+payoutMsg[b.id]:""}</div>
                </div>
                <button onClick={()=>handleCancel(b)} style={{minHeight:"44px",padding:"0 14px",background:"transparent",border:`1px solid ${T.red}66`,borderRadius:"8px",color:T.red,fontWeight:700,fontSize:"0.75rem",cursor:"pointer"}}>Cancel</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {resolved.length>0&&(
        <div style={{marginTop:"20px"}}>
          <div style={{fontSize:"0.85rem",fontWeight:800,color:T.text,marginBottom:"10px"}}>Resolved History</div>
          <div style={{background:T.card,border:`1px solid ${T.border}`,borderRadius:"12px",overflow:"hidden"}}>
            {resolved.map((b,i)=>(
              <div key={b.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"11px 14px",borderBottom:i<resolved.length-1?`1px solid ${T.border}`:"none"}}>
                <div style={{fontSize:"0.8rem",color:T.muted,flex:1,marginRight:"10px",lineHeight:1.45}}>{b.desc}</div>
                <Pill status={b.status}/>
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{marginTop:"24px",textAlign:"center",paddingBottom:"8px"}}>
        <div style={{fontSize:"0.6rem",color:T.muted,letterSpacing:"0.1em"}}>DEGENSAFE.FUN · PROJECT FREEDOM · @DGNPROJECT</div>
      </div>
    </div>
  );
}

// ─── Onboarding ───────────────────────────────────────────────────────────────
function Onboarding({ onEnter }) {
  const pay = usePayOn();
  const [name,setName]       = useState("");
  const [error,setError]     = useState("");
  const [wallet,setWallet]   = useState(null);
  const [wloading,setWloading] = useState(false);

  useEffect(()=>{
    try{const W=(window.PFWallet?.provider||(window.solana?.isPhantom?window.solana:null));if(W&&W.publicKey)setWallet(W.publicKey.toString());}catch{}
  },[]);

  const handleConnect=async()=>{
    setWloading(true);
    const addr=await connectPhantom();
    if(addr)setWallet(addr);
    setWloading(false);
  };

  const handleEnter=()=>{
    const t=name.trim();
    if(!t){setError("Please enter a username.");return;}
    if(t.length<3){setError("Min 3 characters.");return;}
    if(t.length>20){setError("Max 20 characters.");return;}
    if(!/^[a-zA-Z0-9_]+$/.test(t)){setError("Only letters, numbers and _ allowed.");return;}
    localStorage.setItem("fb_username",t);
    if(wallet)localStorage.setItem("fb_wallet",wallet);
    onEnter(t,wallet);
  };

  return(
    <div className="fb-onb">
      <div className="art">
        <div style={{display:"flex",alignItems:"center",gap:12}}><Logo size={48}/><b style={{fontSize:"1.1rem",letterSpacing:".14em"}}>FREEDOM BETS</b></div>
        <h1>Bet on anything.<br/><em>{pay?"Win in $FREEDOM.":"Prove you called it."}</em></h1>
        <p>{pay?"The peer-to-peer prediction market of Project Freedom. Pick a side, lock your stake, and let the winner take 95% of the pool.":"The peer-to-peer prediction market of Project Freedom. Pick a side against another degen and climb the rankings. Free bets are open: no tokens move."}</p>
        <div className="steps">
          <div><i>1</i>Create a YES / NO market on anything</div>
          <div><i>2</i>Another degen takes the other side</div>
          <div><i>3</i>Winner shows proof, admin verifies</div>
          <div><i>4</i>{pay?"Payout: 95% of the pool to the winner":"The win goes on the leaderboard"}</div>
        </div>
      </div>
      <div className="form">
      <div style={{width:"100%",maxWidth:"380px",textAlign:"center"}}>
        <div style={{display:"flex",justifyContent:"center",marginBottom:"20px"}}><Logo size={72}/></div>
        <div style={{fontSize:"2rem",fontWeight:900,color:T.text,letterSpacing:"-0.02em",lineHeight:1,marginBottom:"6px"}}>
          FREEDOM <span style={{color:T.purple}}>BETS</span>
        </div>
        <div style={{fontSize:"0.75rem",color:T.muted,letterSpacing:"0.08em",marginBottom:"28px"}}>DEGENSAFE.FUN · POWERED BY $FREE</div>

        {/* Wallet */}
        <div style={{background:T.card,border:`1px solid ${wallet?T.green+"55":T.border}`,borderRadius:"12px",padding:"14px",marginBottom:"14px"}}>
          <div style={{fontSize:"0.68rem",color:T.muted,letterSpacing:"0.12em",marginBottom:"8px"}}>SOLANA WALLET</div>
          {wallet
            ?<div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:"8px"}}>
               <span style={{width:"8px",height:"8px",borderRadius:"50%",background:T.green,boxShadow:`0 0 8px ${T.green}`}}/>
               <span style={{fontSize:"0.82rem",fontWeight:700,color:T.green,fontFamily:"monospace"}}>{wallet.slice(0,6)}...{wallet.slice(-4)}</span>
               <span style={{fontSize:"0.68rem",color:T.muted}}>✓ Connected</span>
             </div>
            :<button onClick={handleConnect} disabled={wloading} style={{width:"100%",padding:"11px 0",background:`linear-gradient(90deg,${T.purple},${T.purpleDim})`,border:"none",borderRadius:"9px",color:"white",fontFamily:"inherit",fontSize:"0.88rem",fontWeight:700,cursor:"pointer"}}>
               {wloading?"Connecting...":"🔗 Connect Wallet"}
             </button>
          }
          {!wallet&&<div style={{fontSize:"0.68rem",color:T.muted,marginTop:"6px"}}>Needed to place, take or claim a bet</div>}
        </div>

        {/* Username */}
        <div style={{background:T.card,border:`1px solid ${T.border}`,borderRadius:"12px",padding:"16px",marginBottom:"14px"}}>
          <div style={{fontSize:"0.82rem",fontWeight:800,color:T.text,marginBottom:"5px"}}>Choose your username</div>
          <div style={{fontSize:"0.72rem",color:T.muted,marginBottom:"14px",lineHeight:1.5}}>This is how other players will see you.</div>
          <input value={name} onChange={e=>{setName(e.target.value);setError("");}} onKeyDown={e=>e.key==="Enter"&&handleEnter()} placeholder="e.g. DegenKing, CryptoFox..." maxLength={20}
            style={{width:"100%",padding:"12px 14px",background:T.surface,border:`2px solid ${error?T.red:name.trim().length>=3?T.green:T.border}`,borderRadius:"9px",color:T.text,fontSize:"0.95rem",fontWeight:600,outline:"none",boxSizing:"border-box",fontFamily:"inherit",textAlign:"center",letterSpacing:"0.03em",transition:"border-color 0.2s"}}
          />
          <div style={{textAlign:"right",fontSize:"0.62rem",color:T.muted,marginTop:"4px"}}>{name.length}/20</div>
          {error&&<div style={{marginTop:"8px",padding:"8px 12px",background:`rgba(255,77,106,0.08)`,border:`1px solid ${T.red}44`,borderRadius:"8px",fontSize:"0.75rem",color:T.red,fontWeight:600}}>❌ {error}</div>}
        </div>

        {/* How it works (the big panel on the left shows it on desktop) */}
        <div className="howto" style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:"12px",padding:"14px",marginBottom:"20px",textAlign:"left"}}>
          <div style={{fontSize:"0.72rem",fontWeight:700,color:T.muted,textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:"10px"}}>📋 How it works</div>
          {(pay?[
            ["⚔️","Create a bet — tokens sent to escrow"],
            ["🤝","Opponent accepts — also sends to escrow"],
            ["🏆","Winner submits proof — admin verifies"],
            ["💰","Auto-payout: winner gets 95% of pool"],
          ]:[
            ["🎮","Create a free YES/NO bet. No tokens move."],
            ["🤝","Another player takes the other side"],
            ["🏆","Winner submits proof, admin verifies"],
            ["📈","The win goes on the leaderboard"],
          ]).map(([icon,text])=>(
            <div key={text} style={{display:"flex",gap:"10px",alignItems:"flex-start",marginBottom:"8px"}}>
              <span style={{fontSize:"0.9rem",flexShrink:0}}>{icon}</span>
              <span style={{fontSize:"0.75rem",color:T.muted,lineHeight:1.5}}>{text}</span>
            </div>
          ))}
        </div>

        <button onClick={handleEnter} disabled={name.trim().length<3} style={{width:"100%",padding:"16px",background:name.trim().length>=3?`linear-gradient(135deg,${T.purple},${T.purpleDim})`:T.dim,border:"none",borderRadius:"12px",color:"white",fontSize:"1rem",fontWeight:800,letterSpacing:"0.02em",cursor:name.trim().length>=3?"pointer":"not-allowed",transition:"all 0.2s",boxShadow:name.trim().length>=3?`0 4px 20px ${T.purple}44`:"none"}}>
          Enter Arena →
        </button>
        <div style={{marginTop:"10px",fontSize:"0.65rem",color:T.muted}}>Saved locally · No signup required</div>
      </div>
      </div>
    </div>
  );
}

// ─── Root App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab]           = useState("bet");
  const [bets, setBets]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [username, setUsername] = useState(() => localStorage.getItem("fb_username") || "");
  const [wallet, setWallet]     = useState(() => localStorage.getItem("fb_wallet") || null);

  useEffect(()=>{
    try{
      const W=(window.PFWallet?.provider||(window.solana?.isPhantom?window.solana:null));
      if(W&&W.publicKey){
        const addr=W.publicKey.toString();
        setWallet(addr);
        localStorage.setItem("fb_wallet",addr);
      }
    }catch{}
  },[]);

  useEffect(()=>{
    const q=query(collection(db,"bets"),orderBy("createdAt","desc"));
    const unsub=onSnapshot(q,snap=>{
      setBets(snap.docs.map(d=>({id:d.id,...d.data()})));
      setLoading(false);
    });
    return()=>unsub();
  },[]);

  useEffect(()=>{ bootMusic(); },[]);
  useEffect(()=>{ window.scrollTo({top:0,behavior:"smooth"}); },[tab]);

  useEffect(()=>{
    return;  // global styles now live in index.css
    const style=document.createElement("style");
    style.textContent=`
      @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800;900&display=swap');
      *,*::before,*::after{margin:0;padding:0;box-sizing:border-box;}
      body{background:${T.bg};font-family:'Outfit',sans-serif;}
      ::-webkit-scrollbar{width:4px;}
      ::-webkit-scrollbar-track{background:${T.bg};}
      ::-webkit-scrollbar-thumb{background:${T.border};border-radius:2px;}
      @keyframes ticker{from{transform:translateX(0)}to{transform:translateX(-33.33%)}}
      @keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.5;transform:scale(0.85)}}
      @keyframes spin{to{transform:rotate(360deg)}}
    `;
    document.head.appendChild(style);
    return()=>document.head.removeChild(style);
  },[]);

  const handleConnectWallet=async()=>{
    const addr=await connectPhantom();
    if(addr){setWallet(addr);localStorage.setItem("fb_wallet",addr);}
  };

  const handleLogout=()=>{
    localStorage.removeItem("fb_username");
    localStorage.removeItem("fb_wallet");
    setUsername("");setWallet(null);
  };

  if(!username){
    return(
      <Onboarding onEnter={(name,walletAddr)=>{
        setUsername(name);
        if(walletAddr)setWallet(walletAddr);
      }}/>
    );
  }

  const liveBets=bets.filter(b=>["open","active","pending_claim"].includes(b.status)).length;

  if(loading)return(
    <div style={{minHeight:"100vh",background:T.bg,display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:"16px"}}>
      <Logo size={60}/>
      <div style={{color:T.muted,fontSize:"0.9rem",fontFamily:"sans-serif"}}>Loading Freedom Bets...</div>
    </div>
  );

  const openBets=bets.filter(b=>b.status==="open");
  const heroStats={open:openBets.length,pool:tokensInPlay(bets),resolved:bets.filter(b=>["resolved","draw"].includes(b.status)).length};
  return(
    <div className="fb-app">
      <Backdrop/>
      <Sidebar tab={tab} setTab={setTab} liveBets={liveBets} username={username} wallet={wallet} onLogout={handleLogout} onConnectWallet={handleConnectWallet}/>
      <main className="fb-main">
        <Ticker/>
        <TopBar tab={tab} liveBets={liveBets} wallet={wallet} onConnectWallet={handleConnectWallet}/>
        <PriceStrip/>
        <div className="fb-content" key={tab}>
          {(tab==="bet"||tab==="live")&&<HeroCarousel stats={heroStats} onBrowse={tab==="bet"?()=>setTab("live"):null} onCreate={tab==="live"?()=>setTab("bet"):null} onRanks={()=>setTab("board")}/>}
          <PausedNotice/>
          {tab==="bet"&&(
            <div className="fb-two">
              <BetForm username={username} wallet={wallet} onConnectWallet={handleConnectWallet}/>
              <div className="fb-side-panel">
                <div className="fb-sec" style={{marginBottom:0}}><h3>🔥 Hot markets</h3><span className="cnt">{openBets.length}</span><div className="sp"/><button className="fb-filter" onClick={()=>setTab("live")}>See all</button></div>
                {openBets.length===0?<div className="fb-empty">No open markets yet — yours could be the first.</div>
                  :openBets.slice(0,2).map((b,i)=><BetCard key={b.id} bet={b} delay={i*60}/>)}
                <ActivityFeed bets={bets}/>
              </div>
            </div>
          )}
          {tab==="live" &&<LiveBets bets={bets} username={username} wallet={wallet} onConnectWallet={handleConnectWallet}/>}
          {tab==="board"&&<Leaderboard bets={bets}/>}
          {tab==="admin"&&<AdminPanel bets={bets}/>}
        </div>
      </main>
      <BottomNav tab={tab} setTab={setTab} liveBets={liveBets}/>
    </div>
  );
}
