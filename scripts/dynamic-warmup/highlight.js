/* Marks the working body part: the skin weights of the drill's bones give a soft mask, and the shader tints it.
   Two groups (A/B) let alternating drills light the leg that is working right now. */
(function (global) {
  function side(s, parts) { return parts.map(function (p) { return s + p; }); }
  var LEG = ['UpLeg', 'Leg', 'Foot', 'ToeBase', 'Toe_End'], ARM = ['Arm', 'ForeArm', 'Hand'];
  var G = {
    head: { a: ['Neck', 'Head', 'HeadTop_End'] },
    armf: { a: side('Left', ARM), b: side('Right', ARM) },
    armb: { a: side('Left', ARM), b: side('Right', ARM) },
    hip: { a: ['Hips', 'Spine'] },
    ankle: { a: side('Right', ['Foot', 'ToeBase', 'Toe_End']) },
    swingR: { a: side('Right', LEG) },
    swingL: { a: side('Left', LEG) },
    swingSide: { a: side('Right', LEG) },
    lungeGo: { a: side('Left', LEG).concat(side('Right', LEG), ['Spine1', 'Spine2']) },
    knees: { a: side('Left', LEG), b: side('Right', LEG), live: 'knee' },
    butt: { a: side('Left', LEG), b: side('Right', LEG), live: 'heel' },
    askip: { a: side('Left', LEG), b: side('Right', LEG), live: 'both' },
    bskip: { a: side('Left', LEG), b: side('Right', LEG), live: 'both' }
  };
  // the travelling versions light the same limbs
  ['knees', 'butt', 'askip', 'bskip'].forEach(function (k) { G[k + 'Go'] = G[k]; });
  function short(n) { return n.replace(/^mixamorig:?/, ''); }
  function has(list, n) { return !!list && list.some(function (x) { return n === x || (/Hand$/.test(x) && n.indexOf(x) === 0); }); }

  function create(THREE, root, color) {
    var U = { uHotA: { value: 0 }, uHotB: { value: 0 }, uHot: { value: new THREE.Color(color).convertSRGBToLinear() } };
    var meshes = [], bones = {}, cur = null, ready = false;
    root.traverse(function (o) {
      if (o.isBone) bones[short(o.name)] = o;
      if (!o.isSkinnedMesh) return;
      meshes.push(o);
      var n = o.geometry.attributes.position.count;
      o.geometry.setAttribute('hot', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      o.material.onBeforeCompile = function (s) {
        s.uniforms.uHotA = U.uHotA; s.uniforms.uHotB = U.uHotB; s.uniforms.uHot = U.uHot;
        s.vertexShader = 'attribute vec2 hot; varying vec2 vHot;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vHot = hot;');
        // a light translucent wash with a soft glow toward the outline, so the milky figure still shows through
        s.fragmentShader = 'uniform float uHotA; uniform float uHotB; uniform vec3 uHot; varying vec2 vHot;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n float hotK = smoothstep(0.0, 1.0, clamp(vHot.x * uHotA + vHot.y * uHotB, 0.0, 1.0));\n float hotR = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.6);\n diffuseColor.rgb = mix(diffuseColor.rgb, uHot, hotK * (0.46 + 0.4 * hotR));');
      };
      o.material.needsUpdate = true;
    });
    function set(key) {
      cur = G[key] || null; ready = false;
      meshes.forEach(function (m) {
        var g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, h = g.attributes.hot;
        var inA = m.skeleton.bones.map(function (b) { return cur && has(cur.a, short(b.name)) ? 1 : 0; });
        var inB = m.skeleton.bones.map(function (b) { return cur && has(cur.b, short(b.name)) ? 1 : 0; });
        for (var i = 0; i < h.count; i++) {
          var a = 0, b = 0;
          for (var c = 0; c < 4; c++) { var ix = si.array[i * 4 + c], w = sw.getComponent ? sw.getComponent(i, c) : [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)][c]; a += w * inA[ix]; b += w * inB[ix]; }
          h.setXY(i, a, b);
        }
        h.needsUpdate = true;
      });
    }
    var v = new THREE.Vector3(), h = new THREE.Vector3();
    function level(s) {
      // 0 = that leg is on the ground, 1 = the top of its movement
      bones[s + 'Leg'].getWorldPosition(v); bones[s + 'UpLeg'].getWorldPosition(h);
      var kn = (v.y - (h.y - 0.40)) / 0.30;
      bones[s + 'Foot'].getWorldPosition(v);
      var x = cur.live === 'knee' ? kn : cur.live === 'heel' ? (v.y - 0.16) / 0.35 : Math.max(kn, (v.y - 0.2) / 0.2);
      x = Math.max(0, Math.min(1, x)); return 0.16 + 0.84 * x * x * (3 - 2 * x);
    }
    function update() {
      if (!cur) { U.uHotA.value = U.uHotB.value = 0; return; }
      U.uHotA.value = cur.live ? level('Left') : 1;
      U.uHotB.value = cur.live ? level('Right') : (cur.b ? 1 : 0);
    }
    return { set: set, update: update };
  }
  global.Highlight = { create: create };
})(window);
