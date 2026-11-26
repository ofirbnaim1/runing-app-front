/* The 3D drill stage: one model, one renderer, any drill. Drag turns it all the way round. */
(function (global) {
  var VIEW = { head: 0.785, armf: 1.5708, armb: 1.5708, hip: 0.785, ankle: 0.785, swing: 0, swingSide: 0.6, lunge: 1.15, knees: 1.5708, butt: 1.5708, askip: 1.5708, bskip: 1.5708 };
  var KEY = { swing: 'swingR', lunge: 'lungeGo', knees: 'kneesGo', butt: 'buttGo', askip: 'askipGo', bskip: 'bskipGo' };
  var EL0 = 0.035, EL_MIN = -0.06, EL_MAX = 1.15;
  function key(id) { return KEY[id] || id; }

  function create() {
    var canvas = document.createElement('canvas');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    var scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x7c879a, 0.85));
    var k = new THREE.DirectionalLight(0xffffff, 1.35); k.position.set(2.5, 4, 3.5); scene.add(k);
    var rim = new THREE.DirectionalLight(0xbcd2ff, 0.7); rim.position.set(-3, 2.5, -3); scene.add(rim);
    var floor = new THREE.Group(); scene.add(floor);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.612, 96), new THREE.MeshBasicMaterial({ color: 0xc9b3e6, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.001; floor.add(ring);
    var road = new THREE.Group(), marks = []; floor.add(road);
    // the pole the side swings hold on to (it stands where the drill puts the hands)
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.9, 24), new THREE.MeshStandardMaterial({ color: 0xc3cad6, roughness: 0.5 }));
    pole.position.set(0, 0.95, 0.5); pole.visible = false; scene.add(pole);
    (function () {
      function flat(w, l, c, o) { var m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m; }
      var lc = document.createElement('canvas'); lc.width = 8; lc.height = 256; var lg = lc.getContext('2d'), gl = lg.createLinearGradient(0, 0, 0, 256);
      gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(0.35, 'rgba(255,255,255,1)'); gl.addColorStop(0.65, 'rgba(255,255,255,1)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      lg.fillStyle = gl; lg.fillRect(0, 0, 8, 256); var fade = new THREE.CanvasTexture(lc);
      var lane = flat(0.9, 2.6, 0x8a97ab, 0.16); lane.material.map = fade; road.add(lane);
      [-0.45, 0.45].forEach(function (x) { var e = flat(0.02, 2.6, 0x9d8fb5, 0.7); e.material.map = fade; e.position.set(x, 0.001, 0); road.add(e); });
      for (var i = -5; i <= 5; i++) { var s = flat(0.9, 0.025, 0x9d8fb5, 0.5); s.position.y = 0.0012; marks.push({ o: s, z: i * 0.3, n: 3.3, op: 0.6 }); road.add(s); }
    })();
    function moveRoad() { marks.forEach(function (m) { var L = m.n, z = ((m.z - dist + L / 2) % L + L) % L - L / 2, a = Math.max(0, 1 - Math.pow(Math.abs(z) / 1.25, 2)); m.o.position.z = z; m.o.material.opacity = m.op * a; m.o.visible = a > 0.02; }); }

    var model, mixer, hot, action, clips = {}, cur = null, dist = 0;
    var az = 0, el = EL0, azT = 0, elT = EL0, dragging = false, box = null, raf = 0, last = 0, onTurn = null, nudge = 0, W = 0, H = 0;
    function clip(id) {
      if (clips[id]) return clips[id];
      var n = key(id);
      if (id === 'swing') {
        var D = global.__legswing, L = Mocap.loopFrames(Mocap.faceFront(D.frames), Math.round(D.fps * 1.2), 6);
        return clips[id] = Mocap.buildClip(THREE, model, L.frames, D.fps, { name: n, headLevel: true });
      }
      return clips[id] = Mocap.buildClip(THREE, model, Drills.frames(n, 60), 60, { name: n, runHands: n !== id, lift: Drills.lift(n, 60), headLevel: id !== 'head' });
    }
    function place() {
      var tall = cur === 'armf' || cur === 'armb', run = key(cur) !== cur && cur !== 'swing', d = tall ? 5.1 : run ? 4.8 : 4.5, y = tall ? 1.0 : 0.9;
      // a wide view must also hold the figure's width in a narrow stage
      cam.position.set(Math.sin(az) * Math.cos(el) * d, y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d); cam.lookAt(0, y, 0);
    }
    function size(w, h) { if (!w || !h) return; W = w; H = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    function draw() { if (hot) hot.update(); pole.visible = cur === 'swingSide'; var dd = cur && Drills.D[key(cur)]; if (dd && dd.road && action) dist = dd.road(action.time); road.visible = !!cur && key(cur) !== cur && cur !== 'swing'; ring.visible = !road.visible; if (road.visible) moveRoad(); place(); renderer.render(scene, cam); }
    function frame(now) {
      raf = global.requestAnimationFrame(frame);
      if (box && (box.clientWidth !== W || box.clientHeight !== H)) size(box.clientWidth, box.clientHeight);
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (mixer) mixer.update(dt);
      if (cur && Drills.D[key(cur)] && Drills.D[key(cur)].v) dist += Drills.D[key(cur)].v * dt;
      var sway = 0;
      if (nudge > 0) { nudge = Math.max(0, nudge - dt); sway = Math.sin((2.4 - nudge) / 2.4 * Math.PI * 2) * 0.5; }
      var f = dragging ? 0.5 : 0.16; az += (azT + sway - az) * f; el += (elT - el) * f;
      draw();
    }
    function moved() { nudge = 0; if (onTurn) onTurn(true); }
    var st = null;
    canvas.addEventListener('pointerdown', function (e) { st = { x: e.clientX, y: e.clientY, a: azT, e: elT, go: false }; dragging = true; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; e.stopPropagation(); });
    canvas.addEventListener('pointermove', function (e) {
      if (!st) return; var dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.go && Math.hypot(dx, dy) < 4) return;
      if (!st.go) { st.go = true; moved(); }
      azT = st.a - dx * 0.012; elT = Math.max(EL_MIN, Math.min(EL_MAX, st.e + dy * 0.008));
    });
    function end() { st = null; dragging = false; canvas.style.cursor = 'grab'; }
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('keydown', function (e) {
      var s = { ArrowLeft: [0.26, 0], ArrowRight: [-0.26, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key]; if (!s) return;
      e.preventDefault(); azT += s[0]; elT = Math.max(EL_MIN, Math.min(EL_MAX, elT + s[1])); moved();
    });
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;outline-offset:-3px'; canvas.tabIndex = 0;
    var api = {
      canvas: canvas,
      mount: function (b, turned) { box = b; onTurn = turned; b.appendChild(canvas); last = performance.now(); global.cancelAnimationFrame(raf); raf = global.requestAnimationFrame(frame); },
      unmount: function () { global.cancelAnimationFrame(raf); canvas.remove(); box = null; onTurn = null; st = null; dragging = false; },
      pick: function (id) { var c = clip(id); if (action) action.stop(); action = mixer.clipAction(c); action.reset().play(); cur = id; hot.set(key(id)); dist = 0; api.reset(true); },
      reset: function (jump) { var v = VIEW[cur] || 0, two = Math.PI * 2; if (jump) az = v; else az = v + ((az - v + Math.PI) % two + two) % two - Math.PI; azT = v; elT = EL0; if (jump) el = EL0; },
      nudge: function () { nudge = 2.4; },
      angle: function () { return [az, el]; },
      still: function (id, w, h, u, a) { if (cur !== id) api.pick(id); if (a !== undefined) az = a; size(w, h); var c = clips[id]; mixer.setTime(c.duration * u); draw(); return c.duration; }
    };
    return new Promise(function (ok, no) {
      var bin = atob(global.__xbot), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      new THREE.GLTFLoader().parse(u.buffer, '', function (g) {
        model = g.scene; Mocap.milky(THREE, model); scene.add(model); hot = Highlight.create(THREE, model, '#9b5de5'); mixer = new THREE.AnimationMixer(model); ok(api);
      }, no);
    });
  }
  global.DrillEngine = { create: create };
})(window);
