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
    /* Automatic (19 Dec 2026, the default): like "any angle", but the front is guessed (see autoEdge) and, before
       camp level is set, up is taken as the phone axis nearest to straight up. */
    auto: { any: true, auto: true, label: 'Automatic (recommended)' },
    flat_top_front: { up: [0, 0, 1], fwd: [0, 1, 0], label: 'Lying flat, screen up, top of the phone to the front' },
    flat_top_rear: { up: [0, 0, 1], fwd: [0, -1, 0], label: 'Lying flat, screen up, top of the phone to the back' },
    upright_facing_you: { up: [0, 1, 0], fwd: [0, 0, -1], label: 'Upright in a dash mount, screen facing you' },
    /* Any angle (19 Dec 2026): the phone's up is taken from the camp level capture, the front from the edge the
       person says points to the front of the car. */
    any: { any: true, label: 'Any angle (set up in its spot)' }
  };
  /* For "any angle": which part of the phone points most towards the front of the car. */
  var FRONT_EDGES = {
    top: { v: [0, 1, 0], label: 'Top edge' }, bottom: { v: [0, -1, 0], label: 'Bottom edge' },
    left: { v: [-1, 0, 0], label: 'Left edge' }, right: { v: [1, 0, 0], label: 'Right edge' },
    back: { v: [0, 0, -1], label: 'Back (camera side)' }, screen: { v: [0, 0, 1], label: 'Screen' }
  };

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  /* Phone reading (accelerationIncludingGravity, any units) to the body frame, scaled so the up axis reads
     positive at rest. Phones disagree on the sign (iPhone Safari has long reported the opposite of Android), so
     the sign is taken from the up axis itself. Returns null when the reading does not match the mount (the up axis
     is not the strongest, so the phone is not sitting the way the setting says) or is not about 1 g. */
  function toBody(a, mountKey) {
    var m = MOUNTS[mountKey] || MOUNTS.flat_top_front;
    if (m.any) return null;
    var g = Math.sqrt(dot(a, a));
    if (!(g > 0)) return null;
    var u = dot(a, m.up);
    if (Math.abs(u) < 0.7 * g) return null;   /* more than about 45 degrees off the mount */
    var s = u < 0 ? -1 : 1;
    var n = [a[0] * s / g, a[1] * s / g, a[2] * s / g];
    var ey = cross(m.up, m.fwd);
    return [dot(n, m.fwd), dot(n, ey), dot(n, m.up)];
  }

  /* The earth's up in the phone's frame from DeviceOrientation beta and gamma (degrees). The W3C orientation
     angles mean the same on every phone, unlike the sign of accelerationIncludingGravity, so this is used to tell
     which way round the accelerometer reports. */
  function upFromOrientation(beta, gamma) {
    var b = beta * D2R, g = gamma * D2R;
    return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
  }

  /* Any angle: n = the phone's reading as a unit vector pointing UP (the 1 g reaction), up = the same captured with
     the car at camp level, edge = FRONT_EDGES key. Front = that edge laid flat (its part along up removed).
     Returns the body-frame reading, or null when the edge points too nearly up or down to give a front, or the
     reading is more than about 45 degrees from the captured up (the phone has moved in its spot). */
  function bodyAny(n, up, edgeKey) {
    var e = (FRONT_EDGES[edgeKey] || FRONT_EDGES.top).v;
    var k = dot(e, up);
    var f = [e[0] - k * up[0], e[1] - k * up[1], e[2] - k * up[2]];
    var fl = Math.sqrt(dot(f, f));
    if (fl < 0.5) return null;   /* that edge is within 30 degrees of straight up or down */
    f = [f[0] / fl, f[1] / fl, f[2] / fl];
    if (dot(n, up) < 0.7) return null;
    var left = cross(up, f);
    return [dot(n, f), dot(n, left), dot(n, up)];
  }
  /* Automatic front: a phone lying mostly flat has its top edge to the front; a phone standing mostly upright
     (a dash mount) faces the people, so its back (camera side) is to the front. up = the phone's up as a unit vector. */
  function autoEdge(up) { return Math.abs(up[2]) >= 0.7 ? 'top' : 'back'; }
  /* Before camp level: the phone axis nearest to up, as a unit vector (n is the reading, pointing up). */
  function snapUp(n) {
    var i = 0;
    for (var j = 1; j < 3; j++) if (Math.abs(n[j]) > Math.abs(n[i])) i = j;
    var u = [0, 0, 0]; u[i] = n[i] < 0 ? -1 : 1;
    return u;
  }
  function unit(a) { var l = Math.sqrt(dot(a, a)); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : null; }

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

  /* Several levellers carried at once (phone only, 19 Dec 2026). levs: [{name, kind 'board'|'ramp'|'steps',
     h:[one, pair or step 2, step 3], len (ramp length in mm, 0 = not measured), qty, main (true = use this
     first)}]. Picks one option per wheel that needs lift, never using more pieces than carried: most wheels
     covered first, then the fewest pieces of the extras (when one is set as main), then the snuggest fit (least
     spare height), then the fewest pieces. Returns one {code, text, item, extra} per wheel. */
  function stepsText(h0, lift) {
    var halves = Math.round(2 * lift / h0);
    if (halves < 1) return 'under half a step';
    if (halves % 2 === 0) return (halves / 2) + ' step' + (halves === 2 ? '' : 's');
    return 'about ' + (halves / 2).toFixed(1) + ' steps';
  }
  function levOptions(levs) {
    var opts = [];
    (levs || []).forEach(function (lv, n) {
      var h = lv.h || [0, 0, 0], qty = lv.qty || 1;
      if (!(h[0] > 0)) return;
      if (lv.kind === 'board') {
        opts.push({ item: n, uses: 1, max: h[0], text: function () { return lv.name + ' · 1 board'; } });
        if (h[1] > 0 && qty >= 2) opts.push({ item: n, uses: 2, max: h[1], text: function () { return lv.name + ' · pair'; } });
      } else if (lv.kind === 'ramp') {
        opts.push({ item: n, uses: 1, max: h[0], text: function (lift) {
          if (lv.len > 0) return lv.name + ' · about ' + Math.round(Math.min(1, lift / h[0]) * lv.len / 10) * 10 + ' mm up';
          return lv.name + ' · creep up';
        } });
      } else if (lv.kind === 'steps') {
        opts.push({ item: n, uses: 1, max: maxLift(lv), text: function (lift) { return lv.name + ' · ' + stepsText(h[0], lift); } });
      }
    });
    return opts;
  }
  function planLevs(levs, lift, lowest) {
    var out = lift.map(function (mm, i) {
      return i === lowest ? { code: 'lowest', text: 'lowest · leave it' } : mm <= 0 ? { code: 'none', text: 'nothing to raise' } : null;
    });
    var need = [];
    lift.forEach(function (mm, i) { if (!out[i]) need.push(i); });
    if (!need.length) return out;
    var carried = (levs || []).filter(function (lv) { return lv && (lv.qty || 1) > 0; });
    if (!carried.length) { need.forEach(function (i) { out[i] = { code: 'mm', text: 'raise ' + lift[i] + ' mm' }; }); return out; }
    var opts = levOptions(levs);
    if (!opts.length) { need.forEach(function (i) { out[i] = { code: 'mm', text: 'raise ' + lift[i] + ' mm · lift not set' }; }); return out; }
    var hasMain = levs.some(function (lv) { return lv && lv.main; });
    var best = null, pick = [], used = {};
    function better(a, b) {
      if (a.covered !== b.covered) return a.covered > b.covered;
      if (a.extras !== b.extras) return a.extras < b.extras;
      if (a.extraMm !== b.extraMm) return a.extraMm < b.extraMm;   /* extras on the smaller lifts, the main one on the big ones */
      if (a.spare !== b.spare) return a.spare < b.spare;
      return a.pieces < b.pieces;
    }
    (function walk(k, covered, spare, pieces, extras, extraMm) {
      if (k === need.length) {
        var cand = { covered: covered, spare: spare, pieces: pieces, extras: extras, extraMm: extraMm, pick: pick.slice() };
        if (!best || better(cand, best)) best = cand;
        return;
      }
      var mm = lift[need[k]];
      opts.forEach(function (o) {
        var lv = levs[o.item];
        if (o.max + 2 < mm || (used[o.item] || 0) + o.uses > (lv.qty || 1)) return;
        used[o.item] = (used[o.item] || 0) + o.uses; pick.push(o);
        var isExtra = hasMain && !lv.main;
        walk(k + 1, covered + 1, spare + Math.max(0, o.max - mm), pieces + o.uses, extras + (isExtra ? o.uses : 0), extraMm + (isExtra ? mm : 0));
        pick.pop(); used[o.item] -= o.uses;
      });
      pick.push(null); walk(k + 1, covered, spare, pieces, extras, extraMm); pick.pop();
    })(0, 0, 0, 0, 0, 0);
    var top = Math.max.apply(null, opts.map(function (o) { return o.max; }));
    need.forEach(function (i, k) {
      var o = best.pick[k];
      if (o) out[i] = { code: 'lev', text: o.text(lift[i]), item: o.item, extra: hasMain && !levs[o.item].main };
      else if (lift[i] > top + 2) out[i] = { code: 'toomuch', text: 'more than you carry (' + top + ')' };
      else out[i] = { code: 'short', text: 'none left for this wheel' };
    });
    return out;
  }

  function pitchWords(p) { return Math.abs(p) < 0.05 ? 'level' : p > 0 ? 'nose down' : 'nose up'; }
  function rollWords(r) { return Math.abs(r) < 0.05 ? 'level' : r > 0 ? 'left side down' : 'right side down'; }

  var api = {
    FL: FL, FR: FR, RL: RL, RR: RR, MOUNTS: MOUNTS, FRONT_EDGES: FRONT_EDGES,
    upFromOrientation: upFromOrientation, bodyAny: bodyAny, unit: unit, dot: dot, autoEdge: autoEdge, snapUp: snapUp,
    toBody: toBody, angles: angles, correct: correct, turnaround: turnaround, round5: round5,
    lifts: lifts, maxLift: maxLift, advice: advice, planLevs: planLevs, pitchWords: pitchWords, rollWords: rollWords,
    WHEEL_NAMES: ['FRONT LEFT', 'FRONT RIGHT', 'REAR LEFT', 'REAR RIGHT']
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LevelCore = api;
})(this);
