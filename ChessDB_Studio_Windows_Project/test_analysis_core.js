"use strict";
const assert = require("node:assert/strict");
global.window = global;
require("./analysis_core.js");
const A = global.ChessDBAnalysis;

assert.equal(Math.round(A.winPercent(0) * 10) / 10, 50);
assert.ok(A.winPercent(300) > 75);
assert.ok(A.winPercent(-300) < 25);
assert.equal(A.moveAccuracy(50, 50), 100);
assert.ok(A.moveAccuracy(70, 40) < A.moveAccuracy(55, 50));

const perfectRows = [
  { color: "w", winBefore: 50, winAfter: 50, accuracy: 100, phase: "opening" },
  { color: "b", winBefore: 50, winAfter: 50, accuracy: 100, phase: "opening" },
  { color: "w", winBefore: 50, winAfter: 50, accuracy: 100, phase: "middlegame" },
  { color: "b", winBefore: 50, winAfter: 50, accuracy: 100, phase: "endgame" }
];
assert.equal(A.gameAccuracy(perfectRows, "w").accuracy, 100);
assert.equal(A.gameAccuracy(perfectRows, "b").accuracy, 100);
assert.equal(A.gameAccuracy(perfectRows, "w").moves, 2);

const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const endFen = "8/8/8/8/8/2k5/4K3/8 w - - 0 1";
assert.equal(A.phaseOfFen(startFen, 0), "opening");
assert.equal(A.phaseOfFen(endFen, 90), "endgame");

const italian = { opening: "Apertura personalizada", eco: "—", moves: ["e4","e5","Nf3","Nc6","Bc4"].map(san => ({san})) };
assert.equal(A.detectOpening(italian).name, "Partida italiana");
assert.equal(A.openingBookPlyCount(italian), 5);

const uci = A.uciFromMove({fromR:6,fromC:4,toR:4,toC:4});
assert.equal(uci, "e2e4");

const categories = A.classifyMove({san:"e4",fromR:6,fromC:4,toR:4,toC:4},{accuracy:100,winLoss:0,bestmove:"e2e4"},false);
assert.equal(categories.badge, "best");

console.log("analysis_core: all tests passed");