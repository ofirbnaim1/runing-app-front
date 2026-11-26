/* Hand-keyed warm-up drills. Each drill builds an ideal 33-point skeleton (MediaPipe layout, three.js axes:
   +X = person's left, +Y up, +Z forward) for time t; tempo comes from the source video. Mocap.buildClip
   then dresses the figure with it, so only the joints that the drill works actually move. */
(function (global) {
  var T3 = THREE, V = function (x, y, z) { return new T3.Vector3(x, y, z); };
  var TH = 0.443, SH = 0.445, UA = 0.278, FA = 0.283, HIPW = 0.082, SHW = 0.152, TORSO = 0.466, BASEY = 0.972, LEG = 0.888;  // the rig's own lengths, so hand and foot targets land exactly
  var TAU = Math.PI * 2;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function ease(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function ik(A, C, l1, l2, pole) {
    var AC = C.clone().sub(A), d = clamp(AC.length(), 0.05, l1 + l2 - 1e-4), dir = AC.normalize();
    var a = (l1 * l1 + d * d - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    return A.clone().add(dir.clone().multiplyScalar(a)).add(p.multiplyScalar(h));
  }
  function rotX(v, a) { return v.clone().applyAxisAngle(V(1, 0, 0), a); }
  // leg from hip by angles: hip flex a (forward +), knee flex k, abduction b (outward + for that side's sign)
  function legAngles(hip, a, k, side, ab) {
    ab = ab || 0;
    var th = V(side * Math.sin(ab), -Math.cos(a) * Math.cos(ab), Math.sin(a) * Math.cos(ab));
    var knee = hip.clone().add(th.multiplyScalar(TH)), b = a - k;
    var sh = V(side * Math.sin(ab), -Math.cos(b) * Math.cos(ab), Math.sin(b) * Math.cos(ab));
    return { knee: knee, ankle: knee.clone().add(sh.multiplyScalar(SH)), shinPitch: -b };
  }
  function foot(ankle, pitch) {
    return { toe: ankle.clone().add(rotX(V(0, -0.06, 0.14), pitch)), heel: ankle.clone().add(rotX(V(0, -0.07, -0.05), pitch)) };
  }
  function body(o) {
    var P = o.P || V(0, BASEY, 0), U = (o.U || V(0, 1, 0)).clone().normalize(), roll = o.roll || 0, yaw = o.yaw || 0;
    var Lh = V(Math.cos(roll), Math.sin(roll), 0);
    var Ls = V(Math.cos(yaw), 0, -Math.sin(yaw)); Ls.sub(U.clone().multiplyScalar(Ls.dot(U))).normalize();
    var midSh = P.clone().add(U.clone().multiplyScalar(TORSO));
    var hq = o.headQ || new T3.Quaternion();
    var neck = midSh.clone().add(U.clone().multiplyScalar(0.06));
    var headC = neck.clone().add(V(0, 0.13, 0.02).applyQuaternion(hq));
    return {
      P: P, U: U, Lh: Lh, lHip: P.clone().add(Lh.clone().multiplyScalar(HIPW)), rHip: P.clone().sub(Lh.clone().multiplyScalar(HIPW)),
      lSh: midSh.clone().add(Ls.clone().multiplyScalar(SHW)), rSh: midSh.clone().sub(Ls.clone().multiplyScalar(SHW)),
      lEar: headC.clone().add(V(0.075, 0, 0).applyQuaternion(hq)), rEar: headC.clone().add(V(-0.075, 0, 0).applyQuaternion(hq)),
      nose: headC.clone().add(V(0, -0.025, 0.095).applyQuaternion(hq))
    };
  }
  // arms: hanging, hands on hips, or given directions
  function armHang(S, side, fwd) { var e = S.clone().add(V(side * 0.06, -UA, (fwd || 0) * 0.5 + 0.01)); return { elbow: e, wrist: e.clone().add(V(side * 0.02, -FA, 0.05 + (fwd || 0))) }; }
  // hands on hips: the wrist sits on the side of the pelvis (it travels with the pelvis), elbow out and a bit back
  function armHips(S, b, side) {
    var w = b.P.clone().add(b.Lh.clone().multiplyScalar(side * 0.185)).add(b.U.clone().multiplyScalar(0.115)).add(V(0, 0, -0.025));
    return { elbow: ik(S, w, UA, FA, V(side, 0.1, -0.55)), wrist: w };
  }
  function armDir(S, d1, d2) { var e = S.clone().add(d1.clone().normalize().multiplyScalar(UA)); return { elbow: e, wrist: e.clone().add(d2.clone().normalize().multiplyScalar(FA)) }; }
  // running arm: the elbow stays near 90 degrees, the hand travels from beside the hip to chest height and slightly inward
  function runArm(b, sd, psi, out) {
    var e = 0.08 + 0.8 * psi;
    return armDir(sd > 0 ? b.lSh : b.rSh, V(sd * out, -Math.cos(psi), Math.sin(psi)), V(-sd * (0.1 + 0.2 * psi), Math.sin(e), Math.cos(e)));
  }
  function stand(b, side, opt) {
    opt = opt || {};
    var hip = side > 0 ? b.lHip : b.rHip;
    var ank = V(hip.x + side * (opt.wide || 0.01), (opt.ay != null ? opt.ay : BASEY - LEG), opt.az || 0);
    var knee = ik(hip, ank, TH, SH, V(side * 0.15, 0, 1));
    var f = foot(ank, opt.pitch || 0);
    return { knee: knee, ankle: ank, toe: f.toe, heel: f.heel };
  }
  function pack(b, L, R, AL, AR) {
    var P = [];
    for (var i = 0; i < 33; i++) P.push(b.nose);
    P[0] = b.nose; P[7] = b.lEar; P[8] = b.rEar; for (i = 1; i <= 6; i++) P[i] = b.nose; P[9] = P[10] = b.nose;
    P[11] = b.lSh; P[12] = b.rSh; P[13] = AL.elbow; P[14] = AR.elbow; P[15] = AL.wrist; P[16] = AR.wrist;
    P[17] = P[19] = P[21] = AL.wrist; P[18] = P[20] = P[22] = AR.wrist;
    P[23] = b.lHip; P[24] = b.rHip; P[25] = L.knee; P[26] = R.knee; P[27] = L.ankle; P[28] = R.ankle;
    P[29] = L.heel; P[30] = R.heel; P[31] = L.toe; P[32] = R.toe;
    return P.map(function (p) { return [p.x, p.y, p.z]; });
  }

  var D = {};
  // 1. head circles: chin down -> ear to right shoulder -> head back (less) -> ear to left shoulder; body still, hands on hips
  D.head = { T: 5.5, gen: function (t) {
    var f = TAU * t / this.T;
    var pitch = 0.1 + 0.42 * Math.cos(f), roll = 0.5 * Math.sin(f);
    var b = body({ headQ: new T3.Quaternion().setFromEuler(new T3.Euler(pitch, 0, roll, 'ZXY')) });
    return pack(b, stand(b, 1, { wide: 0.03 }), stand(b, -1, { wide: 0.03 }), armHips(b.lSh, b, 1), armHips(b.rSh, b, -1));
  } };
  // 2/3. arm circles: big full circles with straight arms, both arms together, slightly out from the body so they clear it;
  // forward = the hands go up behind, over the top and down in front (the top moves forward), backward = the reverse
  function arms(dirSign) { return { T: 2.4, gen: function (t) {
    var ph = -dirSign * TAU * 2 * t / this.T;   // angle from straight down toward the front; two circles per loop
    var lean = 0.02 * Math.sin(ph);
    var b = body({ U: V(0, 1, lean) });
    function arm(sd) { var d = V(sd * 0.3, -Math.cos(ph), Math.sin(ph)); return armDir(sd > 0 ? b.lSh : b.rSh, d, d.clone().add(V(0, 0.02, 0))); }
    return pack(b, stand(b, 1, { wide: 0.05 }), stand(b, -1, { wide: 0.05 }), arm(1), arm(-1));
  } }; }
  D.armf = arms(1); D.armb = arms(-1);
  // 4. hip circles: pelvis draws a circle, shoulders stay over the feet, feet planted, hands on hips
  D.hip = { T: 2.9, gen: function (t) {
    var f = TAU * t / this.T, rr = 0.09, dx = 1.25 * rr * Math.sin(f), dz = rr * Math.cos(f);
    var b = body({ P: V(dx, BASEY - 0.03, dz), U: V(-dx * 2.1, 1, -dz * 2.1), roll: -0.09 * Math.sin(f) });
    var aY = BASEY - LEG;
    return pack(b, legPlant(b, 1, aY, 0.15), legPlant(b, -1, aY, 0.15), armHips(b.lSh, b, 1), armHips(b.rSh, b, -1));
  } };
  function legPlant(b, side, aY, x) {
    var hip = side > 0 ? b.lHip : b.rHip, ank = V(side * x, aY, 0);
    var f = foot(ank, 0);
    return { knee: ik(hip, ank, TH, SH, V(side * 0.25, 0, 1)), ankle: ank, toe: f.toe, heel: f.heel };
  }
  // 5. ankle circles: stand on the left leg, right foot lifted forward, the foot draws circles; hands on hips
  D.ankle = { T: 1.7, gen: function (t) {
    var f = TAU * t / this.T;
    var b = body({ P: V(0.035, BASEY, 0), U: V(-0.02, 1, 0), roll: 0.03 });
    var L = stand(b, 1);
    var leg = legAngles(b.rHip, 0.78, 0.9, -1, 0.04);
    var f0 = V(0, -0.35, 1).normalize(), X = V(1, 0, 0), N = new T3.Vector3().crossVectors(f0, X).normalize();
    var dir = f0.clone().add(X.multiplyScalar(0.85 * Math.cos(f))).add(N.multiplyScalar(0.85 * Math.sin(f))).normalize();
    var R = { knee: leg.knee, ankle: leg.ankle, toe: leg.ankle.clone().add(dir.clone().multiplyScalar(0.14)), heel: leg.ankle.clone().sub(dir.multiplyScalar(0.05)) };
    return pack(b, L, R, armHips(b.lSh, b, 1), armHips(b.rSh, b, -1));
  } };
  // 6/7. leg swings side to side (right leg): out 40 degrees, across the body 30 degrees in front of the standing leg
  D.swing = { T: 1.8, gen: function (t) {
    var f = TAU * t / this.T, s = Math.sin(f), th = s > 0 ? 0.72 * s : 0.52 * s;
    var b = body({ P: V(0.04, BASEY, 0), U: V(0.16 * th, 1, 0), roll: -0.1 * th });
    var L = stand(b, 1);
    var dir = V(-Math.sin(th), -Math.cos(th), 0.28 * Math.max(0, -s) + 0.04).normalize();
    var ank = b.rHip.clone().add(dir.multiplyScalar(LEG));
    ank.y = Math.max(ank.y, L.ankle.y + 0.07);
    var knee = ik(b.rHip, ank, TH, SH, V(0, 0, 1)), ft = foot(ank, -0.15);
    var R = { knee: knee, ankle: ank, toe: ft.toe, heel: ft.heel };
    var AL = armDir(b.lSh, V(0.8, -0.6, 0.12), V(0.75, -0.45, 0.35)), AR = armDir(b.rSh, V(-0.8, -0.6, 0.12), V(-0.75, -0.45, 0.35));
    return pack(b, L, R, AL, AR);
  } };
  /* 6b. leg swings side to side, facing a pole (right leg): both hands on the pole in front at chest height, the body leans in a
     little, the swinging leg passes in front of the standing leg across the body and out to the side, hips stay square. */
  var POLE = { z: 0.5, y: 1.2 };
  D.swingSide = { T: 1.5, lift: function () { return 0; }, gen: function (t) {
    var s = Math.sin(TAU * t / this.T), th = s > 0 ? 0.78 * s : 0.62 * s;   // + = out to the right, - = across to the left
    var b = body({ P: V(0, BASEY, 0), U: V(0.07 * th, 1, 0.1), roll: -0.07 * th });
    var L = stand(b, 1);
    var dir = V(-Math.sin(th), -Math.cos(th), 0.3 * Math.max(0, -s) + 0.05).normalize();
    var ank = b.rHip.clone().add(dir.multiplyScalar(LEG * 0.985));
    ank.y = Math.max(ank.y, L.ankle.y + 0.08);
    var knee = ik(b.rHip, ank, TH, SH, V(0, 0.1, 1)), ft = foot(ank, 0.25);
    function hand(sd) {
      var S = sd > 0 ? b.lSh : b.rSh, w = V(sd * 0.075, POLE.y, POLE.z - 0.035);
      return { elbow: ik(S, w, UA, FA, V(sd, -0.9, -0.2)), wrist: w };
    }
    return pack(b, L, { knee: knee, ankle: ank, toe: ft.toe, heel: ft.heel }, hand(1), hand(-1));
  } };
  /* 6c. walking lunge with a torso turn: a long step forward, the back knee sinks toward the floor, the front shin stays near
     upright; at the bottom the chest and the straight arms turn toward the front leg and back, then the back leg comes through
     into the next lunge. One step = T/2, right leg in front first. The pelvis is the fixed point and the floor runs back under it
     (road() = how far the body has gone), slow in the lunge and fast while standing up, so the planted feet never slide. */
  D.lungeGo = (function () {
    var T = 4.4, S = 0.9, A = 0.62, G0 = 0.024;   // S = stride (the foot gap in the lunge), A = where the new front ball lands
    var gR = curve([[0, 0], [0.3, -0.16 * S], [0.52, -0.31 * S], [0.74, -0.15 * S]], 1);
    var yC = curve([[0, 0.77], [0.3, 0.6], [0.5, 0.59], [0.74, 0.9], [0.88, 0.93]], 1);
    var pB = curve([[0, 0.32], [0.24, 1.0], [0.52, 1.02], [0.62, 0.95], [0.66, 0.6]], 1);
    var tw = curve([[0, 0], [0.2, 0.05], [0.36, 1], [0.48, 1], [0.66, 0.05], [0.9, 0]], 1);
    function g(s) { return S * s + gR(s); }
    function onBall(hip, sd, z, p) {   // the ball of the foot on the floor at z, heel lifted by p
      var tv = rotX(V(0, -0.06, 0.14), p), ank = V(hip.x + sd * 0.012, G0 - tv.y, z - tv.z);
      var f = foot(ank, p);
      return { knee: ik(hip, ank, TH, SH, V(sd * 0.08, -0.25, 1)), ankle: ank, toe: f.toe, heel: f.heel };
    }
    function pose(t) {
      var w = 2 * t / T, k = Math.floor(w) % 2, s = w - Math.floor(w), front = k === 0 ? -1 : 1, gs = g(s);
      var P = V(0, yC(s), 0), yaw = 0.62 * front * tw(s);
      var b = body({ P: P, U: V(0, 1, 0.03), yaw: yaw });
      var fHip = front > 0 ? b.lHip : b.rHip, bHip = front > 0 ? b.rHip : b.lHip;
      var F = onBall(fHip, front, A - gs, s < 0.76 ? 0 : 0.32 * ease((s - 0.76) / 0.24)), B;
      if (s < 0.66) B = onBall(bHip, -front, A - S - gs, pB(s));
      else {   // the back leg swings through: ball from behind to the next landing, knee drives forward, toes up, then flat
        var x = (s - 0.66) / 0.34, e = ease(x), zg = A - S + 2 * S * e - gs;
        var p = 0.6 * (1 - ease(x / 0.45)) - 0.28 * Math.sin(Math.PI * x);
        var tv = rotX(V(0, -0.06, 0.14), p), toe = V(bHip.x - front * 0.012, G0 + 0.2 * Math.sin(Math.PI * Math.pow(x, 0.85)), zg);
        var ank = toe.clone().sub(tv), f = foot(ank, p);
        B = { knee: ik(bHip, ank, TH, SH, V(0, 0.1, 1)), ankle: ank, toe: f.toe, heel: f.heel };
      }
      // straight arms in front of the chest, hands together, turning with the chest
      var Ls = b.lSh.clone().sub(b.rSh).normalize(), fw = new T3.Vector3().crossVectors(Ls, b.U).normalize();
      var mid = b.lSh.clone().add(b.rSh).multiplyScalar(0.5).add(fw.multiplyScalar(0.47)).add(b.U.clone().multiplyScalar(-0.13));
      function hand(sd) { var S2 = sd > 0 ? b.lSh : b.rSh, wr = mid.clone().add(Ls.clone().multiplyScalar(sd * 0.04)); return { elbow: ik(S2, wr, UA, FA, Ls.clone().multiplyScalar(sd).add(b.U.clone().multiplyScalar(-0.7))), wrist: wr }; }
      return { b: b, L: front > 0 ? F : B, R: front > 0 ? B : F, AL: hand(1), AR: hand(-1) };
    }
    return { T: T, lift: function () { return 0; }, road: function (t) { var w = 2 * t / T; return Math.floor(w) * S + g(w - Math.floor(w)); },
      gen: function (t) { var q = pose(t); return pack(q.b, q.L, q.R, q.AL, q.AR); } };
  })();
  // 8. knee to chest: lift the knee, both hands hug the shin and pull it in, rise on the standing toes, lower, switch
  D.k2c = { T: 4.6, gen: function (t) {
    var half = this.T / 2, side = t < half ? -1 : 1, u = (t % half) / half;
    var w = u < 0.32 ? ease(u / 0.32) : u < 0.62 ? 1 : u < 0.92 ? 1 - ease((u - 0.62) / 0.3) : 0;
    var hug = ease((w - 0.35) / 0.65);
    var b = body({ U: V(0, 1, -0.03 * w) });
    var hipS = side > 0 ? b.lHip : b.rHip;
    var leg = legAngles(hipS, 2.2 * w, 2.4 * w, side, 0.06 * w);
    var ft = foot(leg.ankle, leg.shinPitch + 0.35 * w);
    var lift = { knee: leg.knee, ankle: leg.ankle, toe: ft.toe, heel: ft.heel };
    var st = stand(b, -side, { ay: BASEY - LEG + 0.035 * hug, pitch: 0.45 * hug });
    function arm(sd) {
      var S = sd > 0 ? b.lSh : b.rSh, hang = armHang(S, sd);
      var sh = leg.ankle.clone().sub(leg.knee).normalize();
      var hw = leg.knee.clone().add(sh.multiplyScalar(0.13)).add(V(sd * 0.075, 0.0, -0.01));   // both sides of the shin, just under the knee
      var wr = hang.wrist.clone().lerp(hw, hug);
      var el = ik(S, wr, UA, FA, V(sd * 0.9, -0.6, -0.2));
      return { elbow: hug > 0 ? el : hang.elbow, wrist: wr };
    }
    var L = side > 0 ? lift : st, R = side > 0 ? st : lift;
    return pack(b, L, R, arm(1), arm(-1));
  } };
  // 9. butt kicks: running in place, thighs near vertical, heels kick up to the glutes, arms pump at 90 degrees
  D.butt = { T: 0.96, gen: function (t) {
    var fr = TAU * t / this.T, fl = fr + Math.PI;
    var b = body({ P: V(0, BASEY - 0.02, 0), U: V(0, 1, 0.09), yaw: 0.1 * Math.sin(fr) });
    function leg(sd, f) {
      var sw = Math.max(0, Math.sin(f)), k = 0.15 + 2.35 * Math.pow(sw, 0.75), a = 0.05 + 0.22 * sw;
      var g = legAngles(sd > 0 ? b.lHip : b.rHip, a, k, sd, 0.02);
      var ft = foot(g.ankle, g.shinPitch + 0.35 * sw);
      return { knee: g.knee, ankle: g.ankle, toe: ft.toe, heel: ft.heel };
    }
    function arm(sd, psi) { return runArm(b, sd, psi, 0.16); }
    return pack(b, leg(1, fl), leg(-1, fr), arm(1, 0.6 * Math.sin(fr)), arm(-1, 0.6 * Math.sin(fl)));
  } };

  // 8b. knees to chest while running in place (high knees): the knee drives up past hip height, the other leg pushes off
  // the ball of the foot, torso tall, arms pump at 90 degrees against the legs; same rhythm as butt kicks
  D.knees = { T: 0.9, gen: function (t) {
    var fr = TAU * t / this.T, fl = fr + Math.PI;
    var b = body({ P: V(0, BASEY - 0.02, 0), U: V(0, 1, -0.02), yaw: 0.08 * Math.sin(fr) });
    function leg(sd, f) {
      var sw = Math.max(0, Math.sin(f)), a = 0.04 + 1.78 * Math.pow(sw, 0.85), k = 0.12 + 1.9 * Math.pow(sw, 0.8);
      var g = legAngles(sd > 0 ? b.lHip : b.rHip, a, k, sd, 0.03);
      var ft = foot(g.ankle, g.shinPitch + 0.1 * sw);
      return { knee: g.knee, ankle: g.ankle, toe: ft.toe, heel: ft.heel };
    }
    function arm(sd, psi) { return runArm(b, sd, psi, 0.2); }
    return pack(b, leg(1, fl), leg(-1, fr), arm(1, 0.6 * Math.sin(fr)), arm(-1, 0.6 * Math.sin(fl)));
  } };

  // periodic monotone curve through [u, value] keys (no overshoot, smooth at the loop seam)
  function curve(keys, per) {
    var n = keys.length, h = [], m = [], d = [], i;
    function at(i) { return keys[((i % n) + n) % n][1]; }
    for (i = 0; i < n; i++) { h[i] = (i + 1 < n ? keys[i + 1][0] : keys[0][0] + per) - keys[i][0]; m[i] = (at(i + 1) - at(i)) / h[i]; }
    for (i = 0; i < n; i++) {
      var p = (i + n - 1) % n;
      if (m[p] * m[i] <= 0) d[i] = 0;
      else { var w1 = 2 * h[i] + h[p], w2 = h[i] + 2 * h[p]; d[i] = (w1 + w2) / (w1 / m[p] + w2 / m[i]); }
    }
    return function (u) {
      u = ((u - keys[0][0]) % per + per) % per + keys[0][0];
      for (var i = n - 1; i > 0 && u < keys[i][0]; i--);
      var x = (u - keys[i][0]) / h[i], x2 = x * x, x3 = x2 * x;
      return at(i) * (2 * x3 - 3 * x2 + 1) + h[i] * d[i] * (x3 - 2 * x2 + x) + at(i + 1) * (-2 * x3 + 3 * x2) + h[i] * d[(i + 1) % n] * (x3 - x2);
    };
  }
  /* 10/11. skips. Each leg has a phase u of 2 beats: 0..1 the leg is in the air, 1..2 it carries the body. In every beat the
     standing leg hops once (HOP0..HOP1) while the other knee is high, and lands again on the same foot. hip/knee flex and
     ankle in degrees; ankle + = toe pulled up toward the shin (free leg), heel = heel lift above the floor (standing leg). */
  var HOP0 = 0.2, HOP1 = 0.56;
  function skip(T, hop, hipK, kneeK, footK) {
    var Rd = Math.PI / 180;
    // the standing hip is solved, so the ball of the foot stays on one spot under the pelvis (the figure skips in place)
    function under(k, p) {
      var lo = -0.6, hi = 0.9;
      for (var n = 0; n < 40; n++) {
        var a = (lo + hi) / 2, g = legAngles(V(0, 0, 0), a, k * Rd, 1, 0.03), z = foot(g.ankle, g.shinPitch - p * Rd).toe.z;
        if (z > 0.11) hi = a; else lo = a;
      }
      return lo / Rd;
    }
    var stHip = [], pc = curve(footK, 2);
    ST_KNEE.forEach(function (x) { stHip.push([x[0], under(x[1], pc(x[0]))]); });
    hipK = [[0, under(kneeK[0][1], footK[0][1])]].concat(hipK.slice(1), stHip);
    var hipC = curve(hipK, 2), kneeC = curve(kneeK, 2), footC = curve(footK, 2), R = Math.PI / 180;
    return { T: T,
      lift: function (t) { var s = (2 * t / T) % 1, x = (s - HOP0) / (HOP1 - HOP0); return x > 0 && x < 1 ? hop * 4 * x * (1 - x) : 0; },
      gen: function (t) {
        var uR = 2 * t / T, uL = uR + 1;
        var b = body({ P: V(0, BASEY, 0), U: V(0, 1, 0.03), yaw: 0.09 * Math.sin(Math.PI * uR) });
        function leg(sd, u) {
          var g = legAngles(sd > 0 ? b.lHip : b.rHip, hipC(u) * R, kneeC(u) * R, sd, 0.03);
          var ft = foot(g.ankle, g.shinPitch - footC(u) * R);
          return { knee: g.knee, ankle: g.ankle, toe: ft.toe, heel: ft.heel };
        }
        var sw = Math.sin(Math.PI * uR);  // right knee up -> left arm forward
        return pack(b, leg(1, uL), leg(-1, uR), runArm(b, 1, 0.1 + 0.62 * sw, 0.2), runArm(b, -1, 0.1 - 0.62 * sw, 0.2));
      } };
  }
  // the standing half is shared: land on the forefoot, push off straight, hop, land softly on the same foot, hold
  var ST_KNEE = [[1, 13], [1.1, 17], [1.24, 4], [1.4, 7], [1.56, 10], [1.68, 19], [1.86, 11]];
  var ST_FOOT = [[1, -16], [1.1, -6], [1.24, -42], [1.4, -34], [1.56, -20], [1.68, -2], [1.86, -14]];
  // 10. A-skip: knee to hip height with the toe up, then the foot comes straight down under the body
  D.askip = skip(1.32, 0.055,
    [[0, -6], [0.14, 14], [0.28, 58], [0.42, 93], [0.54, 101], [0.64, 98], [0.78, 68], [0.9, 26]],
    [[0, 18], [0.14, 58], [0.28, 100], [0.42, 112], [0.54, 110], [0.64, 106], [0.78, 80], [0.9, 38]].concat(ST_KNEE),
    [[0, -30], [0.12, -22], [0.28, 2], [0.42, 12], [0.64, 12], [0.8, 6], [0.92, -6]].concat(ST_FOOT));
  // 11. B-skip: same knee drive, then the shin opens forward and the leg paws back under the body
  D.bskip = skip(1.42, 0.045,
    [[0, -6], [0.1, 10], [0.22, 40], [0.36, 76], [0.49, 98], [0.6, 99], [0.77, 72], [0.91, 33]],
    [[0, 18], [0.08, 48], [0.22, 94], [0.36, 114], [0.49, 112], [0.63, 72], [0.77, 28], [0.91, 11]].concat(ST_KNEE),
    [[0, -30], [0.12, -22], [0.3, 2], [0.45, 10], [0.64, 12], [0.82, 10], [0.93, -2]].concat(ST_FOOT));

  /* Travelling versions (key + 'Go'): the pelvis is the fixed point and the floor runs back under it at v = D per beat.
     While a foot carries the body its ball moves back at exactly that speed, so it stays planted on the floor.
     zs: contact windows [from, to, where the ball lands in front of the pelvis]. */
  function travel(o) {
    var Rd = Math.PI / 180, kneeC = curve(o.kneeK, 2), footC = curve(o.footK, 2);
    function zAt(u) {
      for (var i = 0; i < o.zs.length; i++) {
        var c = o.zs[i];
        if (u <= c[1] + 1e-9) {
          if (u >= c[0]) return c[2] - o.D * (u - c[0]);
          var b = o.zs[i - 1], h = c[0] - b[1], x = (u - b[1]) / h, z0 = b[2] - o.D * (b[1] - b[0]), m = -o.D * h * 0.6;
          return z0 * (2 * x * x * x - 3 * x * x + 1) + m * (x * x * x - 2 * x * x + x) + c[2] * (3 * x * x - 2 * x * x * x) + m * (x * x * x - x * x);
        }
      }
    }
    function under(u) {
      var lo = -0.8, hi = 0.9, k = kneeC(u) * Rd, p = footC(u) * Rd, z = zAt(u);
      for (var n = 0; n < 40; n++) {
        var a = (lo + hi) / 2, g = legAngles(V(0, 0, 0), a, k, 1, o.ab || 0.03);
        if (foot(g.ankle, g.shinPitch - p).toe.z > z) hi = a; else lo = a;
      }
      return lo / Rd;
    }
    var hipK = [[0, under(2)]].concat(o.hipSw);
    for (var u = 1; u < 1.985; u += 0.025) hipK.push([u, under(u)]);
    var hipC = curve(hipK, 2);
    return { T: o.T, v: o.D * 2 / o.T,
      lift: function (t) { if (!o.hop) return 0; var s = (2 * t / o.T) % 1, x = (s - HOP0) / (HOP1 - HOP0); return x > 0 && x < 1 ? o.hop * 4 * x * (1 - x) : 0; },
      gen: function (t) {
        var uR = 2 * t / o.T, uL = uR + 1, sw = Math.sin(Math.PI * uR);
        var b = body({ P: V(0, BASEY, 0), U: V(0, 1, o.lean), yaw: 0.09 * sw });
        function leg(sd, u) {
          var g = legAngles(sd > 0 ? b.lHip : b.rHip, hipC(u) * Rd, kneeC(u) * Rd, sd, o.ab || 0.03);
          var ft = foot(g.ankle, g.shinPitch - footC(u) * Rd);
          return { knee: g.knee, ankle: g.ankle, toe: ft.toe, heel: ft.heel };
        }
        return pack(b, leg(1, uL), leg(-1, uR), runArm(b, 1, o.arm[0] + o.arm[1] * sw, o.out), runArm(b, -1, o.arm[0] - o.arm[1] * sw, o.out));
      } };
  }
  var SKZ = function (D) { return [[1, 1 + HOP0, 0.02 + D * 0.1], [1 + HOP1, 2, 0.02 + D * 0.2]]; };
  D.askipGo = travel({ T: 1.32, D: 0.6, hop: 0.055, lean: 0.045, arm: [0.1, 0.62], out: 0.2, zs: SKZ(0.6),
    hipSw: [[0.14, 10], [0.28, 56], [0.42, 93], [0.54, 101], [0.64, 98], [0.78, 69], [0.9, 29]],
    kneeK: [[0, 18], [0.14, 58], [0.28, 100], [0.42, 112], [0.54, 110], [0.64, 106], [0.78, 80], [0.9, 38]].concat(ST_KNEE),
    footK: [[0, -38], [0.12, -24], [0.28, 2], [0.42, 12], [0.64, 12], [0.8, 6], [0.92, -6]].concat(ST_FOOT) });
  D.bskipGo = travel({ T: 1.42, D: 0.75, hop: 0.045, lean: 0.04, arm: [0.1, 0.62], out: 0.2, zs: SKZ(0.75),
    hipSw: [[0.1, 4], [0.22, 38], [0.36, 76], [0.49, 98], [0.6, 99], [0.77, 73], [0.91, 35]],
    kneeK: [[0, 18], [0.08, 46], [0.22, 94], [0.36, 114], [0.49, 112], [0.63, 72], [0.77, 28], [0.91, 11]].concat(ST_KNEE),
    footK: [[0, -38], [0.12, -24], [0.3, 2], [0.45, 10], [0.64, 12], [0.82, 10], [0.93, -2]].concat(ST_FOOT) });
  /* Running drills with a real flight phase. Step = T/2 seconds, a foot is on the floor for the first c of it and both feet are
     in the air for the rest. The pelvis follows a ballistic arc in the air (g = 9.81) and dips between landing and take-off;
     the planted ball of the foot stays on one spot of the floor and the leg is solved to it (IK). u as in travel(). */
  function run(o) {
    var Rd = Math.PI / 180, G0 = 0.024, st = o.T / 2, tc = st * o.c, tf = st - tc;
    var v1 = (o.y0 - o.y1) / tf + 9.81 * tf / 2, v0 = v1 - 9.81 * tf;
    function py(s) {  // s = 0 at landing
      if (s > o.c) { var t = (s - o.c) * st; return o.y1 + v1 * t - 4.905 * t * t; }
      var x = s / o.c;
      return o.y0 * (2 * x * x * x - 3 * x * x + 1) + v0 * tc * (x * x * x - 2 * x * x + x) + o.y1 * (3 * x * x - 2 * x * x * x) + v1 * tc * (x * x * x - x * x);
    }
    var pitchC = curve(o.pitch, 9);   // heel lift of the planted foot in degrees, over s/c
    function plant(hip, sd, s) {
      var p = pitchC(s / o.c) * Rd, z = o.z - o.v * s * st, tv = rotX(V(0, -0.06, 0.14), p);
      var ank = V(hip.x - sd * 0.015, G0 - tv.y, z - tv.z), kn = ik(hip, ank, TH, SH, V(sd * 0.06, 0, 1)), ft = foot(ank, p);
      return { knee: kn, ankle: ank, toe: ft.toe, heel: ft.heel, p: p };
    }
    // the angles of the planted leg, so the swing curves start and end exactly on it
    var hk = o.hip.slice(), kk = o.knee.slice(), fk = o.foot.slice();
    for (var i = 0; i <= 20; i++) {
      var s = o.c * i / 20, h = V(HIPW, py(s), 0), g = plant(h, 1, s);
      var a = Math.atan2(g.knee.z - h.z, h.y - g.knee.y), sh = Math.atan2(g.ankle.z - g.knee.z, g.knee.y - g.ankle.y);
      hk.push([1 + s, a / Rd]); kk.push([1 + s, (a - sh) / Rd]); fk.push([1 + s, (-sh - g.p) / Rd]);
    }
    [hk, kk, fk].forEach(function (K) { K.sort(function (x, y) { return x[0] - y[0]; }); });
    var hC = curve(hk, 2), kC = curve(kk, 2), fC = curve(fk, 2);
    function pose(t) {
      var uR = 2 * t / o.T, sw = Math.sin(Math.PI * (uR - o.ph)), s = ((uR % 1) + 1) % 1;
      var b = body({ P: V(0, py(s), 0), U: V(0, 1, o.lean), yaw: o.yaw * sw });
      function leg(sd, u) {
        u = ((u % 2) + 2) % 2;
        var hip = sd > 0 ? b.lHip : b.rHip;
        if (u >= 1 && u <= 1 + o.c) return plant(hip, sd, u - 1);
        var g = legAngles(hip, hC(u) * Rd, kC(u) * Rd, sd, -0.015), ft = foot(g.ankle, g.shinPitch - fC(u) * Rd);
        return { knee: g.knee, ankle: g.ankle, toe: ft.toe, heel: ft.heel };
      }
      return { b: b, L: leg(1, uR + 1), R: leg(-1, uR), sw: sw };
    }
    return { T: o.T, v: o.v, pose: pose, stance: hk.filter(function (k) { return k[0] >= 1; }).map(function (k, i) { return [k[0], k[1]]; }),
      lift: function (t) { var q = pose(t); return Math.max(0, Math.min(q.L.toe.y, q.R.toe.y, q.L.ankle.y, q.R.ankle.y) - G0); },
      gen: function (t) { var q = pose(t); return pack(q.b, q.L, q.R, runArm(q.b, 1, o.arm[0] + o.arm[1] * q.sw, 0.2), runArm(q.b, -1, o.arm[0] - o.arm[1] * q.sw, 0.2)); } };
  }
  D.kneesGo = run({ T: 0.66, c: 0.52, v: 1.4, z: 0.19, y0: 0.984, y1: 1.014, lean: 0.075, yaw: 0.1, ph: 0.02, arm: [-0.05, 0.62],
    pitch: [[0, 12], [0.35, 4], [0.65, 14], [1, 34]],
    hip: [[0, 40], [0.18, 76], [0.34, 96], [0.45, 100], [0.56, 91], [0.69, 63], [0.82, 36], [0.92, 22], [1.64, -13], [1.8, 2]],
    knee: [[0, 100], [0.18, 116], [0.34, 115], [0.45, 109], [0.56, 99], [0.69, 72], [0.82, 42], [0.92, 25], [1.64, 34], [1.8, 64]],
    foot: [[0, -4], [0.3, 4], [0.6, 4], [0.85, -2], [1.7, -20]] });
  D.buttGo = run({ T: 0.64, c: 0.52, v: 1.5, z: 0.2, y0: 0.982, y1: 1.01, lean: 0.11, yaw: 0.11, ph: 0, arm: [-0.05, 0.58],
    pitch: [[0, 10], [0.35, 4], [0.65, 14], [1, 33]],
    hip: [[0, 1], [0.2, 9], [0.4, 15], [0.6, 19], [0.8, 22], [1.66, -13], [1.82, -8]],
    knee: [[0, 132], [0.16, 157], [0.27, 160], [0.42, 136], [0.56, 88], [0.7, 52], [0.85, 27], [1.64, 44], [1.8, 82]],
    foot: [[0, -22], [0.4, -18], [0.75, -8], [1.7, -24]] });

  // hop height for each frame, or null for drills that stay on the ground
  function lift(key, fps) {
    var d = D[key]; if (!d || !d.lift) return null;
    var n = Math.round(d.T * fps), out = [];
    for (var i = 0; i <= n; i++) out.push(d.lift(i * d.T / n));
    return out;
  }
  function frames(key, fps) {
    var d = D[key === 'swingR' || key === 'swingL' ? 'swing' : key], n = Math.round(d.T * fps), out = [];
    for (var i = 0; i <= n; i++) out.push(d.gen(i * d.T / n));
    if (key === 'swingL') out = Mocap.mirrorFrames(out);
    return out;
  }
  global.Drills = { frames: frames, lift: lift, D: D };
})(window);
