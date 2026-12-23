# 把 DJI_Neo_2.blend 匯出成網頁遊戲用的精簡資料（build/模型.json）
# 用法：blender -b DJI_Neo_2.blend -P 網頁飛行/匯出模型.py -- 網頁飛行/build/模型.json
#
# 做的事：
# - 三角化、帶分割法線，位置壓成 16 位元、法線壓成 8 位元，依「可動群組 × 材質」合併。
# - 會動的零件分出來：四支螺旋槳（p0..p3，各自以轉軸為原點）、雲台相機頭（head，以俯仰軸為原點）。
# - 文字物件（dji、NEO 2、螢幕字）轉成網格一起匯出。圖傳模組不匯出。
# - 座標換成 three.js：Blender (x 前, y 左, z 上) → three.js (x 前, y 上, z 右)，單位公尺。
import bpy, sys, json, base64, os
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0]
SKIP_COLL = ('圖傳模組（選配）', '圖傳模組標示')
PROPS = ['螺旋槳_左前', '螺旋槳_右前', '螺旋槳_左後', '螺旋槳_右後']

dg = bpy.context.evaluated_depsgraph_get()
acc = {}       # (群組, 材質) → [位置, 法線]
mats = {}
pivots = {}


def to3(v):    # Blender → three.js
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], axis=1)


def mat_info(m):
    b = m.node_tree.nodes.get('Principled BSDF')
    d = dict(c=[round(float(v), 4) for v in b.inputs['Base Color'].default_value[:3]],
             r=round(float(b.inputs['Roughness'].default_value), 3),
             m=round(float(b.inputs['Metallic'].default_value), 3))
    es = float(b.inputs['Emission Strength'].default_value)
    if es > 0:
        d['e'] = [round(float(v), 3) for v in b.inputs['Emission Color'].default_value[:3]]
        d['es'] = round(es, 2)
    return d


for ob in bpy.data.objects:
    if ob.type not in ('MESH', 'FONT'): continue
    if any(c.name in SKIP_COLL for c in ob.users_collection): continue
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    nl = len(me.loops); nt = len(me.loop_triangles); nv = len(me.vertices)
    if nt == 0:
        ev.to_mesh_clear(); continue
    co = np.empty(nv * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(ob.matrix_world, dtype='f8'); co = co @ M[:3, :3].T + M[:3, 3]
    lv = np.empty(nl, 'i4'); me.loops.foreach_get('vertex_index', lv)
    cn = np.empty(nl * 3, 'f4'); me.corner_normals.foreach_get('vector', cn)
    R = M[:3, :3]; cn = cn.reshape(-1, 3) @ np.linalg.inv(R)        # 法線用反轉置矩陣
    tl = np.empty(nt * 3, 'i4'); me.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    tm = np.empty(nt, 'i4'); me.loop_triangles.foreach_get('material_index', tm)
    P = co[lv[tl]]; N = cn[tl]
    # 群組
    if ob.name in PROPS:
        g = 'p%d' % PROPS.index(ob.name)
        piv = np.array(ob.matrix_world.translation)
    elif ob.parent and ob.parent.name == '雲台俯仰軸':
        g = 'head'; piv = np.array(ob.parent.matrix_world.translation)
    else:
        g = 'body'; piv = np.zeros(3)
    if g != 'body':
        pivots[g] = [float(piv[0]), float(piv[2]), float(-piv[1])]
        P = P - piv
    slots = [s for s in ob.material_slots]
    for mi in sorted(set(tm.tolist())):
        sel = tm == mi
        m = slots[mi].material if mi < len(slots) and slots[mi].material else None
        assert m is not None, ob.name
        if m.name not in mats: mats[m.name] = mat_info(m)
        a = acc.setdefault((g, m.name), [[], []])
        a[0].append(P[sel].reshape(-1, 3)); a[1].append(N[sel].reshape(-1, 3))
    ev.to_mesh_clear()

allp = np.concatenate([np.concatenate(a[0]) for a in acc.values()])
allp3 = to3(allp)
qmin = allp3.min(axis=0) - 1e-5; qmax = allp3.max(axis=0) + 1e-5
qstep = float((qmax - qmin).max() / 65535.0)

parts = []; tot_v = tot_t = 0
for (g, m), (Pl, Nl) in sorted(acc.items()):
    P = to3(np.concatenate(Pl)); N = to3(np.concatenate(Nl))
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    q = np.round((P - qmin) / qstep).astype('i4')
    n8 = np.clip(np.round(N * 127), -127, 127).astype('i4')
    key = np.concatenate([q, n8], axis=1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    pos = uniq[:, :3].astype('<u2'); nrm = uniq[:, 3:].astype('i1')
    i32 = len(uniq) > 65535
    idx = inv.astype('<u4' if i32 else '<u2')
    parts.append(dict(g=g, m=m, n=int(len(uniq)), i32=bool(i32),
                      pos=base64.b64encode(pos.tobytes()).decode(), nrm=base64.b64encode(nrm.tobytes()).decode(),
                      idx=base64.b64encode(idx.tobytes()).decode()))
    tot_v += len(uniq); tot_t += len(idx) // 3

D = dict(mats=mats, parts=parts, qmin=[float(v) for v in qmin], qstep=qstep, pivots=pivots,
         spin=[1, -1, -1, 1],                  # 左前、右前、左後、右後的轉向（對角同向）
         lens=[0.0752, 0.0240, 0.0018],        # 鏡頭中心（three.js 座標，公尺）
         size=[float(v) for v in (qmax - qmin)], bmin=[float(v) for v in qmin], bmax=[float(v) for v in qmax])
json.dump(D, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('匯出 %d 塊、%d 頂點、%d 三角形、%d 種材質；%.0f KB' % (len(parts), tot_v, tot_t, len(mats), os.path.getsize(OUT) / 1024))
print('群組：', sorted(set(p['g'] for p in parts)), '轉軸：', pivots)
print('範圍（three.js，公尺）：', [round(float(v), 4) for v in qmin], [round(float(v), 4) for v in qmax])
