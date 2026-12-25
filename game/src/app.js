// BotArena UI: arena (live duel), replay, leaderboard, version
// comparison and the developer page, all driven by engine.js.
import {
  BOTS, botById, runDuel, runLeaderboard, compareVersions,
  exportDuelLog, importDuelLog,
} from "./engine.js";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function botOptions(selectedId) {
  return BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>` +
    `${esc(b.name)} ${esc(b.version)}</option>`).join("");
}

function seedHashBar(duel) {
  return `<div class="seedhash">
    <div><div class="label">Seed</div><div class="value">${esc(duel.seed)}</div></div>
    <div><div class="label">Duel log hash</div><div class="value hash">#${duel.hash}</div></div>
    <div><div class="label">Total score</div><div class="value">${duel.totalA} : ${duel.totalB}</div></div>
  </div>`;
}

// One order, shown as two bot cards. In playing 2 the seats are swapped,
// so the card labels follow the bots, not the seats.
function orderCards(duel, entry) {
  const seatOfA = entry.playing === 1 ? "A" : "B";
  const card = (bot, seat, bid, capacity, score, won) => `
    <div class="botcard${won ? " won" : ""}">
      <div class="seat">Seat ${seat} · ${entry.playing === 1 ? "first" : "second"} playing</div>
      <div class="name">${esc(bot.name)} ${esc(bot.version)}</div>
      <div class="bid${bid === null ? " pass" : ""}">${bid === null ? "PASS" : bid}</div>
      <div class="stats">capacity left <b>${capacity}</b> · score <b>${score}</b></div>
    </div>`;
  const aWon = entry.winner === seatOfA;
  const bWon = entry.winner !== null && !aWon;
  const capA = seatOfA === "A" ? entry.capacityA : entry.capacityB;
  const capB = seatOfA === "A" ? entry.capacityB : entry.capacityA;
  const scoreA = seatOfA === "A" ? entry.scoreA : entry.scoreB;
  const scoreB = seatOfA === "A" ? entry.scoreB : entry.scoreA;
  const bidA = seatOfA === "A" ? entry.bidA : entry.bidB;
  const bidB = seatOfA === "A" ? entry.bidB : entry.bidA;
  return `<div class="versus">
    ${card(duel.botA, seatOfA, bidA, capA, scoreA, aWon)}
    <div class="mid">
      <div class="order">Order ${entry.index} / 30</div>
      <div>size <b>${entry.size}</b> · ceiling <b>${entry.ceiling}</b> · cost <b>${entry.cost}</b></div>
      <div class="why">${entry.winner
        ? `${aWon ? esc(duel.botA.name) : esc(duel.botB.name)} wins (+${entry.earned}) — ${esc(entry.reason)}`
        : esc(entry.reason)}</div>
    </div>
    ${card(duel.botB, seatOfA === "A" ? "B" : "A", bidB, capB, scoreB, bWon)}
  </div>`;
}

function logTable(duel, current) {
  const rows = duel.log.map((e, i) => {
    const seatOfA = e.playing === 1 ? "A" : "B";
    const winnerName = e.winner === null ? "—"
      : e.winner === seatOfA ? duel.botA.name : duel.botB.name;
    return `<tr class="${i === current ? "current" : ""}">
      <td>${e.playing}.${e.index}</td><td>${e.size}</td><td>${e.ceiling}</td>
      <td>${seatOfA === "A" ? e.bidA ?? "pass" : e.bidB ?? "pass"}</td>
      <td>${seatOfA === "A" ? e.bidB ?? "pass" : e.bidA ?? "pass"}</td>
      <td class="winner">${esc(winnerName)}</td>
      <td>${e.earned || ""}</td>
      <td>${seatOfA === "A" ? e.scoreA : e.scoreB} : ${seatOfA === "A" ? e.scoreB : e.scoreA}</td>
    </tr>`;
  }).join("");
  return `<div class="logwrap"><table>
    <tr><th>Order</th><th>Size</th><th>Ceiling</th>
    <th>${esc(duel.botA.name)} bid</th><th>${esc(duel.botB.name)} bid</th>
    <th>Winner</th><th>Earned</th><th>Score</th></tr>${rows}</table></div>`;
}

// Shared step-through player for the arena and replay screens.
function mountPlayer(root, duel, startAt, heading) {
  let pos = Math.min(startAt, duel.log.length - 1);
  let timer = null;
  root.innerHTML = `
    <h2>${heading}</h2>
    ${seedHashBar(duel)}
    <div class="stage"></div>
    <div class="transport">
      <button class="ghost" data-act="first">⏮ Start</button>
      <button class="ghost" data-act="back">◀ Step back</button>
      <button class="action" data-act="play">▶ Play</button>
      <button class="ghost" data-act="fwd">Step forward ▶</button>
      <button class="ghost" data-act="last">End ⏭</button>
      <input type="range" min="0" max="${duel.log.length - 1}" value="${pos}">
      <span class="pos"></span>
    </div>
    <div class="verdict"></div>
    <div class="log"></div>`;
  const stage = $(".stage", root);
  const slider = $("input[type=range]", root);
  const posLabel = $(".pos", root);
  const verdict = $(".verdict", root);
  const log = $(".log", root);
  const playBtn = $("[data-act=play]", root);

  function render() {
    const entry = duel.log[pos];
    stage.innerHTML = orderCards(duel, entry);
    slider.value = pos;
    posLabel.textContent =
      `playing ${entry.playing} of 2 · order ${entry.index} of 30 · step ${pos + 1} of ${duel.log.length}`;
    verdict.textContent = pos === duel.log.length - 1
      ? duel.winner === "draw"
        ? `Draw, ${duel.totalA} : ${duel.totalB}.`
        : `${duel.winner === "A" ? duel.botA.name : duel.botB.name} wins the duel ${duel.totalA} : ${duel.totalB}.`
      : "";
    log.innerHTML = logTable(duel, pos);
    const cur = $(".current", log);
    if (cur) log.scrollTop = cur.offsetTop - log.clientHeight / 2;
  }
  function stop() {
    if (timer) { clearInterval(timer); timer = null; playBtn.textContent = "▶ Play"; }
  }
  root.addEventListener("click", (ev) => {
    const act = ev.target.dataset?.act;
    if (!act) return;
    if (act === "play") {
      if (timer) { stop(); return; }
      if (pos >= duel.log.length - 1) pos = 0;
      playBtn.textContent = "⏸ Pause";
      timer = setInterval(() => {
        if (pos >= duel.log.length - 1) { stop(); return; }
        pos++; render();
      }, 650);
      render();
      return;
    }
    stop();
    if (act === "first") pos = 0;
    if (act === "back") pos = Math.max(0, pos - 1);
    if (act === "fwd") pos = Math.min(duel.log.length - 1, pos + 1);
    if (act === "last") pos = duel.log.length - 1;
    render();
  });
  slider.addEventListener("input", () => { stop(); pos = Number(slider.value); render(); });
  render();
  return { setPos(p) { pos = p; render(); } };
}

// --- Arena screen -----------------------------------------------------------
function mountArena(root, preset = {}) {
  root.innerHTML = `
    <div class="controls">
      <label>Bot A<select id="arena-a">${botOptions(preset.a || "taktik2")}</select></label>
      <label>Bot B<select id="arena-b">${botOptions(preset.b || "sprint")}</select></label>
      <label>Seed<input type="text" id="arena-seed" value="${esc(preset.seed || "arena-42")}"></label>
      <button class="action" id="arena-run">Run duel</button>
    </div>
    <div id="arena-stage"></div>`;
  const run = () => {
    const duel = runDuel(
      botById($("#arena-a", root).value),
      botById($("#arena-b", root).value),
      $("#arena-seed", root).value.trim() || "arena-42",
    );
    mountPlayer($("#arena-stage", root), duel, preset.at ?? 17, "Live duel");
    state.lastDuel = duel;
  };
  $("#arena-run", root).addEventListener("click", run);
  run();
}

// --- Replay screen ----------------------------------------------------------
function mountReplay(root, preset = {}) {
  root.innerHTML = `
    <div class="controls">
      <label>Bot A<select id="replay-a">${botOptions(preset.a || "marge")}</select></label>
      <label>Bot B<select id="replay-b">${botOptions(preset.b || "taktik")}</select></label>
      <label>Seed<input type="text" id="replay-seed" value="${esc(preset.seed || "replay-7")}"></label>
      <button class="action" id="replay-open">Open replay</button>
    </div>
    <p class="note">Same seed, same bots, same log — every time. The hash below
    is computed from the full 60-order log; step through to see why each
    order was won or lost.</p>
    <div id="replay-stage"></div>`;
  const open = () => {
    const duel = runDuel(
      botById($("#replay-a", root).value),
      botById($("#replay-b", root).value),
      $("#replay-seed", root).value.trim() || "replay-7",
    );
    mountPlayer($("#replay-stage", root), duel, preset.at ?? 41, "Replay");
    state.lastDuel = duel;
  };
  $("#replay-open", root).addEventListener("click", open);
  open();
}

// --- Leaderboard screen -----------------------------------------------------
function mountLeaderboard(root, preset = {}) {
  const seed = preset.seed || "league-1";
  const { rows, matches } = runLeaderboard(BOTS, seed);
  root.innerHTML = `
    <h2>Leaderboard — round-robin, seed ${esc(seed)}</h2>
    <p class="note">Every pair plays a full duel (30 orders, seats swapped).
    League points: 3 per win, 1 per draw.</p>
    <table class="bigtable">
      <tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
      <th>Points</th><th>Avg score</th></tr>
      ${rows.map((r, i) => `<tr>
        <td>${i + 1}</td><td><b>${esc(r.bot.name)} ${esc(r.bot.version)}</b></td>
        <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
        <td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td></tr>`).join("")}
    </table>
    <h3>All matches</h3>
    <table>
      <tr><th>Match</th><th>Seed</th><th>Score</th><th>Winner</th><th>Log hash</th></tr>
      ${matches.map((m) => `<tr>
        <td>${esc(m.botA.name)} ${esc(m.botA.version)} vs ${esc(m.botB.name)} ${esc(m.botB.version)}</td>
        <td>${esc(m.seed)}</td><td>${m.totalA} : ${m.totalB}</td>
        <td>${m.winner === "draw" ? "draw" : esc(m.winner === "A" ? m.botA.name : m.botB.name)}</td>
        <td>#${m.hash}</td></tr>`).join("")}
    </table>`;
}

// --- Version comparison screen ----------------------------------------------
function mountCompare(root) {
  const botX = botById("taktik");
  const botY = botById("taktik2");
  const opponents = [botById("sprint"), botById("marge"), botById("zufall")];
  const seeds = ["cmp-1", "cmp-2", "cmp-3"];
  const { results, totalDiff } = compareVersions(botX, botY, opponents, seeds);
  const changedRows = results.flatMap((r) =>
    r.changed.map((c) => ({ ...c, opponent: r.opponent, seed: r.seed })));
  root.innerHTML = `
    <h2>Version comparison — ${esc(botX.name)} ${esc(botX.version)} → ${esc(botY.name)} ${esc(botY.version)}</h2>
    <p class="note">Both versions face the same three opponents on the same
    three seeds. Difference is ${esc(botY.version)} minus ${esc(botX.version)} total score.</p>
    <div class="verdict">${esc(botY.name)} ${esc(botY.version)} scores
      <span class="${totalDiff >= 0 ? "diff-pos" : "diff-neg"}">${totalDiff >= 0 ? "+" : ""}${totalDiff}</span>
      points ${totalDiff >= 0 ? "more" : "fewer"} than ${esc(botX.version)} over ${results.length} duels.</div>
    <table class="bigtable">
      <tr><th>Opponent</th><th>Seed</th><th>${esc(botX.version)} score</th>
      <th>${esc(botY.version)} score</th><th>Diff</th><th>Changed orders</th></tr>
      ${results.map((r) => `<tr>
        <td>${esc(r.opponent.name)} ${esc(r.opponent.version)}</td><td>${esc(r.seed)}</td>
        <td>${r.duelX.totalA}</td><td>${r.duelY.totalA}</td>
        <td class="${r.diff >= 0 ? "diff-pos" : "diff-neg"}">${r.diff >= 0 ? "+" : ""}${r.diff}</td>
        <td>${r.changed.length}</td></tr>`).join("")}
    </table>
    <h3>Orders where the result changed (${changedRows.length})</h3>
    <div class="logwrap"><table>
      <tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Size</th><th>Ceiling</th>
      <th>${esc(botX.version)} bid</th><th>${esc(botY.version)} bid</th>
      <th>${esc(botX.version)} earned</th><th>${esc(botY.version)} earned</th></tr>
      ${changedRows.map((c) => `<tr>
        <td>${esc(c.opponent.name)}</td><td>${esc(c.seed)}</td>
        <td>${c.playing}.${c.index}</td><td>${c.size}</td><td>${c.ceiling}</td>
        <td>${c.xBid ?? "pass"}</td><td>${c.yBid ?? "pass"}</td>
        <td>${c.xWon ? c.xEarned : "—"}</td><td>${c.yWon ? c.yEarned : "—"}</td></tr>`).join("")}
    </table></div>`;
}

// --- Developer screen -------------------------------------------------------
function mountDeveloper(root) {
  const duel = state.lastDuel || runDuel(botById("taktik2"), botById("sprint"), "arena-42");
  root.innerHTML = `
    <h2>Developer page</h2>
    <div class="cols">
      <div>
        <h3>The bot interface</h3>
        <p class="note">A bot is a plain JavaScript object with a
        <code>bid(state)</code> function. It receives only the visible state
        and returns an integer bid or <code>null</code> to pass. Bots must be
        deterministic: same state, same bid.</p>
        <pre>export const myBot = {
  id: "mybot",
  name: "MyBot",
  version: "v1",
  blurb: "What it does, in one line.",
  bid(state) {
    // state: { seed, playing, order: { index, size, ceiling },
    //   ordersLeft, capacityLeft, opponentCapacityLeft,
    //   myScore, opponentScore, seat, history }
    const cost = 3 * state.order.size;
    if (state.capacityLeft &lt; state.order.size) return null;
    if (state.order.ceiling &lt;= cost) return null;
    return cost + 2; // integer, above cost, at most the ceiling
  },
};</pre>
        <h3>Add your bot</h3>
        <p class="note">Add the object to <code>BOTS</code> in
        <code>game/src/engine.js</code>. It then appears in every picker, the
        leaderboard and the version comparison automatically.</p>
        <h3>Built-in bots</h3>
        ${BOTS.map((b) => `<p class="note"><b>${esc(b.name)} ${esc(b.version)}</b> — ${esc(b.blurb)}</p>`).join("")}
      </div>
      <div>
        <h3>Duel log export / import (JSON)</h3>
        <p class="note">Export the current duel (${esc(duel.botA.name)} vs
        ${esc(duel.botB.name)}, seed ${esc(duel.seed)}, hash #${duel.hash}),
        or paste a log to import it. Import re-computes the hash and rejects
        a tampered log.</p>
        <div class="transport">
          <button class="action" id="dev-export">Export duel log</button>
          <button class="ghost" id="dev-import">Import &amp; verify</button>
          <span class="pos" id="dev-status"></span>
        </div>
        <textarea id="dev-json" spellcheck="false"
          placeholder="Exported duel log JSON appears here; paste one to import."></textarea>
        <div id="dev-replay"></div>
      </div>
    </div>`;
  const area = $("#dev-json", root);
  const status = $("#dev-status", root);
  $("#dev-export", root).addEventListener("click", () => {
    area.value = exportDuelLog(state.lastDuel || duel);
    status.textContent = "Exported. Copy it anywhere; it replays exactly.";
  });
  $("#dev-import", root).addEventListener("click", () => {
    try {
      const imported = importDuelLog(area.value);
      status.textContent = `Verified: hash #${imported.hash} matches.`;
      mountPlayer($("#dev-replay", root), imported, 0, "Imported replay");
    } catch (err) {
      status.textContent = `Import failed: ${err.message}`;
    }
  });
}

// --- Shell ------------------------------------------------------------------
const state = { lastDuel: null };
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

function showScreen(name) {
  document.querySelectorAll("#tabs button").forEach((b) =>
    b.classList.toggle("active", b.dataset.screen === name));
  document.querySelectorAll("section.screen").forEach((s) =>
    s.classList.toggle("active", s.id === `screen-${name}`));
}

mountArena($("#screen-arena"), { at: 17 });
mountReplay($("#screen-replay"), { at: 41 });
mountLeaderboard($("#screen-leaderboard"));
mountCompare($("#screen-compare"));
mountDeveloper($("#screen-developer"));

$("#tabs").addEventListener("click", (ev) => {
  const name = ev.target.dataset?.screen;
  if (name) showScreen(name);
});

if (shot) {
  const map = {
    arena: "arena", replay: "replay",
    leaderboard: "leaderboard", compare: "compare",
  };
  if (map[shot]) showScreen(map[shot]);
}
