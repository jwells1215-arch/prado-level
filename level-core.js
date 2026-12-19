/* Camp levelling maths for the phone page: a straight port of the dash's
   firmware/esp32p4_bringup/main/level_core.c (docs/P4_LEVEL_DESIGN.md, docs/LEVELLING_PARTS.md sections 5 to 8).
   Keep the two in step: test_level_core.js checks this file against the dash's own test figures (sim/level_test.c).

   Conventions (same as the dash):
     pitch: degrees, NOSE DOWN positive.   roll: degrees, LEFT SIDE DOWN positive (left = passenger side).
     Wheels in the order FL, FR, RL, RR.   Lengths in mm.
   Read-only: levelling is advice on a screen. It never controls anything. */
(function (root) {
  'use strict';
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var FL = 0, FR = 1, RL = 2, RR = 3;

  /* How the phone sits in the car. The phone's axes (W3C DeviceMotion): x to the right of the screen,
     y to the top of the screen, z out of the screen. Each mount names the phone axis that points UP and the one
     that points to the FRONT of the car; left = up x front (right-handed: x forward, y left, z up). */
  var MOUNTS = {
    flat_top_front: { up: [0, 0, 1], fwd: [0, 1, 0], label: 'Lying flat, screen up, top of the phone to the front' },
    flat_top_rear: { up: [0, 0, 1], fwd: [0, -1, 0], label: 'Lying flat, screen up, top of the phone to the back' },
    upright_facing_you: { up: [0, 1, 0], fwd: [0, 0, -1], label: 'Upright in a dash mount, screen facing you' }
  };

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  /* Phone reading (accelerationIncludingGravity, any units) to the body frame, scaled so the up axis reads
     positive at rest. Phones disagree on the sign (iPhone Safari has long reported the opposite of Android), so
     the sign is taken from the up axis itself. Returns null when the reading does not match the mount (the up axis
     is not the strongest, so the phone is not sitting the way the setting says) or is not about 1 g. */
  function toBody(a, mountKey) {
    var m = MOUNTS[mountKey] || MOUNTS.flat_top_front;
    var g = Math.sqrt(dot(a, a));
    if (!(g > 0)) return null;
    var u = dot(a, m.up);
    if (Math.abs(u) < 0.7 * g) return null;   /* more than about 45 degrees off the mount */
    var s = u < 0 ? -1 : 1;
    var n = [a[0] * s / g, a[1] * s / g, a[2] * s / g];
    var ey = cross(m.up, m.fwd);
    return [dot(n, m.fwd), dot(n, ey), dot(n, m.up)];
  }

  /* Body-frame reading (it reads +1 g up at rest) to pitch and roll in degrees. */
  function angles(b) {
    return {
      pitch: Math.atan2(-b[0], Math.sqrt(b[1] * b[1] + b[2] * b[2])) * R2D,
      roll: Math.atan2(-b[1], b[2]) * R2D
    };
  }

  /* Calibration: camp level. off = the angles read when the car sat where you call level. */
  function correct(cal, p, r) {
    if (cal && cal.valid) return { pitch: p - cal.offPitch, roll: r - cal.offRoll };
    return { pitch: p, roll: r };
  }

  /* Turn-around: offset = mean of the two positions, ground slope = half the difference. */
  function turnaround(p1, r1, p2, r2) {
    return { offPitch: (p1 + p2) / 2, offRoll: (r1 + r2) / 2, slopePitch: (p1 - p2) / 2, slopeRoll: (r1 - r2) / 2 };
  }

  function round5(mm) { return mm > 0 ? 5 * Math.round(mm / 5) : 0; }

  /* Per-wheel lift: the front needs L tan(pitch) more than the rear, the left needs T tan(roll) more than the
     right, then the lowest-need wheel is 0. raw: unrounded mm; lift: rounded to the nearest 5 mm. */
  function lifts(pitch, roll, wheelbase, trackF, trackR) {
    var front = wheelbase * Math.tan(pitch * D2R);
    var lf = trackF * Math.tan(roll * D2R), lr = trackR * Math.tan(roll * D2R);
    var h = [front + lf, front, lr, 0];
    var lo = Math.min(h[0], h[1], h[2], h[3]);
    var raw = h.map(function (v) { return v - lo; });
    var lowest = 0;
    for (var i = 1; i < 4; i++) if (raw[i] < raw[lowest]) lowest = i;
    return { raw: raw, lift: raw.map(round5), lowest: lowest };
  }

  /* Leveller kinds: 'none' (mm only), 'steps' (h = step 1, 2, 3 heights, cumulative), 'board' (h = one board,
     nested pair), 'ramp' (h[0] = max lift). 0 = not measured. */
  function maxLift(lv) {
    if (!lv) return 0;
    var h = lv.h || [0, 0, 0];
    if (lv.kind === 'steps') return h[2] || h[1] || h[0] || 0;
    if (lv.kind === 'board') return h[1] || h[0] || 0;
    if (lv.kind === 'ramp') return h[0] || 0;
    return 0;
  }

  /* What a wheel tile says. code: lowest, none, mm, steps, board, pair, ramp, toomuch. */
  function advice(lv, lift, lowest) {
    if (lowest) return { code: 'lowest', text: 'lowest · leave it' };
    if (lift <= 0) return { code: 'none', text: 'nothing to raise' };
    var kind = lv ? lv.kind : 'none';
    if (kind === 'none' || !kind) return { code: 'mm', text: 'raise ' + lift + ' mm' };
    var h = lv.h || [0, 0, 0];
    if (!(h[0] > 0)) return { code: 'mm', text: 'max lift not measured' };
    if (kind === 'steps') {
      var max = maxLift(lv);
      if (lift > max + 2) return { code: 'toomuch', text: 'more than the top step (' + max + ')' };
      var halves = Math.round(2 * lift / h[0]);
      var t;
      if (halves < 1) t = 'under half a step';
      else if (halves % 2 === 0) t = (halves / 2) + ' step' + (halves === 2 ? '' : 's');
      else t = 'about ' + (halves / 2).toFixed(1) + ' steps';
      return { code: 'steps', text: t };
    }
    if (kind === 'board') {
      if (lift <= h[0]) return { code: 'board', text: '1 board · then creep' };
      if (h[1] > 0 && lift <= h[1]) return { code: 'pair', text: 'nested pair · creep' };
      if (h[1] > 0) return { code: 'toomuch', text: 'more than a pair (' + h[1] + ')' };
      return { code: 'toomuch', text: 'more than a board (' + h[0] + ')' };
    }
    if (lift <= h[0]) return { code: 'ramp', text: 'ramp · then creep' };
    return { code: 'toomuch', text: 'more than the ramp (' + h[0] + ')' };
  }

  function pitchWords(p) { return Math.abs(p) < 0.05 ? 'level' : p > 0 ? 'nose down' : 'nose up'; }
  function rollWords(r) { return Math.abs(r) < 0.05 ? 'level' : r > 0 ? 'left side down' : 'right side down'; }

  var api = {
    FL: FL, FR: FR, RL: RL, RR: RR, MOUNTS: MOUNTS,
    toBody: toBody, angles: angles, correct: correct, turnaround: turnaround, round5: round5,
    lifts: lifts, maxLift: maxLift, advice: advice, pitchWords: pitchWords, rollWords: rollWords,
    WHEEL_NAMES: ['FRONT LEFT', 'FRONT RIGHT', 'REAR LEFT', 'REAR RIGHT']
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LevelCore = api;
})(this);
