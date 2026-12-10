// Wallet login: the player signs a short login message (free, moves no money), the Project Freedom
// login server checks it and returns a Firebase sign-in whose user ID is the wallet address.
// The database rules then compare wallets, so nobody can act for someone else's wallet.
import { signInWithCustomToken, onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";

const AUTH_URL = (import.meta.env.VITE_PF_AUTH_URL || "https://freedom-auth.vercel.app").replace(/\/+$/, "");
const DOMAIN = "bets.projectfreedom.fun";

const provider = () => window.PFWallet?.provider || (window.solana?.isPhantom ? window.solana : null);
const ready = new Promise(res => { const off = onAuthStateChanged(auth, () => { off(); res(); }); });

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(bytes) {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ""; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; s = "1" + s; }
  return s;
}
function nonce() {
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  return [...a].map(x => x.toString(16).padStart(2, "0")).join("");
}

let pending = null;

/**
 * Makes sure Firebase is signed in as this wallet. Asks the wallet for one signature when needed.
 * Returns the wallet address, or throws with a message for the player.
 */
export function ensureWalletLogin() {
  if (!pending) pending = doLogin().finally(() => { pending = null; });
  return pending;
}

async function doLogin() {
  await ready;
  const w = provider();
  if (!w) throw new Error("No Solana wallet found. Install Phantom or another Solana wallet.");
  if (!w.publicKey) await w.connect();
  const wallet = w.publicKey.toString();
  if (auth.currentUser?.uid === wallet) return wallet;

  const now = Date.now();
  const message = ["Project Freedom login v1", `domain: ${DOMAIN}`, `wallet: ${wallet}`, `nonce: ${nonce()}`,
    `issued: ${new Date(now).toISOString()}`, `expires: ${new Date(now + 5 * 60_000).toISOString()}`].join("\n");
  let signed;
  try { signed = await w.signMessage(new TextEncoder().encode(message), "utf8"); }
  catch { throw new Error("Please approve the login signature in your wallet. It is free and moves no tokens."); }
  const signature = b58(signed.signature || signed);

  const r = await fetch(AUTH_URL + "/api/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, message, signature }),
  }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (!r || !r.ok || !j.token) throw new Error("Login failed: " + (j.error || "the login server did not answer. Try again."));
  await signInWithCustomToken(auth, j.token);
  return wallet;
}
