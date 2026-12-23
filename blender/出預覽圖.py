# -*- coding: utf-8 -*-
"""DJI Neo 2 預覽圖（只出靜態圖，不出影片）

用法：
    blender -b DJI_Neo_2.blend -P blender/出預覽圖.py -- 預覽圖 [只出哪幾張，用逗號隔開] [取樣數] [寬度]
例：
    blender -b DJI_Neo_2.blend -P blender/出預覽圖.py -- 預覽圖
    blender -b DJI_Neo_2.blend -P blender/出預覽圖.py -- 預覽圖 01,05 32 1200
"""
import bpy, sys, os, math
from math import radians, pi
from mathutils import Vector

MM = 0.001
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if len(argv) > 0 else '預覽圖')
ONLY = [s for s in argv[1].split(',') if s] if len(argv) > 1 and argv[1] not in ('', 'all') else None
SAMPLES = int(argv[2]) if len(argv) > 2 else 64
WIDTH = int(argv[3]) if len(argv) > 3 else 1600
os.makedirs(OUT, exist_ok=True)

sc = bpy.context.scene

# ── 算圖設定 ──
sc.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = 'GPU'
except Exception as e:
    print('改用 CPU：', e)
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.render.film_transparent = False
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 92
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'

# ── 背景、燈、地板 ──
w = bpy.data.worlds.new('攝影棚')
try:
    w.use_nodes = True
except Exception:
    pass
bg = [n for n in w.node_tree.nodes if n.type == 'BACKGROUND'][0]
bg.inputs['Color'].default_value = (0.86, 0.87, 0.89, 1)
bg.inputs['Strength'].default_value = 0.45
sc.world = w


def add_light(name, loc, target, size, power, color=(1, 1, 1)):
    li = bpy.data.lights.new(name, 'AREA')
    li.shape = 'DISK'
    li.size = size * MM
    li.energy = power
    li.color = color
    ob = bpy.data.objects.new(name, li)
    sc.collection.objects.link(ob)
    ob.location = Vector(loc) * MM
    ob.rotation_euler = (Vector(target) * MM - ob.location).to_track_quat('-Z', 'Y').to_euler()
    return ob


LIGHTS_TOP = [
    add_light('主燈', (260, -300, 420), (0, 0, 20), 320, 2.0),
    add_light('補燈', (120, 380, 260), (0, 0, 20), 420, 0.8, (0.95, 0.97, 1.0)),
    add_light('輪廓燈', (-380, 60, 300), (0, 0, 20), 260, 1.4),
]
LIGHTS_BOTTOM = [
    add_light('底主燈', (260, -300, -300), (0, 0, 20), 320, 2.4),
    add_light('底補燈', (-200, 300, -300), (0, 0, 20), 420, 1.0),
]

gm = bpy.data.materials.new('地板')
try:
    gm.use_nodes = True
except Exception:
    pass
b = [n for n in gm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
b.inputs['Base Color'].default_value = (0.80, 0.81, 0.83, 1)
b.inputs['Roughness'].default_value = 0.55
me = bpy.data.meshes.new('地板')
S = 3.0
me.from_pydata([(-S, -S, 0), (S, -S, 0), (S, S, 0), (-S, S, 0)], [], [(0, 1, 2, 3)])
me.materials.append(gm)
ground = bpy.data.objects.new('地板', me)
sc.collection.objects.link(ground)

cam_data = bpy.data.cameras.new('相機')
cam = bpy.data.objects.new('相機', cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam_data.clip_start = 0.005
cam_data.clip_end = 20.0

tx = bpy.data.collections.get('圖傳模組（選配）')
tilt = bpy.data.objects.get('雲台俯仰軸')
props = [o for o in bpy.data.objects if o.name.startswith('螺旋槳_')]


def shot(name, loc, target, lens=70, ortho=None, aspect=0.66, module=False, bottom=False,
         roll=None, gimbal=0.0, floor=True):
    if ONLY and not any(name.startswith(k) for k in ONLY):
        return
    sc.render.resolution_x = WIDTH
    sc.render.resolution_y = int(WIDTH * aspect)
    sc.render.resolution_percentage = 100
    cam.location = Vector(loc) * MM
    if roll is None:
        cam.rotation_euler = (Vector(target) * MM - cam.location).to_track_quat('-Z', 'Y').to_euler()
    else:
        cam.rotation_euler = roll
    if ortho:
        cam_data.type = 'ORTHO'
        cam_data.ortho_scale = ortho * MM
    else:
        cam_data.type = 'PERSP'
        cam_data.lens = lens
    if tx:
        tx.hide_render = not module
        tx.hide_viewport = not module
    ground.hide_render = bottom or not floor
    for l in LIGHTS_TOP:
        l.hide_render = bottom
    for l in LIGHTS_BOTTOM:
        l.hide_render = not bottom
    if tilt:
        tilt.rotation_euler = (0, radians(gimbal), 0)
    sc.render.filepath = os.path.join(OUT, name + '.jpg')
    bpy.ops.render.render(write_still=True)
    print('已出', sc.render.filepath)


C = (2, 0, 19)
shot('01_前斜', (285, -250, 175), (0, -4, 16), lens=70)
shot('02_俯視', (4, 0, 700), C, lens=110, roll=(0, 0, -pi / 2), aspect=0.8)
shot('03_後斜', (-290, 235, 190), (-4, 0, 16), lens=70)
shot('04_側面', (0, -600, 30), (4, 0, 20.5), lens=115, aspect=0.4)
shot('05_正面', (600, 0, 30), (0, 0, 20.5), lens=115, aspect=0.4)
shot('06_底面', (255, -245, -250), (0, -4, 20), lens=64, bottom=True)
shot('07_加裝圖傳模組', (-330, -235, 205), (-10, 0, 20), lens=70, module=True)
shot('08_鏡頭特寫', (190, -105, 70), (50, -4, 25), lens=80)
# 對圖用的正交圖（和說明書線稿、官方尺寸比）
shot('90_正交俯視', (4, 0, 500), C, ortho=190, roll=(0, 0, -pi / 2), aspect=0.86, floor=False)
shot('91_正交底視', (4, 0, -500), C, ortho=190, roll=(pi, 0, -pi / 2), aspect=0.86, bottom=True)
shot('92_正交側視', (4, -500, 20.5), (4, 0, 20.5), ortho=190, aspect=0.36, floor=False)
shot('93_正交正視', (500, 0, 20.5), (0, 0, 20.5), ortho=190, aspect=0.36, floor=False)
