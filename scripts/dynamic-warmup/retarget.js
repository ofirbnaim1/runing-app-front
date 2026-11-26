/* Retarget MediaPipe world landmarks (already in three.js axes) onto a Mixamo-rigged model.
   Returns an AnimationClip. Swing-from-current for limbs, basis for hips/chest/head. */
(function (global) {
  var LM = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
    lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32 };

  function buildClip(THREE, root, frames, fps, opts) {
    opts = opts || {};
    var bones = {};
    root.traverse(function (o) { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
    var order = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
      'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
      'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
    // running drills: relaxed fingers, so the fingers get their own (static) tracks
    var FING = [];
    if (opts.runHands) ['Left', 'Right'].forEach(function (s) { ['Index', 'Middle', 'Ring', 'Pinky'].forEach(function (f) { [1, 2, 3].forEach(function (j) { var n = s + 'Hand' + f + j; if (bones[n]) { order.push(n); FING.push({ n: n, s: s === 'Left' ? 1 : -1, j: j }); } }); }); });
    // the bind pose is remembered once: a clip built while another drill is playing must not take that drill's pose as rest
    if (!root.userData.bind) {
      var bq = {}; Object.keys(bones).forEach(function (n) { bq[n] = bones[n].quaternion.clone(); });
      root.userData.bind = { q: bq, pos: root.position.clone() };
    }
    var rest = root.userData.bind.q, restPos = root.userData.bind.pos;

    var V = function (p) { return new THREE.Vector3(p[0], p[1], p[2]); };
    var tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
    function wpos(b) { return b.getWorldPosition(new THREE.Vector3()); }
    function wquat(o) { return o.getWorldQuaternion(new THREE.Quaternion()); }
    function setWorld(b, q) {
      var pw = wquat(b.parent).invert();
      b.quaternion.copy(pw.multiply(q));
      b.updateMatrixWorld(true);
    }
    function basis(x, up) {
      var X = x.clone().normalize();
      var Z = new THREE.Vector3().crossVectors(X, up).normalize();
      var Y = new THREE.Vector3().crossVectors(Z, X).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    }
    function resetPose() {
      Object.keys(rest).forEach(function (n) { bones[n].quaternion.copy(rest[n]); });
      root.position.copy(restPos);
      root.updateMatrixWorld(true);
    }

    // rest bases measured on the rig itself
    resetPose();
    var restHipsB = basis(wpos(bones.LeftUpLeg).sub(wpos(bones.RightUpLeg)), wpos(bones.Spine2).sub(wpos(bones.Hips)));
    var restChestB = basis(wpos(bones.LeftArm).sub(wpos(bones.RightArm)), wpos(bones.Neck).sub(wpos(bones.Spine)));
    var restW = {};
    order.forEach(function (n) { if (bones[n]) restW[n] = wquat(bones[n]); });
    var restFloor = Math.min(wpos(bones.LeftToeBase).y, wpos(bones.RightToeBase).y, wpos(bones.LeftFoot).y, wpos(bones.RightFoot).y);

    function aim(name, child, dir) {
      var b = bones[name], c = bones[child];
      if (!b || !c) return;
      var cur = wpos(c).sub(wpos(b)).normalize();
      var d = dir.clone().normalize();
      var q = new THREE.Quaternion().setFromUnitVectors(cur, d).multiply(wquat(b));
      setWorld(b, q);
    }
    // palm normal in each hand's own frame (rest = T-pose, palms facing down)
    var restPalm = {};
    ['LeftHand', 'RightHand'].forEach(function (n) { if (bones[n]) restPalm[n] = new THREE.Vector3(0, -1, 0).applyQuaternion(restW[n].clone().invert()); });
    // twist the forearm about its own axis so the palm faces the midline of the body, thumb on top (running hand)
    function palmIn(fa, hand, side) {
      var b = bones[fa], h = bones[hand];
      if (!b || !h) return;
      var ax = wpos(h).sub(wpos(b)).normalize();
      var n = restPalm[hand].clone().applyQuaternion(wquat(h));
      var tgt = new THREE.Vector3(-side, -0.12, 0);
      n.sub(ax.clone().multiplyScalar(n.dot(ax)));
      tgt.sub(ax.clone().multiplyScalar(tgt.dot(ax)));
      if (n.lengthSq() < 1e-6 || tgt.lengthSq() < 1e-6) return;
      n.normalize(); tgt.normalize();
      var ang = Math.atan2(new THREE.Vector3().crossVectors(n, tgt).dot(ax), n.dot(tgt));
      setWorld(b, new THREE.Quaternion().setFromAxisAngle(ax, ang).multiply(wquat(b)));
    }
    // curl axis = world +Z at rest (thumb side), expressed in each finger bone's own frame
    var CURL = [0, 0.62, 0.8, 0.5];
    FING.forEach(function (F) {
      var ax = new THREE.Vector3(0, 0, 1).applyQuaternion(restW[F.n].clone().invert());
      F.q = new THREE.Quaternion().setFromAxisAngle(ax, -F.s * CURL[F.j]);
    });
    function deltaWorld(name, delta) {
      setWorld(bones[name], delta.clone().multiply(restW[name]));
    }

    var times = [], tracks = {}, posVals = [], feet = [];
    order.forEach(function (n) { if (bones[n]) tracks[n] = []; });

    frames.forEach(function (P, i) {
      resetPose();
      var p = function (k) { return V(P[LM[k]]); };
      var midHip = p('lHip').add(p('rHip')).multiplyScalar(0.5);
      var midSh = p('lSh').add(p('rSh')).multiplyScalar(0.5);
      var up = midSh.clone().sub(midHip);
      var hipsB = basis(p('lHip').sub(p('rHip')), up);
      var chestB = basis(p('lSh').sub(p('rSh')), up);
      var dHips = hipsB.clone().multiply(restHipsB.clone().invert());
      var dChest = chestB.clone().multiply(restChestB.clone().invert());
      if (opts.upper) { dHips = new THREE.Quaternion(); dChest = new THREE.Quaternion().slerp(dChest, 0.5); }
      deltaWorld('Hips', dHips);
      deltaWorld('Spine', dHips.clone().slerp(dChest, 0.33));
      deltaWorld('Spine1', dHips.clone().slerp(dChest, 0.66));
      deltaWorld('Spine2', dChest);
      // head: ears give left-right, nose gives forward
      var midEar = p('lEar').add(p('rEar')).multiplyScalar(0.5);
      var fwd = p('nose').sub(midEar).normalize();
      var hx = p('lEar').sub(p('rEar')).normalize();
      var hy = new THREE.Vector3().crossVectors(fwd, hx).normalize();
      var headB = basis(hx, hy);
      // rest head faces +Z with tilt: nose sits ~ below ear line, compensate by 15deg
      var tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (opts.headTilt || -0.26));
      var dHead = opts.headLevel ? new THREE.Quaternion() : headB.multiply(tilt);
      deltaWorld('Neck', dChest.clone().slerp(dHead, 0.5));
      deltaWorld('Head', dHead);
      // limbs
      if (opts.upper) {
        // only head and shoulders are in frame: arms hang relaxed, legs stand straight
        aim('LeftArm', 'LeftForeArm', new THREE.Vector3(0.13, -1, 0.02));
        aim('LeftForeArm', 'LeftHand', new THREE.Vector3(0.05, -1, 0.12));
        aim('RightArm', 'RightForeArm', new THREE.Vector3(-0.13, -1, 0.02));
        aim('RightForeArm', 'RightHand', new THREE.Vector3(-0.05, -1, 0.12));
        aim('LeftUpLeg', 'LeftLeg', new THREE.Vector3(0.02, -1, 0));
        aim('LeftLeg', 'LeftFoot', new THREE.Vector3(0, -1, -0.02));
        aim('RightUpLeg', 'RightLeg', new THREE.Vector3(-0.02, -1, 0));
        aim('RightLeg', 'RightFoot', new THREE.Vector3(0, -1, -0.02));
        var lowU = Math.min(wpos(bones.LeftToeBase).y, wpos(bones.RightToeBase).y, wpos(bones.LeftFoot).y, wpos(bones.RightFoot).y);
        feet.push({ l: wpos(bones.LeftFoot), r: wpos(bones.RightFoot), dy: restFloor - lowU });
        times.push(i / fps);
        order.forEach(function (n) { if (bones[n]) { var q = bones[n].quaternion; tracks[n].push(q.x, q.y, q.z, q.w); } });
        return;
      }
      aim('LeftArm', 'LeftForeArm', p('lEl').sub(p('lSh')));
      aim('LeftForeArm', 'LeftHand', p('lWr').sub(p('lEl')));
      aim('RightArm', 'RightForeArm', p('rEl').sub(p('rSh')));
      aim('RightForeArm', 'RightHand', p('rWr').sub(p('rEl')));
      if (opts.runHands) {
        palmIn('LeftForeArm', 'LeftHand', 1); palmIn('RightForeArm', 'RightHand', -1);
        FING.forEach(function (F) { bones[F.n].quaternion.copy(rest[F.n]).multiply(F.q); });
        root.updateMatrixWorld(true);
      }
      aim('LeftUpLeg', 'LeftLeg', p('lKn').sub(p('lHip')));
      aim('LeftLeg', 'LeftFoot', p('lAn').sub(p('lKn')));
      aim('LeftFoot', 'LeftToeBase', p('lToe').sub(p('lAn')));
      aim('RightUpLeg', 'RightLeg', p('rKn').sub(p('rHip')));
      aim('RightLeg', 'RightFoot', p('rAn').sub(p('rKn')));
      aim('RightFoot', 'RightToeBase', p('rToe').sub(p('rAn')));
      // keep the lowest foot on the floor
      var low = Math.min(wpos(bones.LeftToeBase).y, wpos(bones.RightToeBase).y, wpos(bones.LeftFoot).y, wpos(bones.RightFoot).y);
      feet.push({ l: wpos(bones.LeftFoot), r: wpos(bones.RightFoot), dy: restFloor - low });
      times.push(i / fps);
      order.forEach(function (n) { if (bones[n]) { var q = bones[n].quaternion; tracks[n].push(q.x, q.y, q.z, q.w); } });
    });
    // pin the standing foot: shift the body so the lower foot does not slide, then remove net drift so the loop closes
    var pin = 'l', off = new THREE.Vector3(), offs = [];
    feet.forEach(function (f, i) {
      if (i > 0) {
        var other = pin === 'l' ? 'r' : 'l';
        if (f[other].y < f[pin].y - 0.02) pin = other;
        var prev = feet[i - 1][pin], cur = f[pin];
        off.x += prev.x - cur.x; off.z += prev.z - cur.z;
      }
      offs.push(off.clone());
    });
    var drift = offs[offs.length - 1].clone();
    feet.forEach(function (f, i) {
      var u = i / Math.max(1, feet.length - 1);
      var o = offs[i].clone().sub(drift.clone().multiplyScalar(u));
      // skips leave the ground: opts.lift gives the height of the hop for each frame
      if (opts.lift) o.set(0, 0, 0);  // the pelvis stays in place, the hop is only upward
      posVals.push(restPos.x + o.x, restPos.y + f.dy + (opts.lift ? opts.lift[i] : 0), restPos.z + o.z);
    });
    resetPose();
    var kt = order.filter(function (n) { return bones[n]; }).map(function (n) {
      return new THREE.QuaternionKeyframeTrack(bones[n].name + '.quaternion', times, tracks[n]);
    });
    kt.push(new THREE.VectorKeyframeTrack('.position', times, posVals));
    return new THREE.AnimationClip(opts.name || 'mocap', times[times.length - 1], kt);
  }

  /* pick a loop window [a,b) whose ends look alike, then crossfade the tail into the head */
  function loopFrames(frames, minLen, fade) {
    var n = frames.length, best = null;
    function dist(A, B) { var s = 0; for (var k = 11; k < 33; k++) for (var c = 0; c < 3; c++) { var d = A[k][c] - B[k][c]; s += d * d; } return s; }
    for (var a = 0; a < Math.min(40, n); a++) for (var b = a + minLen; b < n; b++) {
      var d = dist(frames[a], frames[b]);
      if (!best || d < best.d) best = { a: a, b: b, d: d };
    }
    var out = frames.slice(best.a, best.b).map(function (f) { return f.map(function (p) { return p.slice(); }); });
    var L = out.length;
    for (var i = 0; i < fade; i++) {
      var u = (i + 1) / (fade + 1), src = out[L - fade + i], dst = frames[best.a - fade + i] || frames[best.a];
      for (var k = 0; k < 33; k++) for (var c = 0; c < 3; c++) src[k][c] = src[k][c] * (1 - u) + dst[k][c] * u;
    }
    return { frames: out, a: best.a, b: best.b };
  }

  /* mirror a capture so a right-leg drill becomes the left-leg drill */
  var PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
  function mirrorFrames(frames) {
    return frames.map(function (f) {
      var m = f.map(function (p) { return [-p[0], p[1], p[2]]; });
      PAIRS.forEach(function (pr) { var t = m[pr[0]]; m[pr[0]] = m[pr[1]]; m[pr[1]] = t; });
      return m;
    });
  }

  /* milky grey look instead of the stock material */
  function milky(THREE, root) {
    root.traverse(function (o) {
      if (!o.isMesh) return;
      var joint = /joint/i.test(o.material && o.material.name || o.name);
      o.material = new THREE.MeshStandardMaterial({ color: joint ? 0x7d8898 : 0xe6eaf0, roughness: joint ? 0.45 : 0.62, metalness: 0 });
      o.frustumCulled = false;
    });
  }

  /* play a capture backwards: forward arm circles become backward circles */
  function reverseFrames(frames) { return frames.slice().reverse(); }

  /* turn the whole capture about the vertical axis so the person faces +Z on average (side-filmed videos) */
  function faceFront(frames) {
    var sx = 0, sz = 0;
    frames.forEach(function (f) { sx += f[23][0] - f[24][0]; sz += f[23][2] - f[24][2]; });
    var t = Math.atan2(sz, sx), c = Math.cos(t), s = Math.sin(t);
    return frames.map(function (f) { return f.map(function (p) { return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; }); });
  }

  global.Mocap = { buildClip: buildClip, loopFrames: loopFrames, mirrorFrames: mirrorFrames, reverseFrames: reverseFrames, faceFront: faceFront, milky: milky, LM: LM };
})(window);
