# -*- coding: utf-8 -*-
"""DJI Neo 2 外觀模型（參數化建模腳本）

座標：X 向前（鏡頭那端）、Y 向左、Z 向上。Z=0 是機腹最低點，原點在四顆馬達中心的正下方。
腳本裡的數字全部是 mm，寫進 Blender 時乘 0.001 變成公尺（模型是真實大小）。

用法：
    blender -b -P blender/建模.py -- DJI_Neo_2.blend 驗算/驗算.json

數字來源（詳見 README.md）：
    官方規格    147×171×41 mm（含槳葉保護罩、不含圖傳模組）、167×171×54 mm（含圖傳模組）、槳 55.9 mm
    官方說明書  v1.2 第 17 頁「部件名稱」底視圖：馬達間距、機身長寬、護罩外形都從這張圖量
    其餘        照評測照片的比例估的（腳本裡標「估」）
"""
import bpy, bmesh, math, json, sys, os
from math import sin, cos, pi, radians, sqrt, atan2, copysign, hypot
from mathutils import Vector, Matrix

MM = 0.001

# ───────────────────────── 主要尺寸 ─────────────────────────
OFFICIAL = dict(長=147.0, 寬=171.0, 高=41.0, 加模組長=167.0, 加模組高=54.0, 槳直徑=55.9)

CX, CY = 32.6, 48.7          # 馬達中心（±CX, ±CY），說明書底視圖量的
RB = OFFICIAL['寬'] / 2 - CY  # 護罩外緣（防撞帶）半徑 36.8，讓總寬剛好 171
X_REAR = -(CX + RB)           # 護罩最後端 -69.4
X_FRONT = OFFICIAL['長'] + X_REAR   # 護罩前角耳朵尖端 +77.6，讓總長剛好 147
WAIST_Y = 74.2               # 前後護罩中間腰身最窄處的 Y（底視圖量的）
PROP_R = OFFICIAL['槳直徑'] / 2
PROP_Z = 27.5                # 槳葉中心高度（估）
CAGE_Z0, CAGE_Z1 = 12.5, 38.2   # 護罩下圈底、上圈頂（照側面照片估）
BUMP_Z0, BUMP_Z1 = 22.3, 30.6   # 防撞帶（最外面那一圈厚帶）的上下緣（照側面照片估）
BODY_TOP = OFFICIAL['高']       # 機身最高點 41

ROTORS = [('左前', CX, CY, 1), ('右前', CX, -CY, -1), ('左後', -CX, CY, -1), ('右後', -CX, -CY, 1)]

# ───────────────────────── 小工具 ─────────────────────────
def interp_table(tbl):
    """不會過衝的分段三次內插。tbl 每列 (x, v1, v2, ...)。"""
    xs = [r[0] for r in tbl]
    nk = len(tbl[0]) - 1

    def slope(j, k):
        if j <= 0 or j >= len(xs) - 1:
            return None
        dl = (tbl[j][k] - tbl[j - 1][k]) / (xs[j] - xs[j - 1])
        dr = (tbl[j + 1][k] - tbl[j][k]) / (xs[j + 1] - xs[j])
        return 0.0 if dl * dr <= 0 else 2 * dl * dr / (dl + dr)

    def f(x):
        x = min(max(x, xs[0]), xs[-1])
        i = 0
        while i < len(xs) - 2 and x > xs[i + 1]:
            i += 1
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        t2, t3 = t * t, t * t * t
        out = []
        for k in range(1, nk + 1):
            y0, y1 = tbl[i][k], tbl[i + 1][k]
            d = (y1 - y0) / h
            m0, m1 = slope(i, k), slope(i + 1, k)
            if m0 is None: m0 = d
            if m1 is None: m1 = d
            out.append((2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0
                       + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1)
        return out
    return f


def get_coll(name, parent=None):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return c


def make_mat(name, color, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = None
    for n in nt.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            b = n
    if b is None:
        nt.nodes.clear()
        b = nt.nodes.new('ShaderNodeBsdfPrincipled')
        o = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(b.outputs['BSDF'], o.inputs['Surface'])
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = (*emit, 1.0)
        b.inputs['Emission Strength'].default_value = emit_strength
    if coat:
        b.inputs['Coat Weight'].default_value = 0.35 * coat
        b.inputs['Coat Roughness'].default_value = 0.05
        try:
            b.inputs['Specular IOR Level'].default_value = 0.3
        except Exception:
            pass
    m.diffuse_color = (*color, 1.0)
    m.roughness = rough
    return m


def obj_from_bm(name, bm, material, coll, sharp=40.0, mats=None):
    bmesh.ops.scale(bm, vec=(MM, MM, MM), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=radians(sharp))
    except Exception:
        pass
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    for m in (mats or [material]):
        me.materials.append(m)
    return ob


def bm_append(dst, src, matrix=None):
    if matrix is not None:
        bmesh.ops.transform(src, matrix=matrix, verts=src.verts)
    me = bpy.data.meshes.new('_tmp')
    src.to_mesh(me)
    src.free()
    dst.from_mesh(me)
    bpy.data.meshes.remove(me)


def rbox(x0, x1, y0, y1, z0, z1, r=0.0, seg=3):
    """圓角方塊。"""
    if x0 > x1: x0, x1 = x1, x0
    if y0 > y1: y0, y1 = y1, y0
    if z0 > z1: z0, z1 = z1, z0
    bm = bmesh.new()
    M = Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=M)
    if r > 0:
        r = min(r, 0.48 * min(x1 - x0, y1 - y0, z1 - z0))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5, affect='EDGES')
    return bm


def cyl(p0, p1, r, seg=32, r2=None):
    """兩點之間的圓柱（或圓錐台）。"""
    bm = bmesh.new()
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=(r if r2 is None else r2), depth=d.length)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p0 + p1) / 2) @ rot, verts=bm.verts)
    return bm


def sphere(c, r, sx=1.0, sy=1.0, sz=1.0, seg=24):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r,
                              matrix=Matrix.Translation(c) @ Matrix.Diagonal((sx, sy, sz, 1.0)))
    return bm


def sweep(bm, frames, profile, closed=False):
    """把截面 profile [(外推量, z)...] 沿著 frames [((x,y),(nx,ny))...] 掃出實體。"""
    rows = []
    for (p, n) in frames:
        rows.append([bm.verts.new((p[0] + n[0] * a, p[1] + n[1] * a, z)) for (a, z) in profile])
    m, N = len(profile), len(rows)
    for i in (range(N) if closed else range(N - 1)):
        A, B = rows[i], rows[(i + 1) % N]
        for j in range(m):
            k = (j + 1) % m
            bm.faces.new((A[j], A[k], B[k], B[j]))
    if not closed:
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])


def circle_frames(c, a0=0.0, a1=360.0, step=3.0, r=0.0):
    full = abs(a1 - a0) >= 359.999
    n = max(2, int(round(abs(a1 - a0) / step)))
    out = []
    for i in range(n if full else n + 1):
        a = radians(a0 + (a1 - a0) * i / n)
        out.append(((c[0] + r * cos(a), c[1] + r * sin(a)), (cos(a), sin(a))))
    return out


def ring(bm, c, r0, r1, z0, z1, step=3.0):
    sweep(bm, circle_frames(c, step=step), [(r0, z0), (r1, z0), (r1, z1), (r0, z1)], closed=True)


def bar(bm, p0, p1, w, h, up=(0, 0, 1)):
    """兩點之間的方桿（寬 w、厚 h）。"""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    side = d.cross(Vector(up))
    if side.length < 1e-6:
        side = Vector((1, 0, 0))
    side.normalize()
    upv = side.cross(d).normalized()
    cs = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    A = [bm.verts.new(p0 + side * a + upv * b) for a, b in cs]
    B = [bm.verts.new(p1 + side * a + upv * b) for a, b in cs]
    for j in range(4):
        k = (j + 1) % 4
        bm.faces.new((A[j], A[k], B[k], B[j]))
    bm.faces.new(A[::-1])
    bm.faces.new(B)


def prism(bm, pts, z0, z1):
    """多邊形往上拉成柱體。"""
    A = [bm.verts.new((x, y, z0)) for x, y in pts]
    B = [bm.verts.new((x, y, z1)) for x, y in pts]
    n = len(pts)
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new((A[j], A[k], B[k], B[j]))
    bm.faces.new(A[::-1])
    bm.faces.new(B)


def polar(c, r, a_deg, z):
    a = radians(a_deg)
    return (c[0] + r * cos(a), c[1] + r * sin(a), z)


# ───────────────────────── 機身截面 ─────────────────────────
# 每一站：X、上半寬、下半寬、底 z、頂 z、圓角指數 n（超橢圓，越大越方）
# 長寬照說明書底視圖（機身尾端 -66.5、肚子寬約 34）；高度照正面、側面照片估。
HULL_TAB = [
    (-66.5, 17.0, 15.0, 9.5, 34.8, 4.0),
    (-58.0, 17.6, 15.4, 8.5, 35.9, 4.5),
    (-50.0, 18.5, 16.3, 4.6, 38.1, 5.0),
    (-40.0, 18.9, 16.8, 2.4, 39.0, 5.0),
    (-25.0, 19.3, 17.1, 1.5, 39.7, 5.0),
    (0.0, 19.5, 17.1, 1.5, 40.2, 5.0),
    (25.0, 19.5, 17.1, 1.5, 40.48, 5.0),
    (40.0, 19.5, 17.0, 2.4, 40.48, 5.0),
    (48.0, 19.3, 16.8, 4.2, 40.2, 4.6),
    (56.0, 18.9, 16.6, 7.0, 38.9, 4.2),
    (62.0, 18.6, 16.6, 10.5, 37.0, 4.0),
    (68.0, 18.3, 16.9, 15.0, 34.2, 3.6),
    (72.0, 18.0, 17.2, 18.5, 32.0, 3.2),
]
_hull = interp_table(HULL_TAB)
XR0, XTIP_V, XEND = -58.0, -67.5, -66.5   # 尾端收圓：從 XR0 開始縮，縮到 XEND 留一塊平面放 USB-C
ZEC = 24.0
X_BULK, X_NOSE = 51.0, 72.0               # 機身筒狀部分到 X_BULK 為止，再往前是左右兩支叉臂（到 X_NOSE）
NOTCH_W = 14.5                            # 叉臂中間缺口的半寬（說明書底視圖量的）
PANEL = 0.3                               # 電池、上蓋比機身凸出的量（做出分件線）


def sec_raw(X, th):
    wt, wb, zb, zt, n = _hull(X)
    if X < XR0:
        u = (XR0 - X) / (XR0 - XTIP_V)
        f = sqrt(max(0.0, 1 - u * u))
        wt *= f
        wb *= f
        zb = ZEC + (zb - ZEC) * f
        zt = ZEC + (zt - ZEC) * f
    c, s = cos(th), sin(th)
    e = 2.0 / n
    sy = copysign(abs(c) ** e, c)
    sz = copysign(abs(s) ** e, s)
    zc, hz = (zb + zt) / 2, (zt - zb) / 2
    w = wb + (wt - wb) * (sz + 1) / 2
    return w * sy, zc + hz * sz


def lip_shift(X, z):
    return 0.0


def sec_normal(X, th):
    y1, z1 = sec_raw(X, th - 1e-3)
    y2, z2 = sec_raw(X, th + 1e-3)
    ty, tz = y2 - y1, z2 - z1
    L = hypot(ty, tz) or 1.0
    return tz / L, -ty / L


def hull_pt(X, th, off=0.0):
    y, z = sec_raw(X, th)
    if off:
        ny, nz = sec_normal(X, th)
        y += ny * off
        z += nz * off
    return Vector((X + lip_shift(X, z), y, z))


def theta_for_y(X, y, lower=False):
    """給 y 找角度（預設找上半部，lower=True 找下半部）。"""
    ya = abs(y)
    a, b = (0.0, pi / 2) if not lower else (0.0, -pi / 2)
    for _ in range(40):
        m = (a + b) / 2
        if sec_raw(X, m)[0] > ya:
            a = m
        else:
            b = m
    th = (a + b) / 2
    return th if y >= 0 else pi - th


def theta_for_z_side(X, z):
    """側面（+Y 那邊）：給 z 找角度。"""
    a, b = -pi / 2, pi / 2
    for _ in range(40):
        m = (a + b) / 2
        if sec_raw(X, m)[1] < z:
            a = m
        else:
            b = m
    return (a + b) / 2


def side_y(X, z):
    return sec_raw(X, theta_for_z_side(X, z))[0]


def surf_frame(X, th, off=0.0):
    """表面上一點和它的單位法線。"""
    p = hull_pt(X, th, off)
    du = hull_pt(X + 0.05, th, off) - hull_pt(X - 0.05, th, off)
    dv = hull_pt(X, th + 2e-3, off) - hull_pt(X, th - 2e-3, off)
    n = dv.cross(du)          # 朝外
    n.normalize()
    return p, n


# ───────────────────────── 機身 ─────────────────────────
def build_hull(M, coll):
    bm = bmesh.new()
    NTH = 96
    ths = [2 * pi * j / NTH for j in range(NTH)]
    Xs = [XR0 - (XR0 - XEND) * sin(radians(a)) for a in (90, 78, 66, 54, 42, 30, 20, 10)]
    x = XR0
    while x < X_BULK - 1e-6:
        Xs.append(x)
        x += 1.25
    Xs.append(X_BULK)
    rings = [[bm.verts.new(hull_pt(X, th)) for th in ths] for X in Xs]
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for j in range(NTH):
            k = (j + 1) % NTH
            bm.faces.new((A[j], A[k], B[k], B[j]))
    bm.faces.new(rings[0][::-1])           # 尾端平面
    f = bm.faces.new(rings[-1])            # 雲台後面的隔板（深色）
    f.material_index = 1
    return obj_from_bm('機身', bm, None, coll, mats=[M['機身灰'], M['艙內黑']])


def notch_half(X, top=True):
    """叉臂中間缺口的半寬：俯視是 U 形（上面圓一點、下面方一點）。"""
    s = (X - X_BULK) / (X_NOSE - X_BULK)
    k = 0.42 if top else 0.2
    w = NOTCH_W if top else NOTCH_W - 0.5
    if s <= 0:
        return 0.0
    if s >= k:
        return w
    return w * sqrt(1 - (1 - s / k) ** 2)


def build_prongs(M, coll):
    """機頭左右兩支叉臂：外面順著機身曲面，往前一路變矮，接到螢幕／光達那兩塊。"""
    Xs = []
    x = X_BULK
    while x < X_NOSE - 0.3:
        Xs.append(x)
        x += 0.7
    Xs += [X_NOSE - 0.25, X_NOSE]
    NJ = 30
    objs = []
    for side in (1, -1):
        def tl(X, side=side):
            t1 = theta_for_y(X, notch_half(X, True))
            t0 = theta_for_y(X, notch_half(X, False), lower=True)
            if X > X_NOSE - 3.0:                       # 尖端收圓
                f = sqrt(max(0.02, 1 - ((X - (X_NOSE - 3.0)) / 3.0) ** 2))
                mid = (t0 + t1) / 2
                t0, t1 = mid + (t0 - mid) * f, mid + (t1 - mid) * f
            out = [t0 + (t1 - t0) * j / NJ for j in range(NJ + 1)]
            return out if side > 0 else [pi - t for t in out]
        objs.append(build_patch('機頭叉臂_' + ('左' if side > 0 else '右'), Xs, tl, M['機身灰'], coll, off_out=0.0, off_in=-3.0))
    return objs


def build_patch(name, Xs, th_list_fn, mat, coll, off_out=PANEL, off_in=-0.8):
    """貼在機身表面、略微凸出的一片蓋板（電池、上蓋）。"""
    bm = bmesh.new()
    outer, inner = [], []
    for X in Xs:
        tl = th_list_fn(X)
        outer.append([bm.verts.new(hull_pt(X, th, off_out)) for th in tl])
        inner.append([bm.verts.new(hull_pt(X, th, off_in)) for th in tl])
    nj = len(outer[0]) - 1
    for i in range(len(Xs) - 1):
        for j in range(nj):
            bm.faces.new((outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]))
            bm.faces.new((inner[i][j], inner[i + 1][j], inner[i + 1][j + 1], inner[i][j + 1]))
        for j in (0, nj):
            bm.faces.new((outer[i][j], outer[i + 1][j], inner[i + 1][j], inner[i][j]))
    for i in (0, len(Xs) - 1):
        for j in range(nj):
            bm.faces.new((outer[i][j], outer[i][j + 1], inner[i][j + 1], inner[i][j]))
    return obj_from_bm(name, bm, mat, coll)


BAT_X0, BAT_X1 = -53.6, 31.3     # 電池前後緣（俯視照片量的）
BAT_W = 16.3                     # 電池半寬
BAT_RF, BAT_RR = 4.0, 8.0        # 前、後圓角


def bat_halfwidth(X):
    w = BAT_W - 1.6 * max(0.0, min(1.0, (5.0 - X) / 55.0))    # 往後略收窄
    d = BAT_X1 - X
    if d < BAT_RF:
        w = w - BAT_RF + sqrt(max(0.0, BAT_RF ** 2 - (BAT_RF - d) ** 2))
    d = X - BAT_X0
    if d < BAT_RR:
        w = w - BAT_RR + sqrt(max(0.0, BAT_RR ** 2 - (BAT_RR - d) ** 2))
    return w


def build_battery(M, coll):
    Xs = [BAT_X0 + BAT_RR * (1 - cos(radians(a))) for a in range(0, 91, 10)]
    x = Xs[-1] + 1.5
    x_end = BAT_X1 - BAT_RF
    while x < x_end - 0.5:
        Xs.append(x)
        x += 1.5
    Xs += [BAT_X1 - BAT_RF * (1 - cos(radians(a))) for a in range(90, -1, -10)]
    NJ = 28

    def tl(X):
        w = bat_halfwidth(X)
        return [theta_for_y(X, w * (1 - 2 * j / NJ)) for j in range(NJ + 1)]
    return build_patch('電池', Xs, tl, M['機身灰'], coll)


def top_pt(X, y, lift=0.0):
    th = theta_for_y(X, y)
    return hull_pt(X, th, PANEL + lift)


def add_text(name, body, size, matrix_mm, mat, coll, extrude=0.04, shear=0.0, spacing=1.0):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body
    cu.size = size * MM
    cu.extrude = extrude * MM
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.shear = shear
    cu.space_character = spacing
    cu.materials.append(mat)
    ob = bpy.data.objects.new(name, cu)
    coll.objects.link(ob)
    m = matrix_mm.copy()
    m.translation = m.translation * MM
    ob.matrix_world = m
    return ob


def frame_matrix(p, x_axis, n):
    """文字的位置矩陣：字往 x_axis 方向寫，正面朝法線 n。"""
    n = Vector(n).normalized()
    x = Vector(x_axis)
    x = (x - n * x.dot(n)).normalized()
    y = n.cross(x)
    R = Matrix((x, y, n)).transposed().to_4x4()
    R.translation = Vector(p)
    return R


def build_body_details(M, coll_body, coll_mark, coll_sense):
    objs = []
    # ── 電池上的電源鍵、電量燈、標誌 ──
    bx, by = 21.4, 7.0
    bm = bmesh.new()
    z = top_pt(bx, by).z
    bm_append(bm, rbox(bx - 2.9, bx + 2.9, by - 4.4, by + 4.4, z - 0.5, z + 0.22, r=0.2))
    objs.append(obj_from_bm('電源鍵', bm, M['按鍵灰'], coll_body))
    bm = bmesh.new()
    ring_bm = rbox(bx - 3.25, bx + 3.25, by - 4.75, by + 4.75, z - 0.5, z + 0.06, r=0.05)
    bm_append(bm, ring_bm)
    objs.append(obj_from_bm('電源鍵外框', bm, M['縫黑'], coll_body))
    for i in range(4):
        y = 0.6 - 2.9 * i
        p = top_pt(bx, y)
        bm = cyl((p.x, p.y, p.z - 0.3), (p.x, p.y, p.z + 0.08), 0.6, seg=16)
        objs.append(obj_from_bm(f'電量燈{i + 1}', bm, M['綠燈'] if i != 2 else M['燈滅'], coll_body))
    p, n = surf_frame(-33.5, pi / 2, PANEL + 0.03)
    objs.append(add_text('標誌_dji_電池', 'dji', 7.2, frame_matrix(p, (0, -1, 0), n), M['標誌白'], coll_mark, shear=0.25, spacing=0.9))
    p, n = surf_frame(41.0, radians(47), 0.04)
    objs.append(add_text('標示_NEO2', 'NEO 2', 3.0, frame_matrix(p, (-1, 0, 0), n), M['印字灰'], coll_mark, spacing=1.15))

    # ── 電池卡扣（兩側，腰身那裡）──
    for s in (1, -1):
        bm = bmesh.new()
        yy = side_y(1.0, 34.5)
        bm_append(bm, rbox(-3.5, 11.5, s * (yy - 1.5), s * (yy + 0.9), 30.5, 38.0, r=0.8))
        for k in range(7):
            x = -2.0 + 2.0 * k
            bm_append(bm, rbox(x - 0.45, x + 0.45, s * (yy + 0.6), s * (yy + 1.35), 31.3, 37.2, r=0.15, seg=1))
        objs.append(obj_from_bm('電池卡扣_' + ('左' if s > 0 else '右'), bm, M['按鍵灰'], coll_body))

    # ── 機身側面：散熱孔、起飛鍵、切換鍵 ──
    def side_box(x0, x1, z0, z1, s, out=0.45, r=0.5):
        yy = side_y((x0 + x1) / 2, (z0 + z1) / 2)
        return rbox(x0, x1, s * (yy - 0.8), s * (yy + out), z0, z1, r=r)
    bm = bmesh.new()
    for xc in (38, 29, 20):
        bm_append(bm, side_box(xc - 3.3, xc + 3.3, 7.6, 10.2, 1, out=0.12, r=0.9))
    for xc in (38, 29, 20, 11, 2, -7):
        bm_append(bm, side_box(xc - 3.3, xc + 3.3, 7.6, 10.2, -1, out=0.12, r=0.9))
    objs.append(obj_from_bm('散熱孔', bm, M['網黑'], coll_body))
    bm = bmesh.new()
    bm_append(bm, side_box(-2.5, 7.5, 7.4, 11.4, 1, out=0.7, r=1.0))
    objs.append(obj_from_bm('起飛鍵', bm, M['按鍵灰'], coll_body))
    bm = bmesh.new()
    bm_append(bm, side_box(-12.2, -5.2, 7.6, 11.2, 1, out=0.6, r=0.9))
    bm_append(bm, side_box(-20.2, -13.2, 7.6, 11.2, 1, out=0.6, r=0.9))
    objs.append(obj_from_bm('切換鍵', bm, M['按鍵灰'], coll_body))

    # ── 肚子：散熱條、螺絲、下視紅外線、下視魚眼 ──
    bm = bmesh.new()
    for k in range(7):                      # 說明書底視圖畫了 7 條，從 X=-35 到 +44.6
        y = -9.0 + 3.0 * k
        bm_append(bm, rbox(-35.0, 44.6, y - 0.6, y + 0.6, 0.0, 4.8, r=0.25, seg=1))
    objs.append(obj_from_bm('肚子散熱條', bm, M['機身灰'], coll_body))
    bm = bmesh.new()
    for sx, sy in ((40.5, 13.2), (40.5, -13.2), (-31.5, 14.6), (-31.5, -14.6)):
        zb = sec_raw(sx, theta_for_y(sx, sy, lower=True))[1]
        bm_append(bm, cyl((sx, sy, zb - 0.12), (sx, sy, zb + 0.6), 1.15, seg=16))
    objs.append(obj_from_bm('肚子螺絲', bm, M['縫黑'], coll_body))
    p, n = surf_frame(-38.6, -pi / 2)
    bm = bmesh.new()
    bm_append(bm, rbox(p.x - 2.2, p.x + 2.2, -3.6, 3.6, p.z - 0.25, p.z + 0.5, r=0.2))
    objs.append(obj_from_bm('下視紅外線_視窗', bm, M['玻璃黑'], coll_sense))
    bm = bmesh.new()
    for s in (1, -1):
        bm_append(bm, cyl((p.x, s * 1.5, p.z - 0.32), (p.x, s * 1.5, p.z + 0.2), 1.1, seg=20))
    objs.append(obj_from_bm('下視紅外線_元件', bm, M['鏡片'], coll_sense))
    objs += fisheye('下視魚眼', -56.6, -pi / 2, M, coll_sense)
    objs += fisheye('上視魚眼', -60.3, pi / 2, M, coll_sense)

    # ── 尾端 USB-C ──
    bm = bmesh.new()
    bm_append(bm, rbox(XEND - 0.12, XEND + 1.0, -4.4, 4.4, 22.4, 25.6, r=1.4))
    objs.append(obj_from_bm('USB-C', bm, M['艙內黑'], coll_body))
    return objs


def fisheye(name, X, th, M, coll):
    p, n = surf_frame(X, th)
    if (th > 0 and n.z < 0) or (th < 0 and n.z > 0):
        n = -n
    a = cyl(p - n * 0.6, p + n * 0.7, 5.7, seg=40)
    o1 = obj_from_bm(name + '_座', a, M['艙內黑'], coll)
    b = sphere(Vector((0, 0, 0)), 3.6, sz=0.62)
    rot = Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()
    bmesh.ops.transform(b, matrix=Matrix.Translation(p + n * 0.55) @ rot, verts=b.verts)
    o2 = obj_from_bm(name + '_鏡片', b, M['鏡片'], coll)
    return [o1, o2]


# ───────────────────────── 機頭兩側：螢幕、光達 ─────────────────────────
POD_X0, POD_X1 = 61.5, 70.6
POD_Y0, POD_Y1 = 17.0, 45.5
POD_Z0, POD_Z1 = 19.5, 31.5


def build_pods(M, coll_body, coll_sense, coll_mark):
    objs = []
    bm = bmesh.new()
    for s in (1, -1):
        bm_append(bm, rbox(POD_X0, POD_X1, s * POD_Y0, s * POD_Y1, POD_Z0, POD_Z1, r=2.4))
        # 機身側面往外掃到感測艙後面的三角肩
        prism(bm, [(46.0, s * 17.6), (62.0, s * 17.6), (62.0, s * 36.0), (58.5, s * 31.0)], 21.0, 30.3)
    objs.append(obj_from_bm('前緣感測艙', bm, M['機身灰'], coll_body))
    xf = POD_X1
    z0, z1 = 21.3, 29.7
    bm = rbox(xf - 0.6, xf + 0.3, -42.8, -20.2, z0, z1, r=0.28)
    objs.append(obj_from_bm('螢幕', bm, M['玻璃黑'], coll_sense))
    bm = rbox(xf - 0.6, xf + 0.3, 20.2, 36.6, z0, z1, r=0.28)
    objs.append(obj_from_bm('前視光達_視窗', bm, M['光達窗'], coll_sense))
    bm = rbox(xf - 0.6, xf + 0.3, 38.4, 42.6, z0 + 1.2, z1 - 1.2, r=0.28)
    objs.append(obj_from_bm('狀態指示燈_視窗', bm, M['玻璃黑'], coll_sense))
    bm = rbox(xf + 0.28, xf + 0.36, 39.8, 41.2, 24.0, 27.0, r=0.03, seg=1)
    objs.append(obj_from_bm('狀態指示燈', bm, M['紅燈'], coll_sense))
    # 螢幕上的字（照 Digital Camera World 評測照片：SelfieShot / 3 Shots 1 Set）
    R = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_4x4()     # 字往 +Y 寫、朝 +X
    for txt, zc, size in (('SelfieShot', 27.3, 2.5), ('3 Shots  1 Set', 23.6, 2.3)):
        m = R.copy()
        m.translation = Vector((xf + 0.33, -31.5, zc))
        objs.append(add_text('螢幕字_' + txt.split()[0], txt, size, m, M['螢幕字'], coll_mark, extrude=0.01))
    return objs


# ───────────────────────── 雲台相機 ─────────────────────────
GIM = Vector((65.0, 0.0, 24.0))     # 俯仰軸位置


def build_gimbal(M, coll):
    # 會跟著俯仰轉的：相機頭、鏡頭
    bm = bmesh.new()
    bm_append(bm, rbox(60.0, 73.0, -10.5, 7.0, 15.4, 32.6, r=3.6, seg=4))
    bm_append(bm, cyl((72.5, -1.8, 24.0), (74.2, -1.8, 24.0), 6.6, seg=48))
    head = obj_from_bm('相機頭', bm, M['雲台黑'], coll)
    bm = bmesh.new()
    bm_append(bm, cyl((74.0, -1.8, 24.0), (74.3, -1.8, 24.0), 5.5, seg=48))
    glass = obj_from_bm('鏡頭玻璃', bm, M['玻璃黑'], coll)
    bm = bmesh.new()
    bm_append(bm, cyl((74.28, -1.8, 24.0), (74.4, -1.8, 24.0), 4.1, seg=48, r2=3.5))
    bm_append(bm, sphere(Vector((74.3, -1.8, 24.0)), 3.0, sx=0.22, seg=32))
    lens = obj_from_bm('鏡頭鏡片', bm, None, coll, mats=[M['艙內黑'], M['鏡片']])
    for poly in lens.data.polygons:        # 外圈消光黑、中間是鏡片
        c = poly.center / MM
        poly.material_index = 1 if hypot(c.y + 1.8, c.z - 24.0) < 3.05 else 0
    # 不跟著俯仰轉的：俯仰馬達、橫滾馬達、支臂、上蓋
    bm = bmesh.new()
    bm_append(bm, cyl((65.0, 6.8, 24.0), (65.0, 12.8, 24.0), 7.3, seg=40))         # 俯仰馬達（機體左側）
    bm_append(bm, cyl((65.0, -10.3, 24.0), (65.0, -12.4, 24.0), 4.6, seg=32))       # 右側軸承
    bm_append(bm, rbox(51.5, 67.5, 12.4, 14.4, 18.5, 29.5, r=0.9))                 # 左支臂
    bm_append(bm, rbox(51.5, 65.5, -14.0, -12.2, 20.0, 28.0, r=0.7))               # 右支臂
    bm_append(bm, cyl((50.5, 0.0, 24.0), (58.0, 0.0, 24.0), 8.6, seg=40))          # 橫滾馬達
    bm_append(bm, rbox(50.6, 55.0, -14.0, 14.4, 19.5, 28.5, r=0.9))                # 後橫樑
    yoke = obj_from_bm('雲台支架', bm, M['雲台黑'], coll)
    bm = bmesh.new()
    bm_append(bm, rbox(56.0, 67.0, -10.5, 10.5, 32.9, 35.4, r=1.2))
    for k in range(7):
        y = -7.2 + 2.4 * k
        bm_append(bm, rbox(57.3, 66.0, y - 0.45, y + 0.45, 35.1, 36.2, r=0.15, seg=1))
    cover = obj_from_bm('雲台上蓋', bm, M['雲台黑'], coll)
    # 俯仰用的空物件：轉它的 Y 軸，相機就跟著抬頭低頭
    e = bpy.data.objects.new('雲台俯仰軸', None)
    e.empty_display_type = 'ARROWS'
    e.empty_display_size = 0.01
    e.location = GIM * MM
    coll.objects.link(e)
    bpy.context.view_layer.update()
    for o in (head, glass, lens):
        o.parent = e
        o.matrix_parent_inverse = e.matrix_world.inverted()
    return [yoke, cover, e], [head, glass, lens]


# ───────────────────────── 護罩 ─────────────────────────
def guard_path():
    """左側護罩防撞帶的走線（從機頭旁邊繞到機尾旁邊），回傳 [((x,y),(nx,ny))...]"""
    Cf, Cr = (CX, CY), (-CX, CY)
    wy = WAIST_Y - CY
    rf = (CX ** 2 + wy ** 2 - RB ** 2) / (2 * (RB - wy))     # 腰身內凹圓弧半徑
    h = wy + rf
    Fc = (0.0, CY + h)
    aw = math.degrees(atan2(h, CX))                           # 圓弧和內凹弧相切的角度（從後方算）
    fr = []
    xf = CX + RB
    y = 19.0
    while y < CY - 1.0:                                        # 1 機頭旁的橫桿
        fr.append(((xf, y), (1.0, 0.0)))
        y += 4.0
    fr += circle_frames(Cf, 0.0, 180.0 - aw, step=3.0, r=RB)   # 2 前護罩外弧
    n = 14
    a0, a1 = -aw, -(180.0 - aw)
    for i in range(1, n):                                      # 3 腰身內凹弧
        a = radians(a0 + (a1 - a0) * i / n)
        fr.append(((Fc[0] + rf * cos(a), Fc[1] + rf * sin(a)), (-cos(a), -sin(a))))
    fr += circle_frames(Cr, aw, 200.0, step=3.0, r=RB)         # 4 後護罩外弧
    p0 = fr[-1][0]
    p1 = (-58.5, 18.5)
    d = Vector((p1[0] - p0[0], p1[1] - p0[1])).normalized()
    for i in range(1, 6):                                      # 5 收到機尾旁
        t = i / 5
        fr.append(((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t), (d.y, -d.x)))
    return fr, aw


def build_guard_left():
    """左側一整片護罩（前後兩個圓連成 8 字形）。結構照側面照片：
       上圈（細）在最上面、防撞帶（厚）在中間最外面、下圈（細）在最下面，中間用斜撐連起來。"""
    bm = bmesh.new()
    zt0, zt1 = CAGE_Z1 - 1.6, CAGE_Z1          # 上圈
    zb0, zb1 = CAGE_Z0, CAGE_Z0 + 1.8          # 下圈
    R_TOP, R_LOW = 30.0, 29.6
    path, aw = guard_path()
    # 防撞帶
    prof = [(-2.4, BUMP_Z0 + 0.5), (-0.7, BUMP_Z0), (0.0, BUMP_Z0 + 0.9), (0.0, BUMP_Z1 - 1.0), (-0.9, BUMP_Z1), (-2.4, BUMP_Z1 - 0.4)]
    sweep(bm, path, prof, closed=False)
    for name, cx, cy, _ in ROTORS:
        if cy < 0:
            continue
        c = (cx, cy)
        front = cx > 0
        # 上格柵：上圈＋中圈＋三支輻條，中間微微拱起
        ring(bm, c, R_TOP - 1.1, R_TOP + 1.0, zt0, zt1)
        ring(bm, c, 17.6, 19.2, zt0 + 0.9, zt1 + 0.9)
        bm_append(bm, cyl((cx, cy, zt0 + 1.3), (cx, cy, zt1 + 1.4), 2.7, seg=24))
        for a in (90, -30, 210):                 # 一支朝外，兩支朝機身前後斜
            bar(bm, polar(c, 1.0, a, zt1 + 0.55), polar(c, 18.4, a, zt1 + 0.2), 1.7, 1.4)
            bar(bm, polar(c, 18.4, a, zt1 + 0.2), polar(c, R_TOP - 0.4, a, zt1 - 0.75), 1.7, 1.4)
        # 下格柵：下圈＋馬達座＋十二支細輻條
        ring(bm, c, R_LOW - 1.0, R_LOW + 1.0, zb0, zb1)
        bm_append(bm, cyl((cx, cy, zb0), (cx, cy, zb0 + 2.3), 7.8, seg=40))
        for k in range(12):
            a = 30 * k
            bar(bm, polar(c, 7.2, a, zb0 + 0.8), polar(c, R_LOW - 0.6, a, zb0 + 0.8), 1.1, 1.2)
        # 外側：上圈→防撞帶、防撞帶→下圈的斜撐
        outer = (8, 32, 56, 80, 104, 124) if front else (56, 76, 100, 124, 148, 172, 196)
        for a in outer:
            bar(bm, polar(c, R_TOP + 0.3, a, zt0 + 0.5), polar(c, RB - 1.5, a, BUMP_Z1 - 0.6), 1.9, 1.6)
            bar(bm, polar(c, RB - 1.5, a, BUMP_Z0 + 0.6), polar(c, R_LOW + 0.2, a, zb0 + 1.0), 1.8, 1.5)
        # 內側（靠機身那半圈）：上圈和下圈之間的直撐
        inner = (165, 200, 235, 270, 305) if front else (225, 260, 295, 330, 5, 35)
        for a in inner:
            bar(bm, polar(c, R_LOW, a, zb0 + 0.9), polar(c, R_TOP, a, zt0 + 0.7), 1.6, 1.4)
    # 前後兩圈在腰身相接的地方
    bm_append(bm, rbox(-2.6, 2.6, CY - 5.5, CY + 5.5, zt0 + 0.1, zt1 - 0.1, r=0.5))
    bm_append(bm, rbox(-2.6, 2.6, CY - 5.0, CY + 5.0, zb0 + 0.1, zb1 - 0.1, r=0.5))
    bar(bm, (0.0, CY + 5.0, zt0 + 0.7), (0.0, WAIST_Y - 2.0, BUMP_Z1 - 0.8), 2.2, 1.6)
    bar(bm, (0.0, CY + 4.5, zb0 + 0.9), (0.0, WAIST_Y - 2.0, BUMP_Z0 + 0.8), 2.2, 1.6)
    bm_append(bm, rbox(-2.4, 2.4, WAIST_Y - 4.4, WAIST_Y - 0.9, BUMP_Z0 + 0.3, BUMP_Z1 - 0.3, r=0.6))
    # 腰身往機身接的連接片（上面那片，接在電池卡扣後面）
    prism(bm, [(2.0, 18.0), (2.2, CY - 5.0), (-2.6, CY - 5.0), (-9.5, 18.0)], zt0 - 0.9, zt1 - 0.5)
    # 前緣上橫桿（蓋在螢幕／光達上面，一路接到機頭）
    bm_append(bm, rbox(65.8, CX + RB, 15.5, CY + 3.0, POD_Z1 - 0.3, 34.2, r=1.0))
    bar(bm, (67.0, CY - 14.0, 33.6), polar((CX, CY), R_TOP + 0.4, 28, zt0 + 0.6), 2.0, 1.6)
    bar(bm, (67.0, CY - 30.0, 33.6), polar((CX, CY), R_TOP + 0.4, -42, zt0 + 0.6), 2.0, 1.6)
    # 前角的三角耳朵（有一根橫桿，俯視是 A 字形）
    tip = (X_FRONT - 0.8, 53.5)
    zc, hh = (BUMP_Z0 + BUMP_Z1) / 2 + 2.0, 5.0
    a_end = math.degrees(math.asin((61.0 - CY) / RB))
    pe = polar((CX, CY), RB - 0.6, a_end, 0)
    p_in = (CX + RB - 2.4, 45.5)
    bar(bm, (p_in[0], p_in[1], zc), (tip[0], tip[1], zc), 1.6, hh)
    bar(bm, (tip[0], tip[1], zc), (pe[0], pe[1], zc), 1.6, hh)
    m1 = ((p_in[0] + tip[0]) / 2, (p_in[1] + tip[1]) / 2)
    m2 = ((pe[0] + tip[0]) / 2, (pe[1] + tip[1]) / 2)
    bar(bm, (m1[0], m1[1], zc), (m2[0], m2[1], zc), 1.3, hh - 0.6)
    bm_append(bm, cyl((tip[0], tip[1], zc - hh / 2 - 0.15), (tip[0], tip[1], zc + hh / 2 + 0.15), 0.8, seg=20))
    return bm


def build_guards(M, coll):
    bm = build_guard_left()
    bm2 = bm.copy()
    bmesh.ops.scale(bm2, vec=(1, -1, 1), verts=bm2.verts)
    return [obj_from_bm('槳葉保護罩_左', bm, M['護罩灰'], coll),
            obj_from_bm('槳葉保護罩_右', bm2, M['護罩灰'], coll)]


# ───────────────────────── 機臂、馬達、槳 ─────────────────────────
ARM_Z = CAGE_Z0 + 3.4


def build_arms(M, coll):
    """馬達機臂：四支圓管從機身腰部斜著伸到馬達（說明書底視圖裡那四支粗桿）。"""
    bm = bmesh.new()
    for s in (1, -1):
        prism(bm, [(10.0, s * 16.5), (5.5, s * 33.0), (-5.5, s * 33.0), (-10.0, s * 16.5)], ARM_Z - 1.9, ARM_Z + 1.9)
        for sx in (1, -1):
            bm_append(bm, cyl((sx * 3.5, s * 31.5, ARM_Z), (sx * CX, s * CY, ARM_Z), 2.1, seg=20))
    return obj_from_bm('機臂', bm, M['機身灰'], coll)


def build_motor(M, coll, name, cx, cy):
    z0 = CAGE_Z0 + 2.3
    bm = bmesh.new()
    bm_append(bm, cyl((cx, cy, z0), (cx, cy, z0 + 1.8), 7.4, seg=40))
    bm_append(bm, cyl((cx, cy, z0 + 2.7), (cx, cy, z0 + 9.2), 7.0, seg=40))
    bm_append(bm, cyl((cx, cy, z0 + 9.2), (cx, cy, z0 + 10.0), 7.0, seg=40, r2=5.6))
    o1 = obj_from_bm('馬達_' + name, bm, M['雲台黑'], coll)
    bm = cyl((cx, cy, z0 + 1.7), (cx, cy, z0 + 2.8), 6.4, seg=40)
    o2 = obj_from_bm('馬達線圈_' + name, bm, M['銅'], coll)
    return [o1, o2]


def build_prop(M, coll, name, cx, cy, direction, phase):
    """三葉槳，直徑 55.9。direction=+1 俯視逆時針轉。物件原點在轉軸上，轉 Z 就會轉。
       葉片外形照俯視照片：越往外越寬、葉尖切平。"""
    bm = bmesh.new()
    chord = interp_table([(0.0, 4.6), (0.2, 7.2), (0.5, 11.0), (0.78, 13.2), (0.92, 13.0), (1.0, 11.6)])
    NS = 16
    for b in range(3):
        a0 = 2 * pi * b / 3 + radians(phase)
        rows = []
        for i in range(NS + 1):
            t = 1 - (1 - i / NS) ** 1.6
            r = 3.0 + (PROP_R - 3.0) * t
            c = chord(t)[0]
            beta = radians(32 - 20 * t)
            row = []
            for cf, camber in ((0.46, 0.0), (0.15, 0.3), (-0.2, 0.3), (-0.54, 0.0)):
                # 沿著圓弧擺，葉尖才會剛好落在半徑上
                da = direction * (cf * c * cos(beta) - 1.2 * t * t) / r
                z = cf * c * sin(beta) + camber
                row.append(bm.verts.new((r * cos(a0 + da), r * sin(a0 + da), z)))
            rows.append(row)
        for i in range(NS):
            for j in range(3):
                bm.faces.new((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]))
    bm_append(bm, cyl((0, 0, -2.6), (0, 0, 2.2), 3.5, seg=24))
    bm_append(bm, cyl((0, 0, 2.2), (0, 0, 2.6), 1.3, seg=12))
    ob = obj_from_bm('螺旋槳_' + name, bm, M['槳黑'], coll, sharp=60)
    ob.location = Vector((cx, cy, PROP_Z)) * MM
    sol = ob.modifiers.new('厚度', 'SOLIDIFY')
    sol.thickness = 0.7 * MM
    sol.offset = 0.0
    return ob


# ───────────────────────── 圖傳模組（選配）─────────────────────────
def build_transceiver(M, coll, coll_mark):
    objs = []
    x_back = X_FRONT - OFFICIAL['加模組長']       # 加模組後的最後端 -89.4
    bm = bmesh.new()
    bm_append(bm, rbox(-86.0, -65.5, -14.5, 14.5, 15.5, 35.0, r=4.0, seg=4))
    bm_append(bm, rbox(-68.0, -62.0, -8.5, 8.5, 18.0, 30.0, r=1.5))
    objs.append(obj_from_bm('圖傳模組', bm, M['護罩灰'], coll))
    bm = bmesh.new()
    for k in range(6):
        y = -7.5 + 3.0 * k
        bm_append(bm, rbox(-86.35, -85.6, y - 0.7, y + 0.7, 17.5, 27.0, r=0.3, seg=1))
    bm_append(bm, cyl((-76.0, 0.0, 34.9), (-76.0, 0.0, 35.25), 2.2, seg=24))
    objs.append(obj_from_bm('圖傳模組_散熱槽', bm, M['艙內黑'], coll))
    # 兩支天線：從模組後下角往上往外張開
    bm = bmesh.new()
    r = 2.6
    top_z = OFFICIAL['加模組高']
    for s in (1, -1):
        p0 = Vector((-79.83, s * 15.5, 26.0))
        d = Vector((-0.24, s * 0.42, 0.875)).normalized()
        # 長度：讓圓頭頂端剛好到官方總高 54
        L = (top_z - r - p0.z) / d.z
        p1 = p0 + d * L
        bm_append(bm, cyl((-79.83, s * 12.5, 26.0), (-79.83, s * 17.2, 26.0), 3.3, seg=28))
        bm_append(bm, cyl(p0, p1, r, seg=28))
        bm_append(bm, sphere(p1, r, seg=24))
    ant = obj_from_bm('圖傳天線', bm, M['雲台黑'], coll)
    objs.append(ant)
    m = Matrix.Rotation(-pi / 2, 4, 'Z')
    m.translation = Vector((-78.5, 0.0, 35.03))
    objs.append(add_text('標誌_dji_圖傳', 'dji', 4.2, m, M['印字灰'], coll_mark, shear=0.25, spacing=0.9))
    return objs, x_back


# ───────────────────────── 量尺寸 ─────────────────────────
def bbox_of(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type == 'MESH':
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            mw = ev.matrix_world
            for v in me.vertices:
                p = mw @ v.co
                for i in range(3):
                    lo[i] = min(lo[i], p[i])
                    hi[i] = max(hi[i], p[i])
            ev.to_mesh_clear()
        elif o.type == 'FONT':
            for c in o.bound_box:
                p = o.matrix_world @ Vector(c)
                for i in range(3):
                    lo[i] = min(lo[i], p[i])
                    hi[i] = max(hi[i], p[i])
    return lo / MM, hi / MM


# ───────────────────────── 主程式 ─────────────────────────
def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_blend = os.path.abspath(argv[0]) if len(argv) > 0 else os.path.abspath('DJI_Neo_2.blend')
    out_json = os.path.abspath(argv[1]) if len(argv) > 1 else None

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.length_unit = 'MILLIMETERS'

    M = dict(
        機身灰=make_mat('機身灰', (0.255, 0.265, 0.28), rough=0.55),
        護罩灰=make_mat('護罩灰', (0.265, 0.275, 0.29), rough=0.6),
        按鍵灰=make_mat('按鍵灰', (0.21, 0.22, 0.235), rough=0.5),
        縫黑=make_mat('縫黑', (0.06, 0.06, 0.065), rough=0.7),
        艙內黑=make_mat('艙內黑', (0.012, 0.012, 0.014), rough=0.6),
        雲台黑=make_mat('雲台黑', (0.022, 0.022, 0.025), rough=0.42),
        槳黑=make_mat('槳黑', (0.03, 0.03, 0.034), rough=0.5),
        網黑=make_mat('網黑', (0.02, 0.02, 0.022), rough=0.8),
        玻璃黑=make_mat('玻璃黑', (0.004, 0.004, 0.005), rough=0.06, coat=1.0),
        光達窗=make_mat('光達窗', (0.012, 0.004, 0.006), rough=0.06, coat=1.0),
        鏡片=make_mat('鏡片', (0.004, 0.006, 0.018), rough=0.04, coat=1.0),
        銅=make_mat('銅', (0.85, 0.36, 0.08), rough=0.35, metal=1.0),
        綠燈=make_mat('綠燈', (0.03, 0.6, 0.15), emit=(0.05, 1.0, 0.2), emit_strength=1.6),
        紅燈=make_mat('紅燈', (0.7, 0.03, 0.02), emit=(1.0, 0.04, 0.02), emit_strength=2.0),
        燈滅=make_mat('燈滅', (0.08, 0.09, 0.08), rough=0.4),
        標誌白=make_mat('標誌白', (0.85, 0.85, 0.85), rough=0.4),
        印字灰=make_mat('印字灰', (0.48, 0.49, 0.505), rough=0.5),
        螢幕字=make_mat('螢幕字', (0.9, 0.9, 0.9), emit=(1.0, 1.0, 1.0), emit_strength=1.6),
    )

    root_coll = get_coll('DJI Neo 2')
    c_body = get_coll('機身', root_coll)
    c_gim = get_coll('雲台相機', root_coll)
    c_guard = get_coll('槳葉保護罩', root_coll)
    c_power = get_coll('馬達與螺旋槳', root_coll)
    c_sense = get_coll('感測與顯示', root_coll)
    c_mark = get_coll('標示', root_coll)
    c_tx = get_coll('圖傳模組（選配）')
    c_txmark = get_coll('圖傳模組標示', c_tx)

    base = []
    base.append(build_hull(M, c_body))
    base.append(build_battery(M, c_body))
    base += build_prongs(M, c_body)
    base += build_body_details(M, c_body, c_mark, c_sense)
    base += build_pods(M, c_body, c_sense, c_mark)
    gim_fixed, gim_tilt = build_gimbal(M, c_gim)
    base += gim_fixed + gim_tilt
    base += build_guards(M, c_guard)
    base.append(build_arms(M, c_body))
    phases = dict(左前=12, 右前=47, 左後=80, 右後=28)
    for name, cx, cy, d in ROTORS:
        base += build_motor(M, c_power, name, cx, cy)
        base.append(build_prop(M, c_power, name, cx, cy, d, phases[name]))
    tx, x_back = build_transceiver(M, c_tx, c_txmark)

    # 全部掛在一個空物件底下，移動它就整台動
    rootobj = bpy.data.objects.new('DJI_Neo_2', None)
    rootobj.empty_display_size = 0.02
    root_coll.objects.link(rootobj)
    for o in base + tx:
        if o.parent is None:
            o.parent = rootobj
    bpy.context.view_layer.update()

    # ── 驗算 ──
    lo, hi = bbox_of([o for o in base if o.type != 'EMPTY'])
    lo2, hi2 = bbox_of([o for o in base + tx if o.type != 'EMPTY'])
    size = hi - lo
    size2 = hi2 - lo2
    tris = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in base + tx:
        if o.type == 'MESH':
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            me.calc_loop_triangles()
            tris += len(me.loop_triangles)
            ev.to_mesh_clear()
    prop = bpy.data.objects.get('螺旋槳_左前')
    prop_d = 2 * max(hypot(v.co.x, v.co.y) for v in prop.data.vertices) / MM
    tops = sorted(((bbox_of([o])[1].z, o.name) for o in base if o.type != 'EMPTY'), reverse=True)[:4]
    print('最高的物件', [(round(z, 2), n) for z, n in tops])
    wheelbase = 2 * hypot(CX, CY)
    rep = {
        '單位': 'mm',
        '機身含護罩_不含圖傳模組': {
            '模型': {'長': round(size.x, 2), '寬': round(size.y, 2), '高': round(size.z, 2)},
            '官方': {'長': OFFICIAL['長'], '寬': OFFICIAL['寬'], '高': OFFICIAL['高']},
            '差': {'長': round(size.x - OFFICIAL['長'], 2), '寬': round(size.y - OFFICIAL['寬'], 2), '高': round(size.z - OFFICIAL['高'], 2)},
            '範圍': {'X': [round(lo.x, 2), round(hi.x, 2)], 'Y': [round(lo.y, 2), round(hi.y, 2)], 'Z': [round(lo.z, 2), round(hi.z, 2)]},
        },
        '含圖傳模組': {
            '模型': {'長': round(size2.x, 2), '寬': round(size2.y, 2), '高': round(size2.z, 2)},
            '官方': {'長': OFFICIAL['加模組長'], '寬': OFFICIAL['寬'], '高': OFFICIAL['加模組高']},
            '差': {'長': round(size2.x - OFFICIAL['加模組長'], 2), '寬': round(size2.y - OFFICIAL['寬'], 2), '高': round(size2.z - OFFICIAL['加模組高'], 2)},
        },
        '螺旋槳直徑': {'模型': round(prop_d, 2), '官方': OFFICIAL['槳直徑']},
        '馬達位置': {'前後間距': 2 * CX, '左右間距': 2 * CY, '對角軸距': round(wheelbase, 1), '來源': '說明書 v1.2 第 17 頁底視圖量的，官方沒公布軸距'},
        '護罩防撞帶半徑': round(RB, 2),
        '物件數': len(base + tx),
        '三角面數': tris,
    }
    print('驗算', json.dumps(rep, ensure_ascii=False))
    if out_json:
        os.makedirs(os.path.dirname(out_json), exist_ok=True)
        with open(out_json, 'w', encoding='utf-8') as f:
            json.dump(rep, f, ensure_ascii=False, indent=2)

    # 圖傳模組預設不顯示（官方 147×171×41 是不含模組的尺寸）
    c_tx.hide_viewport = True
    c_tx.hide_render = True
    bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
    print('已存', out_blend)


main()
