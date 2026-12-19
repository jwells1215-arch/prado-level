/* node prado_hub/phone_level/test_level_core.js
   Checks the phone's level maths against the dash's own test figures (firmware/esp32p4_bringup/sim/level_test.c). */
'use strict';
var L = require('./level-core.js');
var fails = 0, n = 0;
function check(ok, msg) { n++; if (!ok) { fails++; console.log('FAIL ' + msg); } }
function near(a, b, e) { return Math.abs(a - b) <= e; }
var D = Math.PI / 180;

/* lifts: the dash's worked examples */
var r = L.lifts(1.0, 0.8, 2675, 1505, 1510);
check(r.lift.join() === '70,45,20,0', 'worked example ' + r.lift + ' (want 70,45,20,0)');
check(r.lowest === L.RR, 'lowest is rear right');
r = L.lifts(-1.0, 0, 2675, 1505, 1510);
check(r.lift[L.RL] === 45 && r.lift[L.RR] === 45 && r.lift[L.FL] === 0 && r.lift[L.FR] === 0, 'nose up ' + r.lift);
r = L.lifts(0, -0.5, 2675, 1505, 1510);
check(r.lift[L.FR] === 15 && r.lift[L.RR] === 15 && r.lift[L.FL] === 0 && r.lift[L.RL] === 0, 'right down ' + r.lift);
r = L.lifts(0, 0, 2675, 1505, 1510);
check(r.lift.join() === '0,0,0,0', 'level gives no lifts');

/* angles: nose down 2, right side down 3 (roll -3) */
var a = L.angles([-Math.sin(2 * D), -Math.cos(2 * D) * Math.sin(-3 * D), Math.cos(2 * D) * Math.cos(-3 * D)]);
check(near(a.pitch, 2, 0.001) && near(a.roll, -3, 0.001), 'angles ' + a.pitch + ' ' + a.roll);

/* advice words (the dash uses a bullet, the phone a middle dot) */
var boards = { name: 'TRED boards', kind: 'board', h: [60, 100, 0] };
check(L.advice(boards, 50, false).text === '1 board · then creep', 'board');
check(L.advice(boards, 80, false).code === 'pair', 'pair');
check(L.advice(boards, 120, false).text === 'more than a pair (100)', 'too much');
check(L.advice(boards, 0, true).code === 'lowest', 'lowest');
var steps = { name: 'Blocks', kind: 'steps', h: [30, 60, 90] };
check(L.advice(steps, 45, false).text === 'about 1.5 steps', 'steps 1.5');
check(L.advice(steps, 60, false).text === '2 steps', 'steps 2');
check(L.advice(steps, 100, false).code === 'toomuch', 'steps too much');
check(L.advice({ kind: 'steps', h: [0, 0, 0] }, 40, false).text === 'max lift not measured', 'unmeasured');
check(L.advice(null, 40, false).text === 'raise 40 mm', 'none');

/* mounts: a phone lying flat, top to the front, nose down 2 and left side down 1.
   Gravity reaction in body frame (x fwd, y left, z up): */
function reaction(p, rl) { return [-Math.sin(p * D), -Math.cos(p * D) * Math.sin(rl * D), Math.cos(p * D) * Math.cos(rl * D)]; }
var b = reaction(2, 1);
/* flat, top to front: phone y = body x, phone x = -body y (right), phone z = body z */
var phone = [-b[1], b[0], b[2]];
[1, -1].forEach(function (sign) {   /* both sign conventions (iPhone and Android) give the same answer */
  var s = L.toBody(phone.map(function (v) { return v * sign * 9.81; }), 'flat_top_front');
  var an = L.angles(s);
  check(near(an.pitch, 2, 0.001) && near(an.roll, 1, 0.001), 'flat top front sign ' + sign + ': ' + an.pitch.toFixed(3) + ' ' + an.roll.toFixed(3));
});
/* flat, top to the rear: phone y = -body x, phone x = body y */
var an2 = L.angles(L.toBody([b[1], -b[0], b[2]], 'flat_top_rear'));
check(near(an2.pitch, 2, 0.001) && near(an2.roll, 1, 0.001), 'flat top rear ' + an2.pitch + ' ' + an2.roll);
/* upright facing you: phone y = body z (up), phone z = -body x (screen faces the rear), phone x = -body y */
var an3 = L.angles(L.toBody([-b[1], b[2], -b[0]], 'upright_facing_you'));
check(near(an3.pitch, 2, 0.001) && near(an3.roll, 1, 0.001), 'upright ' + an3.pitch + ' ' + an3.roll);
/* a phone on its side when the setting says flat: no answer rather than a wrong one */
check(L.toBody([9.81, 0, 0], 'flat_top_front') === null, 'wrong mount gives null');

/* calibration */
var c = L.correct({ valid: true, offPitch: 0.4, offRoll: -0.2 }, 1.0, 0.3);
check(near(c.pitch, 0.6, 1e-9) && near(c.roll, 0.5, 1e-9), 'camp level offset');
var t = L.turnaround(1.2, 0.4, -0.6, 0.0);
check(near(t.offPitch, 0.3, 1e-9) && near(t.slopePitch, 0.9, 1e-9), 'turn-around');

/* any angle: a phone leaning at an odd angle in a mount. Rotate the phone by an arbitrary rotation, capture up
   with the car level, then tilt the car nose down 2 and left down 1. */
function rot(ax, deg) { var c = Math.cos(deg * D), s = Math.sin(deg * D);
  if (ax === 'x') return [[1,0,0],[0,c,-s],[0,s,c]]; if (ax === 'y') return [[c,0,s],[0,1,0],[-s,0,c]]; return [[c,-s,0],[s,c,0],[0,0,1]]; }
function mul(A, B) { return A.map(function (r) { return [0,1,2].map(function (j) { return r[0]*B[0][j] + r[1]*B[1][j] + r[2]*B[2][j]; }); }); }
function mv(A, v) { return A.map(function (r) { return r[0]*v[0] + r[1]*v[1] + r[2]*v[2]; }); }
function T(A) { return [0,1,2].map(function (i) { return [A[0][i], A[1][i], A[2][i]]; }); }
/* phone axes in the body frame: start "top to the front, screen up" (phone x = body right = -y, phone y = body x,
   phone z = body z), then lean it 35 degrees back and 20 degrees to the side, and twist it 3 degrees. */
var P0 = [[0,1,0],[-1,0,0],[0,0,1]];               /* columns: phone x, y, z in body coords */
var M = mul(mul(mul(rot('z', 3), rot('y', 20)), rot('x', 35)), T(T(P0)));
function phoneReading(p, r) { return mv(T(M), reaction(p, r)); }   /* body vector into phone coords */
var up0 = L.unit(phoneReading(0, 0));
var bA = L.bodyAny(L.unit(phoneReading(2, 1)), up0, 'top');
var aA = L.angles(bA);
check(near(aA.pitch, 2, 0.15) && near(aA.roll, 1, 0.15), 'any angle (3 degree twist allowed for) ' + aA.pitch.toFixed(3) + ' ' + aA.roll.toFixed(3));
var M2 = mul(mul(rot('y', 20), rot('x', 35)), T(T(P0)));
var up2 = L.unit(mv(T(M2), reaction(0, 0)));
var a2 = L.angles(L.bodyAny(L.unit(mv(T(M2), reaction(2, 1))), up2, 'top'));
check(near(a2.pitch, 2, 0.001) && near(a2.roll, 1, 0.001), 'any angle exact ' + a2.pitch.toFixed(4) + ' ' + a2.roll.toFixed(4));
check(L.bodyAny([0, 0, 1], [0, 0, 1], 'screen') === null, 'edge straight up gives null');
/* orientation up: flat = screen up, upright = top up */
var u = L.upFromOrientation(0, 0); check(near(u[2], 1, 1e-9), 'orientation flat');
u = L.upFromOrientation(90, 0); check(near(u[1], 1, 1e-9), 'orientation upright');
u = L.upFromOrientation(0, 30); check(near(u[0], -0.5, 1e-9) && near(u[2], Math.cos(30 * D), 1e-9), 'orientation gamma');

/* automatic front edge */
check(L.autoEdge([0, 0.1, 0.99]) === 'top', 'flat phone: top edge to the front');
check(L.autoEdge([0, 0.95, 0.3]) === 'back', 'dash mount: back to the front');
check(L.snapUp([0.1, 0.9, -0.3]).join() === '0,1,0' && L.snapUp([0, 0.2, -0.97]).join() === '0,0,-1', 'snap up');
/* dash mount leaning back 15 degrees, automatic edge from the captured up: car nose down 2, left down 1 */
var M3 = mul(rot('y', -75), T(T(P0)));   /* top edge up, screen facing the back of the car, leaning back 15 */
var up3 = L.unit(mv(T(M3), reaction(0, 0)));
var a3 = L.angles(L.bodyAny(L.unit(mv(T(M3), reaction(2, 1))), up3, L.autoEdge(up3)));
check(L.autoEdge(up3) === 'back' && near(a3.pitch, 2, 0.001) && near(a3.roll, 1, 0.001), 'dash mount automatic ' + L.autoEdge(up3) + ' ' + a3.pitch.toFixed(3) + ' ' + a3.roll.toFixed(3));

console.log((n - fails) + '/' + n + ' checks passed');
process.exit(fails ? 1 : 0);
