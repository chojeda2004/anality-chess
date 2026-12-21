/* ChessDB Studio — deterministic game-analysis metrics.
 * The chess engine supplies evaluations; this module never invents engine scores.
 */
(function (global) {
  "use strict";

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const round1 = value => Math.round(value * 10) / 10;

  function winPercent(centipawns) {
    const cp = clamp(Number(centipawns) || 0, -1200, 1200);
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  }

  function moveAccuracy(winBefore, winAfter) {
    const loss = Math.max(0, Number(winBefore) - Number(winAfter));
    const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 3.166924740191411 + 1;
    return clamp(raw, 0, 100);
  }

  function standardDeviation(values) {
    if (!values.length) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / values.length;
    return Math.sqrt(variance);
  }

  function weightedMean(items) {
    const valid = items.filter(item => Number.isFinite(item.value) && Number.isFinite(item.weight) && item.weight > 0);
    const totalWeight = valid.reduce((sum, item) => sum + item.weight, 0);
    return totalWeight ? valid.reduce((sum, item) => sum + item.value * item.weight, 0) / totalWeight : null;
  }

  function harmonicMean(values) {
    const valid = values.filter(value => Number.isFinite(value) && value >= 0);
    if (!valid.length || valid.some(value => value === 0)) return valid.length ? 0 : null;
    return valid.length / valid.reduce((sum, value) => sum + 1 / value, 0);
  }

  function gameAccuracy(rows, color) {
    // The caller supplies either the full game or one chronological phase slice.
    const moves = rows || [];
    if (!moves.length) return null;
    const positionWins = [moves[0].winBefore, ...moves.map(move => move.winAfter)];
    const windowSize = clamp(Math.floor(moves.length / 10), 2, 8);
    // Mirror Lichess's window alignment: repeat the opening window (windowSize - 2)
    // times, then append each sliding window. This creates one weight per move.
    const repeatedOpeningWindows = Array.from(
      { length: Math.max(0, Math.min(windowSize, positionWins.length) - 2) },
      () => positionWins.slice(0, windowSize)
    );
    const slidingWindows = [];
    for (let start = 0; start + windowSize <= positionWins.length; start++) {
      slidingWindows.push(positionWins.slice(start, start + windowSize));
    }
    const windows = repeatedOpeningWindows.concat(slidingWindows);
    const playerItems = [];

    moves.forEach((move, index) => {
      if (move.color !== color) return;
      const volatility = standardDeviation(windows[index] || positionWins);
      const weight = clamp(volatility, 0.5, 12);
      playerItems.push({ value: move.accuracy, weight });
    });

    if (!playerItems.length) return null;
    const volatilityMean = weightedMean(playerItems);
    const harmonic = harmonicMean(playerItems.map(item => item.value));
    if (volatilityMean === null || harmonic === null) return null;
    return {
      accuracy: round1(clamp((volatilityMean + harmonic) / 2, 0, 100)),
      volatilityMean: round1(volatilityMean),
      harmonicMean: round1(harmonic),
      moves: playerItems.length
    };
  }

  function fenParts(fen) {
    const fields = String(fen || "").trim().split(/\s+/);
    const ranks = (fields[0] || "").split("/");
    const board = ranks.map(rank => {
      const squares = [];
      for (const token of rank) {
        if (/\d/.test(token)) {
          for (let i = 0; i < Number(token); i++) squares.push(null);
        } else {
          squares.push(token);
        }
      }
      return squares;
    });
    return { board, turn: fields[1] || "w", castling: fields[2] || "-", fields };
  }

  function phaseOfFen(fen, ply) {
    const { board, castling } = fenParts(fen);
    let phaseUnits = 0;
    const developed = { w: 0, b: 0 };
    const startSquares = {
      w: { N: [[7, 1], [7, 6]], B: [[7, 2], [7, 5]] },
      b: { n: [[0, 1], [0, 6]], b: [[0, 2], [0, 5]] }
    };
    let queens = 0;

    board.forEach((rank, r) => rank.forEach((piece, c) => {
      if (!piece) return;
      const lower = piece.toLowerCase();
      if (lower === "q") { phaseUnits += 4; queens++; }
      else if (lower === "r") phaseUnits += 2;
      else if (lower === "b" || lower === "n") {
        phaseUnits += 1;
        const color = piece === piece.toUpperCase() ? "w" : "b";
        const key = color === "w" ? piece : lower;
        const originals = startSquares[color][key] || [];
        if (!originals.some(([sr, sc]) => sr === r && sc === c)) developed[color]++;
      }
    }));

    if (phaseUnits <= 8 || (queens === 0 && phaseUnits <= 10)) return "endgame";
    const rights = castling === "-" ? "" : castling;
    const whiteKingHasRights = rights.includes("K") || rights.includes("Q");
    const blackKingHasRights = rights.includes("k") || rights.includes("q");
    const whiteOpeningDone = developed.w >= 2 || !whiteKingHasRights;
    const blackOpeningDone = developed.b >= 2 || !blackKingHasRights;
    if ((Number(ply) || 0) >= 30 || ((Number(ply) || 0) >= 12 && whiteOpeningDone && blackOpeningDone)) return "middlegame";
    return "opening";
  }

  const OPENINGS = [
    { name: "Partida italiana", eco: "C50", line: ["e4", "e5", "Nf3", "Nc6", "Bc4"] },
    { name: "Defensa de los dos caballos", eco: "C55", line: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6"] },
    { name: "Apertura española (Ruy López)", eco: "C60", line: ["e4", "e5", "Nf3", "Nc6", "Bb5"] },
    { name: "Apertura escocesa", eco: "C45", line: ["e4", "e5", "Nf3", "Nc6", "d4"] },
    { name: "Defensa Petrov", eco: "C42", line: ["e4", "e5", "Nf3", "Nf6"] },
    { name: "Defensa siciliana", eco: "B20", line: ["e4", "c5"] },
    { name: "Defensa francesa", eco: "C00", line: ["e4", "e6"] },
    { name: "Defensa Caro-Kann", eco: "B10", line: ["e4", "c6"] },
    { name: "Defensa Pirc", eco: "B07", line: ["e4", "d6"] },
    { name: "Gambito de dama", eco: "D06", line: ["d4", "d5", "c4"] },
    { name: "Defensa eslava", eco: "D10", line: ["d4", "d5", "c4", "c6"] },
    { name: "Defensa india de rey", eco: "E60", line: ["d4", "Nf6", "c4", "g6"] },
    { name: "Sistema Londres", eco: "—", line: ["d4", "d5", "Bf4"] },
    { name: "Defensa holandesa", eco: "A80", line: ["d4", "f5"] },
    { name: "Apertura inglesa", eco: "A10", line: ["c4"] },
    { name: "Apertura Réti", eco: "A09", line: ["Nf3", "d5", "c4"] }
  ];

  function cleanSan(san) {
    return String(san || "").replace(/[+#?!]+$/g, "").replace(/[!?]+/g, "");
  }

  function detectOpening(game) {
    if (game && game.opening && game.opening !== "Apertura personalizada") {
      return { name: game.opening, eco: game.eco && game.eco !== "—" ? game.eco : "PGN", source: "PGN" };
    }
    if (game && game.eco && game.eco !== "—") return { name: game.opening || "Apertura identificada por ECO", eco: game.eco, source: "PGN" };
    const sans = (game && game.moves || []).map(move => cleanSan(move.san));
    const candidates = OPENINGS.filter(opening => opening.line.every((san, index) => sans[index] === san));
    candidates.sort((a, b) => b.line.length - a.line.length);
    return candidates.length
      ? { name: candidates[0].name, eco: candidates[0].eco, source: "reconocimiento de línea frecuente" }
      : { name: "Apertura no identificada", eco: "—", source: "sin coincidencia en el repertorio local" };
  }

  function openingBookPlyCount(game) {
    const sans = (game && game.moves || []).map(move => cleanSan(move.san));
    let max = 0;
    for (const opening of OPENINGS) {
      let matched = 0;
      while (matched < opening.line.length && sans[matched] === opening.line[matched]) matched++;
      max = Math.max(max, matched);
    }
    return max;
  }

  function uciFromMove(move) {
    const square = (row, col) => String.fromCharCode(97 + Number(col)) + String(8 - Number(row));
    if (!move || !Number.isInteger(move.fromR) || !Number.isInteger(move.fromC) ||
        !Number.isInteger(move.toR) || !Number.isInteger(move.toC)) return "";
    return square(move.fromR, move.fromC) + square(move.toR, move.toC) + (move.promo ? String(move.promo).toLowerCase() : "");
  }

  function isBrilliantCandidate({
    isBook = false,
    pieceValue = 0,
    exposed = false,
    nearBest = false,
    expectedPointsAfter = 0,
    expectedPointsBefore = 1,
    isCheckmate = false
  } = {}) {
    // A good piece sacrifice must be best/nearly-best and leave a playable
    // position. Never award it just because a piece was hung in a bad line.
    return !isBook &&
      !isCheckmate &&
      Number(pieceValue) >= 3 &&
      !!exposed &&
      !!nearBest &&
      Number(expectedPointsAfter) >= 0.45 &&
      Number(expectedPointsBefore) < 0.95;
  }

  function isGreatCandidate({
    isBook = false,
    brilliant = false,
    isBest = false,
    expectedPointsLoss = 1,
    bestLineGap = 0
  } = {}) {
    // Genial: the player found the only clearly good continuation.
    return !isBook && !brilliant && !!isBest &&
      Number(expectedPointsLoss) <= 0.02 &&
      Number(bestLineGap) >= 0.08;
  }

  function isTrickyCandidate({
    isBook = false,
    brilliant = false,
    great = false,
    expectedPointsLoss = 1,
    tacticalThreat = false,
    isCapture = false,
    isRetreat = false,
    bestMoveHasSameThreat = false
  } = {}) {
    // Astuta: a good/imprecise, unusual tactical threat that is not also the
    // engine's best threat. Simple recaptures and retreats are excluded.
    return !isBook && !brilliant && !great &&
      Number(expectedPointsLoss) >= 0.02 &&
      Number(expectedPointsLoss) <= 0.10 &&
      !!tacticalThreat && !isCapture && !isRetreat && !bestMoveHasSameThreat;
  }

  function isMissCandidate({
    previousOpponentLoss = 0,
    bestExpectedPoints = 0,
    actualExpectedPoints = 1,
    bestMoveIsTactical = false
  } = {}) {
    // Omisión: the opponent erred; a tactical best move would reach a winning
    // position, but the played move leaves the player equal or worse.
    return Number(previousOpponentLoss) >= 0.05 &&
      Number(bestExpectedPoints) >= 0.75 &&
      Number(actualExpectedPoints) <= 0.65 &&
      !!bestMoveIsTactical;
  }

  function expectedPointsFromWdl(wdl, ratingDiff = 0) {
    if (!wdl) return null;
    const win = Number(Array.isArray(wdl) ? wdl[0] : wdl.win);
    const draw = Number(Array.isArray(wdl) ? wdl[1] : wdl.draw);
    const loss = Number(Array.isArray(wdl) ? wdl[2] : wdl.loss);
    const total = win + draw + loss;
    if (![win, draw, loss].every(Number.isFinite) || total <= 0) return null;

    const drawShare = draw / total;
    const decisiveShare = (win + loss) / total;
    if (decisiveShare <= 0) return 0.5;

    // Rating-adjusted approximation: preserve Stockfish's draw rate and adjust
    // the win/loss odds of decisive games by the two players' Elo difference.
    // Chess.com confirms that its Expected Points model uses player rating and
    // engine evaluation, but does not publish its conversion formula.
    const safeWin = Math.max(win, 0.5);
    const safeLoss = Math.max(loss, 0.5);
    const baseLogOdds = Math.log(safeWin / safeLoss);
    const eloDiff = clamp(Number(ratingDiff) || 0, -1200, 1200);
    const adjustedLogOdds = baseLogOdds + Math.log(10) * eloDiff / 400;
    const adjustedDecisiveWin = 1 / (1 + Math.exp(-adjustedLogOdds));

    return clamp(drawShare * 0.5 + decisiveShare * adjustedDecisiveWin, 0, 1);
  }

  function classifyMove(move, analysis, isBook) {
    const loss = clamp(Number(analysis.expectedPointsLoss) || 0, 0, 1);
    const played = uciFromMove(move);
    const isBest = !!analysis.bestmove && played === analysis.bestmove;

    if (move.san && move.san.endsWith("#")) return { badge: "checkmate", expectedPointsLoss: loss, isBest };
    if (isBook) return { badge: "book", expectedPointsLoss: loss, isBest };
    if (analysis.brilliant) return { badge: "brilliant", expectedPointsLoss: loss, isBest };
    if (analysis.great) return { badge: "great", expectedPointsLoss: loss, isBest };
    if (analysis.missed) return { badge: "miss", expectedPointsLoss: loss, isBest, missedWin: true };
    if (analysis.tricky) return { badge: "tricky", expectedPointsLoss: loss, isBest };

    // Expected-points limits from Classification V2. Tiny WDL rounding noise is
    // treated as zero; all other boundaries are the public 0.02/0.05/0.10/0.20.
    if (loss <= 0.0005 && isBest) return { badge: "best", expectedPointsLoss: loss, isBest };
    if (loss <= 0.02) return { badge: "excellent", expectedPointsLoss: loss, isBest };
    if (loss <= 0.05) return { badge: "good", expectedPointsLoss: loss, isBest };
    if (loss <= 0.10) return { badge: "inaccuracy", expectedPointsLoss: loss, isBest };
    if (loss <= 0.20) return { badge: "mistake", expectedPointsLoss: loss, isBest };
    return { badge: "blunder", expectedPointsLoss: loss, isBest, missedWin: analysis.winBefore >= 90 && analysis.winAfter <= 50 };
  }

  function reportForColor(rows, color) {
    const selected = rows.filter(row => row.color === color);
    const overall = gameAccuracy(rows, color);
    const phases = {};
    ["opening", "middlegame", "endgame"].forEach(phase => {
      // Lichess recomputes gameAccuracy on each phase's own chronological slice.
      phases[phase] = gameAccuracy(rows.filter(row => row.phase === phase), color);
    });
    const counts = {
      brilliant: 0, great: 0, tricky: 0, book: 0, best: 0, excellent: 0,
      good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0, checkmate: 0
    };
    selected.forEach(row => { if (counts[row.badge] !== undefined) counts[row.badge]++; });
    const critical = selected
      .filter(row => ["inaccuracy", "mistake", "miss", "blunder"].includes(row.badge))
      .sort((a, b) => (b.expectedPointsLoss || 0) - (a.expectedPointsLoss || 0))
      .slice(0, 5)
      .map(row => ({
        ply: row.ply,
        move: row.san,
        phase: row.phase,
        loss: Math.round((Number(row.expectedPointsLoss) || 0) * 1000) / 1000,
        winLoss: round1(row.winLoss || 0),
        bestSan: row.bestSan || "",
        bestVariation: row.bestVariation || [],
        tactical: !!row.tactical,
        tacticalMotifs: row.tacticalMotifs || [],
        badge: row.badge,
        explanation: row.explanation || ""
      }));
    const averageCpl = selected.length
      ? round1(selected.reduce((sum, row) => sum + (Number(row.cpl) || 0), 0) / selected.length)
      : null;
    const missedTactics = selected.filter(row => row.badge === "miss" || (row.tactical && row.winLoss >= 3)).length;
    const timedMoves = selected.filter(row => Number.isFinite(row.clockSpentSeconds));
    const averageTimeSpent = timedMoves.length
      ? round1(timedMoves.reduce((sum, row) => sum + row.clockSpentSeconds, 0) / timedMoves.length)
      : null;
    const weakestPhase = Object.entries(phases)
      .filter(([, value]) => value && value.moves >= 2)
      .sort((a, b) => a[1].accuracy - b[1].accuracy)[0];
    const weakness = critical.length
      ? critical.length + " jugadas críticas detectadas. La mayor pérdida fue en " + critical[0].phase +
        ", con " + critical[0].loss.toFixed(2) + " puntos esperados (PE)."
      : "No se detectaron pérdidas importantes de probabilidad de victoria en las jugadas analizadas.";
    const phaseNames = { opening: "la apertura", middlegame: "el medio juego", endgame: "el final" };
    const plan = weakestPhase
      ? "Tu fase más débil fue " + phaseNames[weakestPhase[0]] + " (" + weakestPhase[1].accuracy +
        "%). Revisa las jugadas marcadas y compara tu elección con la variante del motor."
      : "Analiza partidas adicionales para detectar patrones de mejora consistentes.";
    return {
      accuracy: overall ? overall.accuracy : null,
      volatilityMean: overall ? overall.volatilityMean : null,
      harmonicMean: overall ? overall.harmonicMean : null,
      moveCount: selected.length,
      averageCpl,
      missedTactics,
      averageTimeSpent,
      timeTrackedMoves: timedMoves.length,
      counts,
      phases,
      weakness,
      plan,
      critical,
      recLessonId: weakestPhase && weakestPhase[0] === "endgame" ? "end_opposition" : "op_london",
      recCat: weakestPhase && weakestPhase[0] === "endgame" ? "endgames" : "openings"
    };
  }

  function summarize(rows, game) {
    return {
      version: 5,
      method: "Lichess-style Win% accuracy + rating-adjusted Stockfish WDL expected-points approximation",
      engine: "Stockfish (UCI)",
      opening: detectOpening(game),
      bookPlyCount: openingBookPlyCount(game),
      analyzedMoves: rows.length,
      w: reportForColor(rows, "w"),
      b: reportForColor(rows, "b"),
      moves: rows
    };
  }

  global.ChessDBAnalysis = Object.freeze({
    winPercent,
    expectedPointsFromWdl,
    moveAccuracy,
    gameAccuracy,
    phaseOfFen,
    detectOpening,
    openingBookPlyCount,
    uciFromMove,
    classifyMove,
    isBrilliantCandidate,
    isGreatCandidate,
    isTrickyCandidate,
    isMissCandidate,
    summarize,
    standardDeviation
  });
})(window);