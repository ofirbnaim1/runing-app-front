"""One-off: the Xbot model (base64 GLB) without its stock animations -> xbot.glb, the file build.py packs."""
import base64, json, os, struct, sys

raw = base64.b64decode(open(sys.argv[1]).read())
jl = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + jl])
bo = 20 + jl
bl = struct.unpack('<I', raw[bo:bo + 4])[0]
bin_ = raw[bo + 8:bo + 8 + bl]
g.pop('animations', None)
used = set()
for m in g['meshes']:
    for p in m['primitives']:
        used.update(p['attributes'].values())
        if 'indices' in p:
            used.add(p['indices'])
for s in g.get('skins', []):
    used.add(s['inverseBindMatrices'])
used = sorted(used)
amap = {a: i for i, a in enumerate(used)}
acc = [g['accessors'][a] for a in used]
bvs = sorted({a['bufferView'] for a in acc} | {i['bufferView'] for i in g.get('images', []) if 'bufferView' in i})
bmap = {}
data = b''
views = []
for b in bvs:
    v = dict(g['bufferViews'][b])
    o = v.get('byteOffset', 0)
    chunk = bin_[o:o + v['byteLength']]
    data += b'\0' * (-len(data) % 4)
    v['byteOffset'] = len(data)
    data += chunk
    bmap[b] = len(views)
    views.append(v)
for a in acc:
    a['bufferView'] = bmap[a['bufferView']]
for i in g.get('images', []):
    if 'bufferView' in i:
        i['bufferView'] = bmap[i['bufferView']]
for m in g['meshes']:
    for p in m['primitives']:
        p['attributes'] = {k: amap[v] for k, v in p['attributes'].items()}
        if 'indices' in p:
            p['indices'] = amap[p['indices']]
for s in g.get('skins', []):
    s['inverseBindMatrices'] = amap[s['inverseBindMatrices']]
g['accessors'], g['bufferViews'] = acc, views
data += b'\0' * (-len(data) % 4)
g['buffers'] = [{'byteLength': len(data)}]
j = json.dumps(g, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(data)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(data), 0x004E4942) + data
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'xbot.glb'), 'wb').write(glb)
print('glb', len(raw) // 1024, '->', len(glb) // 1024, 'KB')
