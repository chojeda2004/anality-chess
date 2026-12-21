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

assert.equal(A.expectedPointsFromWdl({win:500,draw:300,loss:200,scale:1000}), 0.65);
assert.equal(A.expectedPointsFromWdl({win:500,draw:300,loss:200,scale:1000}, 0), 0.65);
assert.equal(A.expectedPointsFromWdl({win:0,draw:1000,loss:0,scale:1000}, 400), 0.5);
assert.ok(A.expectedPointsFromWdl({win:500,draw:300,loss:200}, 400) >
  A.expectedPointsFromWdl({win:500,draw:300,loss:200}, 0));
assert.ok(A.expectedPointsFromWdl({win:500,draw:300,loss:200}, -400) <
  A.expectedPointsFromWdl({win:500,draw:300,loss:200}, 0));
assert.ok(Math.abs(
  A.expectedPointsFromWdl({win:500,draw:300,loss:200}, 400) +
  A.expectedPointsFromWdl({win:500,draw:300,loss:200}, -400) - 1
) < 1e-10);
assert.equal(A.expectedPointsFromWdl(null), null);

const classify = loss => A.classifyMove(
  {san:"e4",fromR:6,fromC:4,toR:4,toC:4},
  {expectedPointsLoss:loss,bestmove:"e2e4"},
  false
);
assert.equal(classify(0).badge, "best");
assert.equal(classify(0.015).badge, "excellent");
assert.equal(classify(0.03).badge, "good");
assert.equal(classify(0.075).badge, "inaccuracy");
assert.equal(classify(0.15).badge, "mistake");
assert.equal(classify(0.25).badge, "blunder");
const zeroLossNonBest = A.classifyMove(
  {san:"e4",fromR:6,fromC:4,toR:4,toC:4},
  {expectedPointsLoss:0,bestmove:"d2d4"},
  false
);
assert.equal(zeroLossNonBest.badge, "excellent");

assert.equal(A.classifyMove(
  {san:"e4",fromR:6,fromC:4,toR:4,toC:4},
  {expectedPointsLoss:0.04,bestmove:"e2e4",tricky:true},
  false
).badge, "tricky");
assert.equal(A.classifyMove(
  {san:"e4",fromR:6,fromC:4,toR:4,toC:4},
  {expectedPointsLoss:0.25,bestmove:"e2e4",missed:true},
  false
).badge, "miss");


const timedReport = A.summarize([
  { ply: 1, color: "w", san: "e4", phase: "opening", winBefore: 50, winAfter: 50, accuracy: 100, cpl: 0, clockSpentSeconds: 7.5, badge: "best" },
  { ply: 2, color: "b", san: "e5", phase: "opening", winBefore: 50, winAfter: 50, accuracy: 100, cpl: 0, clockSpentSeconds: 9, badge: "best" }
], { opening: "Apertura personalizada", eco: "—", moves: [] });
assert.equal(timedReport.w.averageTimeSpent, 7.5);
assert.equal(timedReport.b.averageTimeSpent, 9);
assert.equal(timedReport.w.timeTrackedMoves, 1);


const brilliantSacrifice = A.classifyMove(
  { san: "Nc6", fromR: 3, fromC: 3, toR: 2, toC: 2 },
  { expectedPointsLoss: 0.005, bestmove: "d4c6", brilliant: true },
  false
);
assert.equal(brilliantSacrifice.badge, "brilliant");

assert.equal(A.isBrilliantCandidate({
  pieceValue: 3, exposed: true, nearBest: true,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.57
}), true);
assert.equal(A.isBrilliantCandidate({
  isBook: true, pieceValue: 3, exposed: true, nearBest: true,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.57
}), false);
assert.equal(A.isBrilliantCandidate({
  pieceValue: 3, exposed: false, nearBest: true,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.57
}), false);
assert.equal(A.isBrilliantCandidate({
  pieceValue: 3, exposed: true, nearBest: false,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.57
}), false);
assert.equal(A.isBrilliantCandidate({
  pieceValue: 3, exposed: true, nearBest: true,
  expectedPointsBefore: 0.98, expectedPointsAfter: 0.99
}), false);
assert.equal(A.isBrilliantCandidate({
  pieceValue: 3, exposed: true, nearBest: true,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.30
}), false);
assert.equal(A.isBrilliantCandidate({
  pieceValue: 1, exposed: true, nearBest: true,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.57
}), false);
assert.equal(A.isBrilliantCandidate({
  pieceValue: 3, exposed: true, nearBest: true,
  expectedPointsBefore: 0.58, expectedPointsAfter: 0.57, isCheckmate: true
}), false);

assert.equal(A.isGreatCandidate({
  isBest: true, expectedPointsLoss: 0.01, bestLineGap: 0.12
}), true);
assert.equal(A.isGreatCandidate({
  isBest: true, expectedPointsLoss: 0.03, bestLineGap: 0.12
}), false);
assert.equal(A.isGreatCandidate({
  isBest: true, expectedPointsLoss: 0.01, bestLineGap: 0.02
}), false);
assert.equal(A.isTrickyCandidate({
  expectedPointsLoss: 0.05, tacticalThreat: true
}), true);
assert.equal(A.isTrickyCandidate({
  expectedPointsLoss: 0.05, tacticalThreat: true, isCapture: true
}), false);
assert.equal(A.isTrickyCandidate({
  expectedPointsLoss: 0.05, tacticalThreat: true, bestMoveHasSameThreat: true
}), false);
assert.equal(A.isTrickyCandidate({
  expectedPointsLoss: 0.15, tacticalThreat: true
}), false);
assert.equal(A.isMissCandidate({
  previousOpponentLoss: 0.08, bestExpectedPoints: 0.82,
  actualExpectedPoints: 0.52, bestMoveIsTactical: true
}), true);
assert.equal(A.isMissCandidate({
  previousOpponentLoss: 0.01, bestExpectedPoints: 0.82,
  actualExpectedPoints: 0.52, bestMoveIsTactical: true
}), false);

const bookMoveCannotBeBrilliant = A.classifyMove(
  { san: "Nc6", fromR: 3, fromC: 3, toR: 2, toC: 2 },
  { accuracy: 100, winLoss: 0, winBefore: 50, winAfter: 50, bestmove: "d4c6", brilliant: true },
  true
);
assert.equal(bookMoveCannotBeBrilliant.badge, "book");

const phaseRows = [
  { color: "w", winBefore: 50, winAfter: 51, accuracy: 99, phase: "opening" },
  { color: "b", winBefore: 51, winAfter: 49, accuracy: 97, phase: "opening" },
  { color: "w", winBefore: 49, winAfter: 48, accuracy: 96, phase: "middlegame" },
  { color: "b", winBefore: 48, winAfter: 47, accuracy: 95, phase: "middlegame" },
  { color: "w", winBefore: 47, winAfter: 47, accuracy: 100, phase: "endgame" },
  { color: "b", winBefore: 47, winAfter: 46, accuracy: 94, phase: "endgame" }
];
const phaseReport = A.summarize(phaseRows, { opening: "Prueba", eco: "—", moves: [] });
assert.equal(phaseReport.w.phases.opening.moves, 1);
assert.equal(phaseReport.w.phases.middlegame.moves, 1);
assert.equal(phaseReport.w.phases.endgame.moves, 1);
assert.ok(phaseReport.w.phases.opening.accuracy >= 0 && phaseReport.w.phases.opening.accuracy <= 100);

console.log("analysis_core: all tests passed");