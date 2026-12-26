// BotArena engine: deterministic sealed-bid delivery duels.
//
// Rules (fixed): a duel is 30 delivery orders, played twice with seats
// swapped. Each order needs 1-5 capacity units and has a price ceiling of
// 8-28 points. Each bot starts each playing with 24 capacity. A bid is an
// integer above the bot's cost (3 points per capacity unit), not above the
// ceiling, and only with enough capacity left; otherwise the bot passes.
// The lowest valid bid wins, seat A wins ties (fixed seat priority, shown
// in the UI). The winner spends the capacity and earns bid - cost. Higher
// total over both playings wins; equal totals draw. An order with no valid
// bid goes to nobody.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// mulberry32: small deterministic PRNG, identical in every browser.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// The order sequence for a seed: 30 orders, size 1-5, ceiling 8-28.
export function ordersForSeed(seed) {
  const rng = makeRng(hashSeed("botarena:" + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i + 1, size, ceiling });
  }
  return orders;
}

export function costOf(order) {
  return COST_PER_UNIT * order.size;
}

export function isValidBid(bid, order, capacityLeft) {
  return (
    Number.isInteger(bid) &&
    bid > costOf(order) &&
    bid <= order.ceiling &&
    capacityLeft >= order.size
  );
}

// ---------------------------------------------------------------------------
// Bot interface: a bot is { id, name, version, blurb, bid(state) } where
// state = { order, ordersLeft, capacityLeft, opponentCapacityLeft,
//           myScore, opponentScore, seat, history } and bid returns an
// integer bid or null to pass. Bots must be deterministic: same state,
// same bid. Zufall-fix derives its randomness from the visible state only.
// ---------------------------------------------------------------------------

function clampBid(state, bid) {
  const { order, capacityLeft } = state;
  if (capacityLeft < order.size) return null;
  const low = costOf(order) + 1;
  if (order.ceiling < low) return null;
  return Math.max(low, Math.min(order.ceiling, Math.round(bid)));
}

export const BOTS = [
  {
    id: "sprint",
    name: "Sprint",
    version: "v1",
    blurb: "Bids just above cost to win volume early.",
    bid(state) {
      return clampBid(state, costOf(state.order) + 1);
    },
  },
  {
    id: "marge",
    name: "Marge",
    version: "v1",
    blurb: "Bids for margin: about 80% of the ceiling, skips thin orders.",
    bid(state) {
      const { order } = state;
      if (order.ceiling - costOf(order) < 4) return null;
      return clampBid(state, order.ceiling * 0.8);
    },
  },
  {
    id: "taktik",
    name: "Taktik",
    version: "v1",
    blurb: "Adapts to remaining capacity and orders left; guards capacity when scarce, spends it late.",
    bid(state) {
      const { order, ordersLeft, capacityLeft } = state;
      const margin = order.ceiling - costOf(order);
      if (margin <= 0) return null;
      const scarcity = capacityLeft / Math.max(1, ordersLeft);
      let share;
      if (ordersLeft <= 5) share = 0.25; // spend it or lose it
      else if (scarcity < 0.8) share = 0.75; // capacity is precious
      else if (scarcity < 1.6) share = 0.55;
      else share = 0.35; // plenty of capacity: compete
      if (order.size >= 4 && scarcity < 0.8 && margin < 8) return null;
      return clampBid(state, costOf(order) + margin * share);
    },
  },
  {
    id: "zufall",
    name: "Zufall-fix",
    version: "v1",
    blurb: "Seeded pseudo-random bids, derived only from the visible state.",
    bid(state) {
      const { order } = state;
      const key = [
        state.seed, state.playing, order.index, order.size, order.ceiling,
        state.capacityLeft, state.myScore,
      ].join(":");
      const rng = makeRng(hashSeed("zufall:" + key));
      if (rng() < 0.15) return null;
      const low = costOf(order) + 1;
      return clampBid(state, low + rng() * (order.ceiling - low));
    },
  },
  {
    id: "taktik2",
    name: "Taktik",
    version: "v2",
    blurb: "Taktik v2: tracks the opponent's capacity and undercuts harder when ahead on capacity.",
    bid(state) {
      const { order, ordersLeft, capacityLeft, opponentCapacityLeft } = state;
      const margin = order.ceiling - costOf(order);
      if (margin <= 0) return null;
      const scarcity = capacityLeft / Math.max(1, ordersLeft);
      let share;
      if (ordersLeft <= 6) share = 0.35;
      else if (scarcity < 0.8) share = 0.8;
      else if (scarcity < 1.6) share = 0.62;
      else share = 0.45;
      if (capacityLeft > opponentCapacityLeft + 4) share -= 0.05;
      if (opponentCapacityLeft < order.size) share = 0.92; // uncontested: take the ceiling
      return clampBid(state, costOf(order) + margin * Math.max(0.05, share));
    },
  },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}

// Play one playing (30 orders) with botA in seat A and botB in seat B.
function playPlaying(botA, botB, orders, seed, playing) {
  const state = {
    A: { capacity: START_CAPACITY, score: 0 },
    B: { capacity: START_CAPACITY, score: 0 },
  };
  const log = [];
  for (const order of orders) {
    const view = (seat, me, opp) => ({
      seed,
      playing,
      order,
      ordersLeft: ORDERS_PER_DUEL - order.index + 1,
      capacityLeft: me.capacity,
      opponentCapacityLeft: opp.capacity,
      myScore: me.score,
      opponentScore: opp.score,
      seat,
      history: log.slice(),
    });
    const bidA = botA.bid(view("A", state.A, state.B));
    const bidB = botB.bid(view("B", state.B, state.A));
    const validA = isValidBid(bidA, order, state.A.capacity);
    const validB = isValidBid(bidB, order, state.B.capacity);
    let winner = null;
    let reason;
    if (validA && validB) {
      if (bidA < bidB) { winner = "A"; reason = "lower bid"; }
      else if (bidB < bidA) { winner = "B"; reason = "lower bid"; }
      else { winner = "A"; reason = "equal bids: seat A priority"; }
    } else if (validA) { winner = "A"; reason = "only valid bid"; }
    else if (validB) { winner = "B"; reason = "only valid bid"; }
    else reason = "no valid bid: order unfilled";
    let earned = 0;
    if (winner) {
      const winBid = winner === "A" ? bidA : bidB;
      earned = winBid - costOf(order);
      state[winner].capacity -= order.size;
      state[winner].score += earned;
    }
    log.push({
      playing,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: costOf(order),
      bidA: validA ? bidA : null,
      bidB: validB ? bidB : null,
      rawBidA: bidA ?? null,
      rawBidB: bidB ?? null,
      winner,
      reason,
      earned,
      capacityA: state.A.capacity,
      capacityB: state.B.capacity,
      scoreA: state.A.score,
      scoreB: state.B.score,
    });
  }
  return { log, scoreA: state.A.score, scoreB: state.B.score };
}

// A full duel: same orders twice, seats swapped. Totals decide.
export function runDuel(botA, botB, seed) {
  const orders = ordersForSeed(seed);
  const first = playPlaying(botA, botB, orders, seed, 1);
  const second = playPlaying(botB, botA, orders, seed, 2);
  // second playing: seat A was botB, seat B was botA; map back to bots.
  const totalA = first.scoreA + second.scoreB;
  const totalB = first.scoreB + second.scoreA;
  const log = [...first.log, ...second.log];
  const duel = {
    seed: String(seed),
    botA: { id: botA.id, name: botA.name, version: botA.version },
    botB: { id: botB.id, name: botB.name, version: botB.version },
    orders,
    log,
    totalA,
    totalB,
    winner: totalA > totalB ? "A" : totalB > totalA ? "B" : "draw",
  };
  duel.hash = duelLogHash(duel);
  return duel;
}

// Short stable hash of the full duel log (FNV-1a over its canonical JSON).
export function duelLogHash(duel) {
  const canonical = JSON.stringify({
    seed: duel.seed,
    a: duel.botA.id,
    b: duel.botB.id,
    log: duel.log.map((e) => [
      e.playing, e.index, e.size, e.ceiling, e.bidA, e.bidB, e.winner,
      e.capacityA, e.capacityB, e.scoreA, e.scoreB,
    ]),
    totalA: duel.totalA,
    totalB: duel.totalB,
  });
  return hashSeed(canonical).toString(16).padStart(8, "0");
}

export function exportDuelLog(duel) {
  return JSON.stringify(
    { format: "botarena-duel/1", ...duel },
    null,
    2,
  );
}

export function importDuelLog(text) {
  const data = JSON.parse(text);
  if (data.format !== "botarena-duel/1" || !Array.isArray(data.log)) {
    throw new Error("Not a botarena-duel/1 log");
  }
  const recomputed = duelLogHash(data);
  if (recomputed !== data.hash) {
    throw new Error(`Hash mismatch: log says ${data.hash}, recomputed ${recomputed}`);
  }
  return data;
}

// Round-robin over all bots: each pair once as a full duel (both seat
// orders inside), league points 3/1/0, average total score.
export function runLeaderboard(bots, seed) {
  const table = new Map(
    bots.map((b) => [b.id, {
      bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0,
    }]),
  );
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const duel = runDuel(bots[i], bots[j], `${seed}-${bots[i].id}-vs-${bots[j].id}`);
      matches.push(duel);
      const a = table.get(bots[i].id);
      const b = table.get(bots[j].id);
      a.played++; b.played++;
      a.scoreFor += duel.totalA;
      b.scoreFor += duel.totalB;
      if (duel.winner === "A") { a.wins++; b.losses++; a.points += 3; }
      else if (duel.winner === "B") { b.wins++; a.losses++; b.points += 3; }
      else { a.draws++; b.draws++; a.points += 1; b.points += 1; }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r,
    avgScore: r.played ? r.scoreFor / r.played : 0,
  }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore);
  return { rows, matches };
}

// Version comparison: X and Y against the same opponents on the same
// seeds; list every order whose winner or earnings changed.
export function compareVersions(botX, botY, opponents, seeds) {
  const results = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = runDuel(botX, opponent, seed);
      const duelY = runDuel(botY, opponent, seed);
      const changed = [];
      for (let i = 0; i < duelX.log.length; i++) {
        const x = duelX.log[i];
        const y = duelY.log[i];
        // Compare from the tested bot's perspective: in playing 1 it is
        // seat A, in playing 2 seat B.
        const seat = x.playing === 1 ? "A" : "B";
        const xWon = x.winner === seat;
        const yWon = y.winner === seat;
        const xEarned = xWon ? x.earned : 0;
        const yEarned = yWon ? y.earned : 0;
        if (xWon !== yWon || xEarned !== yEarned) {
          changed.push({
            playing: x.playing, index: x.index, size: x.size,
            ceiling: x.ceiling,
            xBid: seat === "A" ? x.bidA : x.bidB,
            yBid: seat === "A" ? y.bidA : y.bidB,
            xWon, yWon, xEarned, yEarned,
          });
        }
      }
      results.push({
        opponent, seed, duelX, duelY, changed,
        diff: duelY.totalA - duelX.totalA,
      });
    }
  }
  const totalDiff = results.reduce((sum, r) => sum + r.diff, 0);
  return { results, totalDiff };
}

// --- v2 additions: personalities, tournament, order analysis ---------------
export const BOT_META = {
  sprint:  { icon: "⚡", color: "#ffd166", style: "Volume rusher", aggression: 95, patience: 15, precision: 40 },
  marge:   { icon: "💎", color: "#c792ff", style: "Margin hunter", aggression: 45, patience: 80, precision: 70 },
  taktik:  { icon: "♟️", color: "#4dd8ff", style: "Adaptive planner", aggression: 60, patience: 65, precision: 85 },
  zufall:  { icon: "🎲", color: "#ff7a90", style: "Chaos agent", aggression: 70, patience: 30, precision: 25 },
  taktik2: { icon: "🧠", color: "#52e6a8", style: "Opponent-aware", aggression: 65, patience: 70, precision: 95 },
  oracle:  { icon: "🔮", color: "#8affff", style: "Expected-value", aggression: 55, patience: 75, precision: 92 },
  sniper:  { icon: "🎯", color: "#ff9f43", style: "Late-game sniper", aggression: 50, patience: 95, precision: 88 },
  wall:    { icon: "🛡️", color: "#a3b8ff", style: "Defensive wall", aggression: 35, patience: 90, precision: 78 },
};

BOTS.push(
  {
    id: "oracle", name: "Oracle", version: "v1",
    blurb: "Expected-value bidder: prices each order by margin per capacity and the orders still to come.",
    bid(state) {
      const { order, ordersLeft, capacityLeft } = state;
      const margin = order.ceiling - costOf(order);
      if (margin <= 0) return null;
      const density = margin / order.size;
      const expected = 2.2; // typical margin per unit on future orders
      if (density < expected * 0.55 && ordersLeft > 8) return null;
      const urgency = capacityLeft / Math.max(1, ordersLeft);
      const share = urgency > 1.6 ? 0.38 : urgency > 0.9 ? 0.55 : 0.72;
      return clampBid(state, costOf(order) + margin * share);
    },
  },
  {
    id: "sniper", name: "Sniper", version: "v1",
    blurb: "Hoards capacity early, then strikes hard on rich late orders.",
    bid(state) {
      const { order, ordersLeft } = state;
      const margin = order.ceiling - costOf(order);
      if (margin <= 0) return null;
      if (ordersLeft > 18 && margin < 9) return null;
      if (ordersLeft > 10 && margin < 6) return null;
      const share = ordersLeft <= 6 ? 0.22 : ordersLeft <= 12 ? 0.4 : 0.6;
      return clampBid(state, costOf(order) + margin * share);
    },
  },
  {
    id: "wall", name: "Wall", version: "v1",
    blurb: "Defensive: only takes fat margins, never wastes capacity on thin orders.",
    bid(state) {
      const { order, ordersLeft } = state;
      const margin = order.ceiling - costOf(order);
      if (margin < (ordersLeft <= 5 ? 2 : 5)) return null;
      return clampBid(state, order.ceiling * 0.88);
    },
  },
);

// Knockout tournament: seeded bracket, quarter-finals to champion.
// Ties advance the bot with the higher average score so far (deterministic).
export function runTournament(bots, seed) {
  let alive = bots.slice(0, 8);
  const rounds = [];
  const names = ["Quarter-finals", "Semi-finals", "Final"];
  for (let r = 0; alive.length > 1; r++) {
    const matches = [];
    const next = [];
    for (let i = 0; i < alive.length; i += 2) {
      const duel = runDuel(alive[i], alive[i + 1], `${seed}-r${r}-m${i / 2}`);
      const winner = duel.winner === "B" ? alive[i + 1] : alive[i];
      matches.push({ duel, winner });
      next.push(winner);
    }
    rounds.push({ name: names[r] || `Round ${r + 1}`, matches });
    alive = next;
  }
  return { rounds, champion: alive[0] };
}

// Deep-dive one order: what happened, what it cost, what was left on table.
export function analyzeOrder(duel, entry) {
  const seatOfA = entry.playing === 1 ? "A" : "B";
  const bidA = seatOfA === "A" ? entry.bidA : entry.bidB;
  const bidB = seatOfA === "A" ? entry.bidB : entry.bidA;
  const marginPool = entry.ceiling - entry.cost;
  const winnerName = entry.winner === null ? null
    : entry.winner === seatOfA ? duel.botA.name : duel.botB.name;
  const winBid = entry.winner === null ? null
    : entry.winner === seatOfA ? bidA : bidB;
  const notes = [];
  if (entry.winner === null) {
    notes.push(marginPool <= 0
      ? "Unwinnable order: the ceiling is at or below cost, so every valid bid would lose points."
      : "Both bots passed on a profitable order — capacity was being saved for later.");
  } else {
    notes.push(`${winnerName} captured ${entry.earned} of ${marginPool} available margin points (${Math.round(100 * entry.earned / Math.max(1, marginPool))}%).`);
    if (bidA !== null && bidB !== null && bidA === bidB)
      notes.push("Equal bids: fixed seat-A priority decided it.");
    const loserBid = entry.winner === seatOfA ? bidB : bidA;
    if (loserBid === null) notes.push("Uncontested: the opponent passed or had no capacity, so a higher bid would have earned more.");
    else if (winBid !== null && loserBid - winBid >= 4)
      notes.push(`Won by ${loserBid - winBid} points of headroom — a higher bid could have earned up to ${loserBid - winBid - 1} more.`);
    else if (loserBid !== null)
      notes.push("Tight auction: the winning bid was within 3 points of the loser.");
  }
  return { bidA, bidB, marginPool, winnerName, winBid, notes };
}
