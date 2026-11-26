// Dip-and-drift bot for agent-fun/bars-replay/v1.
//
// Idea (mine, revised after a losing smoke test): the dev window is a
// choppy slide, and chasing EMA breakouts there bought every local top.
// So this version only buys dips: a symbol is cheap when its 14h RSI is
// low AND its price sits below its 24h average, and it is sold as soon as
// it drifts back to that average, overheats, or breaks below our entry.
// A per-symbol cooldown stops the bot from re-buying a falling knife
// bar after bar, and a 5-position cap keeps most capital in cash while
// the market slides. No randomness, no clock, no outside data.
import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const RSI_SPAN = 14;
const FAIR_SPAN = 24;
const MAX_SLIPPAGE_BPS = 100;
const BASE_WEIGHT_BPS = 1000n; // 10% of equity per fresh entry
const MAX_POSITIONS = 5;
const COOLDOWN_BARS = 6;
const RSI_BUY = 28; // oversold enough to buy the dip
const RSI_SELL = 72; // overheated enough to bank it
const STOP_DROP = 0.08; // hard stop 8% below our entry close
const FAIR_EXIT = 0.04; // drifted 4% above its 24h average: take it

interface Tape {
  closes: number[];
  gains: number[];
  losses: number[];
  entry: number | null;
  cooldown: number;
}

const tapes = new Map<string, Tape>();

function tapeFor(symbol: string): Tape {
  let tape = tapes.get(symbol);
  if (!tape) {
    tape = { closes: [], gains: [], losses: [], entry: null, cooldown: 0 };
    tapes.set(symbol, tape);
  }
  return tape;
}

function fairValue(tape: Tape): number | null {
  if (tape.closes.length < FAIR_SPAN) return null;
  let sum = 0;
  for (let i = tape.closes.length - FAIR_SPAN; i < tape.closes.length; i++) sum += tape.closes[i];
  return sum / FAIR_SPAN;
}

// Wilder-style RSI over the last RSI_SPAN hourly moves.
function rsiValue(tape: Tape): number | null {
  if (tape.gains.length < RSI_SPAN) return null;
  let g = 0;
  let l = 0;
  for (let i = tape.gains.length - RSI_SPAN; i < tape.gains.length; i++) {
    g += tape.gains[i];
    l += tape.losses[i];
  }
  if (l === 0) return g === 0 ? 50 : 100;
  const rs = g / l;
  return 100 - 100 / (1 + rs);
}

function onBatch(state: BarsState, _batch: Batch): OrderInput[] {
  if (state.warmingUp) return [];
  const orders: OrderInput[] = [];
  const equity = state.equity;
  if (equity <= 0n) return [];
  let openCount = 0;
  for (const p of state.positions.values()) if (p.qty > 0n) openCount++;

  for (const symbol of state.symbols.keys()) {
    const raw = state.close(symbol);
    if (raw === null) continue;
    const price = Number(raw);
    if (!Number.isFinite(price) || price <= 0) continue;

    const tape = tapeFor(symbol);
    const prev = tape.closes.length > 0 ? tape.closes[tape.closes.length - 1] : null;
    tape.closes.push(price);
    if (tape.closes.length > FAIR_SPAN + 4) tape.closes.shift();
    if (prev !== null) {
      const move = price - prev;
      tape.gains.push(move > 0 ? move : 0);
      tape.losses.push(move < 0 ? -move : 0);
      if (tape.gains.length > RSI_SPAN + 2) {
        tape.gains.shift();
        tape.losses.shift();
      }
    }
    if (tape.cooldown > 0) tape.cooldown--;

    const held = state.positions.get(symbol);
    const heldQty = held?.qty ?? 0n;
    const fair = fairValue(tape);
    const rsi = rsiValue(tape);

    // --- exits: hard stop, overheat, or drifted back above fair ---
    if (heldQty > 0n && tape.entry !== null && fair !== null && rsi !== null) {
      const driftedBack = price >= fair * (1 + FAIR_EXIT);
      if (price <= tape.entry * (1 - STOP_DROP) || rsi >= RSI_SELL || driftedBack) {
        orders.push({ side: "sell", symbol, qty: heldQty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        tape.entry = null;
        tape.cooldown = COOLDOWN_BARS;
        openCount--;
        continue;
      }
      continue; // holding: no fresh buy while already in
    }

    // --- entries: oversold dip below the 24h average, size by depth ---
    if (fair === null || rsi === null) continue;
    if (tape.cooldown > 0 || openCount >= MAX_POSITIONS) continue;
    if (rsi >= RSI_BUY) continue;
    const belowFair = 1 - price / fair;
    if (belowFair < 0.005) continue; // not actually a dip
    // Deeper dips get a bigger slice, capped at the base weight.
    const depthBps = BigInt(Math.min(1000, 400 + Math.floor(belowFair * 12000)));
    let notional = (equity * depthBps) / 10000n;
    const room = state.weightRoom(symbol);
    if (notional > room) notional = room;
    if (notional < 1_000_000n) continue;
    if (notional > state.cash) notional = state.cash;
    if (notional < 1_000_000n) continue;
    orders.push({ side: "buy", symbol, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
    tape.entry = price;
    openCount++;
    if (orders.length >= 16) break;
  }
  return orders;
}

await runBars({ onBatch });
