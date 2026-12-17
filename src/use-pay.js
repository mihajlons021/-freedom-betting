// Are token bets open? False until the payout server says so: the page never promises tokens while payouts are off.
import { useEffect, useState } from "react";
import { pfStatus } from "./pf-pay.js";
export function usePayOn() {
  const [on, setOn] = useState(false);
  useEffect(() => { let live = true; pfStatus().then(st => live && setOn(!!st.enabled)).catch(() => {}); return () => { live = false; }; }, []);
  return on;
}
// Tokens really in play: live token bets only. Free bets and settled bets do not count.
export const tokensInPlay = bets => bets.filter(b => !b.free && ["open", "active", "pending_claim"].includes(b.status))
  .reduce((s, b) => s + (b.amount || 0) * (b.opponent ? 2 : 1), 0);
