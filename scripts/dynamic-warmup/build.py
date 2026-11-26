"""Packs the drill player of the dynamic warm-up (public/dyn/v1/kit.js): three.js + the model + the drills + the stage.

  python build.py      (three.js r147 is downloaded next to this file on the first run)

A change that must reach phones that already hold the old file: raise the version folder here, in cap.mjs, pack.py
and in DYN_BASE (src/app/components/planning/dynamic-warmup.ts).
"""
import base64, os, urllib.request

K = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(K, '..', '..', 'public', 'dyn', 'v1', 'kit.js')
CDN = 'https://cdn.jsdelivr.net/npm/three@0.147.0/'


def lib(p):
    f = os.path.join(K, os.path.basename(p))
    if not os.path.exists(f):
        open(f, 'wb').write(urllib.request.urlopen(CDN + p, timeout=60).read())
    return open(f, encoding='utf-8').read()


def own(name):
    return open(os.path.join(K, name), encoding='utf-8').read()


parts = [lib('build/three.min.js'), lib('examples/js/loaders/GLTFLoader.js')]
parts += [own(f) for f in ('retarget.js', 'drills.js', 'highlight.js')]
parts.append('window.__legswing=' + own('legswing_clip.json') + ';')
parts.append('window.__xbot="' + base64.b64encode(open(os.path.join(K, 'xbot.glb'), 'rb').read()).decode() + '";')
parts.append(own('engine.js'))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'w', encoding='utf-8', newline='\n').write('\n;'.join(parts))
print('kit', os.path.getsize(OUT) // 1024, 'KB')
