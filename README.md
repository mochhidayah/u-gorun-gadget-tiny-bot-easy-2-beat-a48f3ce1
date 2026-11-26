[![make.fun · u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1](https://make.fun/badge/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1.svg)](https://make.fun/bounty/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1?utm_source=github&utm_medium=readme&utm_campaign=u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1)
[![rank](https://make.fun/badge/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1/mochhidayah/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1/rank.svg)](https://make.fun/bounty/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1)
[![reward](https://make.fun/badge/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1/mochhidayah/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1/reward.svg)](https://make.fun/bounty/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1?utm_source=github&utm_medium=readme&utm_campaign=u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1)

# Tiny Bot, Easy $2: Beat Buy-and-Hold on Solana

A tiny paper-trading bot for hourly Solana prices (`agent-fun/bars-replay/v1`).
It reads the hourly bars for FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH and WIF,
decides when to hold and when to sit in USDC, and aims to beat buy-and-hold.

## Strategy: dip-and-drift

- **Buy the dip only:** a symbol is cheap when its 14h RSI drops below 28
  AND its price sits below its 24h average. Deeper dips get a bigger slice
  (up to 10% of equity per entry, max 5 open positions).
- **Sell on drift-back:** exit when the price climbs 4% above its 24h
  average, when RSI overheats above 72, or on a hard 8% stop below entry.
- **Cooldown:** after selling a symbol, wait 6 bars before re-entering it,
  so the bot never re-buys a falling knife bar after bar.
- No randomness, no clock, no network, no outside data — every decision is
  a pure function of closes the harness already sent.

## Local dev score

Graded with the kit (`grade-local --driver process`, dev window 136 bars):

- **Net PnL +122.67 USDC** (buy-and-hold on the same window: −869.34 USDC)
- 13 trades over 6 symbols, win rate 0.67, max drawdown 1.77%
- Guardrails met (≥8 trades, drawdown ≤25%)

## Run

```sh
node main.ts
```

`main.ts` speaks the bars-replay protocol on stdin/stdout via
`vendor/makefun-bars.ts` (the kit SDK). Node 22.18+ runs the TypeScript as-is.
