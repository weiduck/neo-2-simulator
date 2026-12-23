# 把 DJI 遙控器（RC-N3）的搖桿接到「Neo 2 公園試飛」網頁遊戲。只用標準函式庫，不用安裝任何東西。
#
#   python3 -I 遙控器橋接.py            → 開 http://127.0.0.1:8777/ ，遊戲會自己接上遙控器
#   python3 -I 遙控器橋接.py --開瀏覽器  → 同上，順便用預設瀏覽器打開
#   python3 -I 遙控器橋接.py --假資料    → 沒有遙控器時測試用：/假?lv=1684&rh=364 這種網址可以假裝推桿
#
# 做四件事（同一個行程）：
#   1. 把 ../網頁飛行/成品/ 當網站提供（只聽 127.0.0.1，別台電腦連不到）
#   2. 每秒問遙控器 60 次搖桿位置（只送「讀通道值」這個查詢，不開模擬器模式、不改遙控器設定）
#   3. 每秒問 30 次「硬體偵測資訊」（也是只讀查詢），從裡面看按鍵有沒有被按；返航鍵是哪一位要按一次才認得，記在 按鍵.json
#   4. 把搖桿值和返航鍵狀態用 /rc（server-sent events）一直推給遊戲頁面
# 只有遊戲頁面開著（有人在聽 /rc）的時候才占著遙控器，而且是獨占；頁面關掉幾秒後就放開。
# 這樣橋接放在背景跑，也不會擋到「網頁自己用 USB 讀遙控器」（線上版用 Chrome、Edge 的做法）。同一支遙控器一次只能給一個程式讀。
# 哪個通道對哪支桿、要不要反向，可以改同資料夾的 設定.json（改了存檔就生效，不用重開）。
import os, sys, time, json, glob, struct, select, threading, subprocess, re, fcntl, termios
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from duml import split, parse, pack
from 聽序列埠 import open_raw
from 讀搖桿 import Q_READ

WEB = os.path.normpath(os.path.join(HERE, '..', '網頁飛行', '成品'))
CFG_PATH = os.path.join(HERE, '設定.json')
LOG_PATH = os.path.join(HERE, '紀錄_通道範圍.json')
KEY_PATH = os.path.join(HERE, '按鍵.json')              # 認到的返航鍵（橋接自己寫的；刪掉就重新認）
KEY_LOG = os.path.join(HERE, '紀錄_按鍵.log')            # 每次按鍵位元的變化都記一行，用來事後確認哪一位是哪顆鍵
DJI_VID = 0x2ca3
HZ = 60.0
# 指令 0x06/0x27「RC Detection Info Get」（名稱出自 dji-firmware-tools 的 dji-dumlv1-proto.lua）。RC-N3 實測回 45 bytes：
#   第 0 位元組＝狀態碼；5–14＝五個類比量（四個搖桿軸＋撥輪的原始讀數，放著也會跳 1–2）；
#   17–20 看起來是兩個數值（0x0010 和 0x0024，後者過了 15 分鐘變 0x0025，像溫度這類慢慢變的量），不是按鍵；
#   其餘（1–4、15–16、21 以後）放著不動時固定不變，按鍵應該在這裡面（待按鍵確認）。
Q_KEYS = pack(0x0a, 0x06, 0x34ec, 0x40, 0x06, 0x27)
KEY_EVERY = 1                                             # 每次搖桿查詢都順便問按鍵＝每秒 60 次（2026-12-23 12:3x 從 30 次調高，短按才量得準）
KEY_MIN = 0.01                                            # 位元變了至少這麼久才算一次按鍵（封包有 CRC，不怕雜訊）
KEY_SKIP = frozenset([0] + list(range(5, 15)) + [19, 20])       # 0＝狀態碼，5–14＝五個類比量，19–20＝會慢慢變的數值
# RC-N3 實測（2026-12-23 12:33–12:35，實際按遙控器測到的）：返航鍵＝第 18 位元組的 0x80（位元 151），按著才亮（短按 0.13–0.17 秒、按住 1.05 秒）；
# 放開後約 0.02 秒，同一位元組的 0x01（位元 144）會亮 0.17–0.20 秒，意義沒查到。第 1–4 位元組是「這顆鍵按過了」的旗標，亮了就不回去。
KEY_NOLEARN = frozenset()                                      # 只記錄、不拿來認鍵的位元組（目前沒有）
EXTRA_IDS = ()                                                # 找按鍵時用的：填 (0x04, 0x1a, 0x2e) 就會輪流多問這三個只讀查詢並記錄內容變化。2026-12-23 12:35 返航鍵找到後關掉（0x04 只是搖桿值的另一種寫法）
Q_EXTRA = [pack(0x0a, 0x06, 0x34f0 + i, 0x40, 0x06, c) for i, c in enumerate(EXTRA_IDS)]
EXTRA_EVERY = 4                                               # 每 4 次搖桿查詢輪一個＝每個每秒 5 次
KEY_FAKE = bytes.fromhex('00 20 00 00 00 70 08 f3 07 7a 08 29 08 5a 07 00 00 10 00 24 00' + ' 00' * 24)   # 假資料模式用的樣本（2026-12-23 從 RC-N3 讀到的）
ABSORB = 6.0                                              # 變了這麼多秒沒變回來的位元，當成撥桿（例如檔位），不算按鍵
NAMES = ['rh', 'rv', 'lv', 'lh', 'cam', 'c5', 'c6', 'c7']     # 回覆內容位移 2,5,8,…,23；前五個照 RC-N1 的公開逆向結果命名，後三個用途不明
DEFAULT_CFG = {
    # 遊戲要的五個量：來源通道、方向（1 或 -1）。DJI 預設「美國手」：左桿＝升降＋轉向，右桿＝前後＋左右。
    '通道': {'lx': ['lh', 1], 'ly': ['lv', 1], 'rx': ['rh', 1], 'ry': ['rv', 1], 'cam': ['cam', 1]},
    '死區': 0.03, '中心': 1024, '行程': 660,
}

def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)

# ---------------- 設定 ----------------
class Cfg:
    def __init__(self):
        self.mt = None; self.v = dict(DEFAULT_CFG); self.checked = 0
    def get(self):
        now = time.time()
        if now - self.checked > 1.0:
            self.checked = now
            try: mt = os.path.getmtime(CFG_PATH)
            except OSError: mt = None
            if mt != self.mt:
                self.mt = mt; v = dict(DEFAULT_CFG)
                if mt is not None:
                    try:
                        u = json.load(open(CFG_PATH, encoding='utf-8'))
                        ch = dict(DEFAULT_CFG['通道']); ch.update(u.get('通道', {})); v.update(u); v['通道'] = ch
                        for k, (src, sg) in ch.items():
                            assert src in NAMES and sg in (1, -1), (k, src, sg)
                        log('讀到設定.json：', json.dumps(ch, ensure_ascii=False))
                    except Exception as e:
                        log('設定.json 讀不懂，先用預設：', repr(e)); v = dict(DEFAULT_CFG)
                self.v = v
        return self.v
CFG = Cfg()

# ---------------- 共用狀態 ----------------
class State:
    def __init__(self):
        self.cv = threading.Condition(); self.n = 0
        self.ok = False; self.port = None; self.raw = [1024] * 8; self.t = 0.0
        self.lo = [1024] * 8; self.hi = [1024] * 8; self.rate = 0.0; self.fake = False
        self.clients = 0; self.want = 0.0          # 正在聽 /rc 的頁面數；want＝最晚到什麼時候還要占著遙控器
    def wanted(self):
        return self.clients > 0 or time.time() < self.want
    def put(self, raw):
        with self.cv:
            self.raw = raw; self.ok = True; self.t = time.time(); self.n += 1
            for i, v in enumerate(raw):
                if v < self.lo[i]: self.lo[i] = v
                if v > self.hi[i]: self.hi[i] = v
            self.cv.notify_all()
    def lost(self, why=''):
        with self.cv:
            if self.ok: log('遙控器斷線', why)
            self.ok = False; self.port = None; self.n += 1; self.cv.notify_all()
    def msg(self):
        c = CFG.get(); mid = c['中心']; span = float(c['行程']); dz = float(c['死區']); out = {}
        ok = self.ok and time.time() - self.t < 0.5          # 資料停了半秒就當斷線
        d = dict(zip(NAMES, self.raw))
        for k, (src, sg) in c['通道'].items():
            x = (d[src] - mid) / span * sg; x = max(-1.0, min(1.0, x))
            x = 0.0 if abs(x) < dz else (x - (dz if x > 0 else -dz)) / (1 - dz)
            out[k] = round(x, 3) if ok else 0.0
        out['ok'] = ok; out['raw'] = self.raw; out['n'] = self.n
        out.update(KEYS.info())
        if not ok: out['rth'] = 0
        if self.fake: out['fake'] = True
        return out
ST = State()

# ---------------- 按鍵（從「硬體偵測資訊」看哪些位元變了） ----------------
def klog(*a):
    line = time.strftime('%Y-%m-%d %H:%M:%S') + ('.%03d ' % int(time.time() % 1 * 1000)) + ' '.join(str(x) for x in a)
    print(line, flush=True)
    try:
        with open(KEY_LOG, 'a', encoding='utf-8') as f: f.write(line + '\n')
    except OSError: pass

def bitname(bit):
    return '位元 %d（第 %d 位元組的 0x%02x）' % (bit, bit // 8, 1 << (bit % 8))

class Keys:
    def __init__(self):
        self.lock = threading.Lock()
        self.base = None; self.last = None; self.t = 0.0
        self.down = {}                    # 位元編號 → 開始和基準不一樣的時間
        self.ep = None; self.ep_bad = False   # 這一輪（從有位元變到全部變回來）出現過的位元；中途有被當成撥桿的就不拿來認鍵
        self.noisy = set(); self.chg = {}
        self.rth = None; self.learn_n = 0; self.persist = True
    def load(self):
        try:
            v = json.load(open(KEY_PATH, encoding='utf-8')).get('返航')
            if isinstance(v, int) and 0 <= v < 8 * 64: self.rth = v; log('按鍵.json：返航鍵＝' + bitname(v))
        except (OSError, ValueError, AttributeError): pass
    def save(self):
        if not self.persist: return
        try:
            if self.rth is None:
                if os.path.exists(KEY_PATH): os.remove(KEY_PATH)
            else:
                json.dump({'返航': self.rth, '位元組': self.rth // 8, '遮罩': '0x%02x' % (1 << (self.rth % 8)), '認到的時間': time.strftime('%Y-%m-%d %H:%M:%S'),
                           '說明': '橋接程式在還不認得返航鍵時，把第一顆「按下又放開」的鍵記成返航鍵。記錯了：在遊戲裡按 B，或刪掉這個檔。'},
                          open(KEY_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        except OSError as e: log('按鍵.json 寫不進去：', e.strerror)
    def forget(self):
        with self.lock:
            if self.rth is not None: klog('忘掉返航鍵（原本是 ' + bitname(self.rth) + '），等下一次按鍵重新認')
            self.rth = None; self.ep = None; self.ep_bad = False; self.save()
    def reset(self):
        with self.lock: self.base = None; self.last = None; self.down = {}; self.ep = None; self.ep_bad = False
    def alive(self):
        return time.time() - self.t < 0.6
    def pressed(self):
        return 1 if (self.rth is not None and self.rth in self.down and self.alive()) else 0
    def feed(self, b):
        now = time.time(); b = bytes(b)
        with self.lock:
            self.t = now
            if self.base is None or len(b) != len(self.base):
                self.base = bytearray(b); self.last = b; self.down = {}; self.ep = None
                klog('按鍵基準（%d bytes）：' % len(b), b.hex(' ')); return
            if b[19:21] != self.last[19:21] and now - getattr(self, 'num_t', 0) > 10:
                self.num_t = now; klog('數值位元組 19–20：', self.last[19:21].hex(' '), '→', b[19:21].hex(' '))
            if b != self.last:                                    # 一直在變的位元組是類比量，不是按鍵
                for i in range(len(b)):
                    if b[i] != self.last[i] and i not in KEY_SKIP and i not in self.noisy:
                        q = self.chg.setdefault(i, []); q.append(now)
                        while q and now - q[0] > 10: q.pop(0)
                        if len(q) >= 30:
                            self.noisy.add(i); klog('第 %d 位元組 10 秒內變了 30 次，當成類比量，之後不看' % i)
                            for bit in [x for x in self.down if x // 8 == i]: del self.down[bit]
                            self.ep_bad = True
                self.last = b
            cur = set()
            for i in range(len(b)):
                if i in KEY_SKIP or i in self.noisy: continue
                x = b[i] ^ self.base[i]
                if x: cur.update(i * 8 + k for k in range(8) if x >> k & 1)
            released = []
            for bit in sorted(cur - set(self.down)):
                self.down[bit] = now; klog(bitname(bit), '變了' + ('　← 返航鍵按下' if bit == self.rth else ''))
            for bit in sorted(set(self.down) - cur):
                dur = now - self.down.pop(bit); released.append((bit, dur))
                klog(bitname(bit), '變回來，持續 %.2f 秒' % dur + ('　← 返航鍵放開' if bit == self.rth else ''))
            for bit, t0 in list(self.down.items()):               # 撥桿：變了很久沒回來，改寫基準
                if now - t0 > ABSORB and bit != self.rth:
                    self.base[bit // 8] ^= 1 << (bit % 8); del self.down[bit]; self.ep_bad = True
                    klog(bitname(bit), '變了 %d 秒沒變回來，當成撥桿或「按過了」旗標，不算按鍵' % ABSORB)
            if self.down:
                if self.ep is None: self.ep = set(); self.ep_bad = False
                self.ep |= set(self.down)
            elif self.ep is not None or released:
                ep = (self.ep or set()) | set(x for x, _ in released); bad = self.ep_bad; self.ep = None; self.ep_bad = False
                pass
            # 認鍵：還不認得返航鍵時，第一個「變了又變回來」的位元就是它。
            # 同時變了但沒變回來的位元不管（RC-N3 的第 1–4 位元組是「這顆鍵按過了」的旗標，按過就一直亮到關機）。
            if self.rth is None and len(released) == 1 and released[0][1] >= KEY_MIN and released[0][0] // 8 not in KEY_NOLEARN:
                self.rth = released[0][0]; self.learn_n += 1; self.save()
                klog('認到返航鍵：' + bitname(self.rth) + '（第一顆按下又放開的鍵）')
        sig = (tuple(sorted(self.down)), self.rth, self.learn_n)
        if sig != getattr(self, 'sig', None):                     # 按鍵狀態有變才多推一筆給遊戲
            self.sig = sig
            with ST.cv: ST.n += 1; ST.cv.notify_all()
    def info(self):
        return {'kb': 1 if self.alive() else 0, 'rth': self.pressed(), 'kl': -1 if self.rth is None else self.rth, 'kn': self.learn_n, 'kd': sorted(self.down)}
KEYS = Keys()

# ---------------- 找 DJI 的序列埠（只碰廠商代碼是 DJI 的裝置，不去吵別的 USB 序列裝置） ----------------
def dji_ports():
    try:
        txt = subprocess.run(['/usr/sbin/ioreg', '-r', '-c', 'IOUSBHostDevice', '-l', '-w0'], capture_output=True, text=True, timeout=8).stdout
    except Exception as e:
        log('ioreg 失敗：', repr(e)); return []
    out = []; vid = None
    for line in txt.splitlines():
        if '<class IOUSBHostDevice' in line: vid = None; continue
        m = re.search(r'"idVendor" = (\d+)', line)
        if m and vid is None: vid = int(m.group(1)); continue
        m = re.search(r'"IOCalloutDevice" = "([^"]+)"', line)
        if m and vid == DJI_VID: out.append(m.group(1))
    return sorted(out)

def is_stick_reply(p):
    return p['set'] == 0x06 and p['id'] == 0x01 and (p['type'] & 0x80) and len(p['payload']) >= 25

def is_key_reply(p):
    return p['set'] == 0x06 and p['id'] == 0x27 and (p['type'] & 0x80) and len(p['payload']) >= 16

def raw8(payload):
    return [struct.unpack('<H', payload[2 + 3 * i:4 + 3 * i])[0] for i in range(8)]

def probe(path, sec=0.5):
    """開埠、問幾次，有回搖桿值就把 fd 留著回傳；沒有就關掉回傳 None。"""
    try: fd = open_raw(path)
    except OSError as e:
        if time.time() - getattr(probe, 'told', 0) > 30:
            probe.told = time.time(); log('開不了', path, e.strerror, '（別的程式正在用它的話，例如開著線上版的瀏覽器分頁，先關掉那邊）')
        return None
    try: fcntl.ioctl(fd, termios.TIOCEXCL)             # 獨占：我們開著的時候別的程式開不了這個埠，不會兩邊搶同一份資料
    except OSError: pass
    buf = b''; t0 = time.time(); nxt = t0
    try:
        while time.time() - t0 < sec:
            if time.time() >= nxt: os.write(fd, Q_READ); nxt += 0.05
            r, _, _ = select.select([fd], [], [], 0.02)
            if r:
                try: buf += os.read(fd, 4096)
                except BlockingIOError: pass
                fs, buf = split(buf)
                if any(is_stick_reply(parse(f)) for f in fs): return fd
    except OSError: pass
    try: os.close(fd)
    except OSError: pass
    return None

def serial_loop(fixed=None):
    told = 0; idle = False
    while True:
        if not ST.wanted():                             # 沒有頁面在用：不占著遙控器
            if not idle: idle = True; log('沒有遊戲頁面開著，不占用遙控器（開 http://127.0.0.1 那一頁就會接上）')
            time.sleep(0.3); continue
        idle = False
        fd = None; path = None
        for p in ([fixed] if fixed else dji_ports()):
            fd = probe(p)
            if fd is not None: path = p; break
        if fd is None:
            ST.lost()
            if time.time() - told > 30: log('還沒找到遙控器（沒插、沒開機，或埠被別的程式占用）；每 2 秒再找一次'); told = time.time()
            time.sleep(2); continue
        log('遙控器接上了：', path); ST.port = path; told = 0; KEYS.reset()
        buf = b''; nxt = time.time(); last_rx = time.time(); cnt = 0; t_rate = time.time(); why = ''; tick = 0; seen = {}; cntk = {}; sep = None; sep_n = 0
        try:
            while True:
                now = time.time()
                if now >= nxt:
                    tick += 1
                    q = Q_READ + Q_KEYS if tick % KEY_EVERY == 0 else Q_READ
                    if Q_EXTRA and tick % EXTRA_EVERY == 1: q += Q_EXTRA[(tick // EXTRA_EVERY) % len(Q_EXTRA)]
                    os.write(fd, q); nxt += 1.0 / HZ
                    if nxt < now - 0.5: nxt = now
                r, _, _ = select.select([fd], [], [], max(0.0, min(0.02, nxt - now)))
                if r:
                    try: chunk = os.read(fd, 4096)
                    except BlockingIOError: chunk = b''
                    if chunk:
                        buf += chunk; fs, buf = split(buf)
                        if len(buf) > 8192: buf = b''
                        for f in fs:
                            p = parse(f)
                            if is_stick_reply(p):
                                ST.put(raw8(p['payload'])); last_rx = time.time(); cnt += 1
                                pl = p['payload']; sp = bytes(pl[i] for i in range(len(pl)) if i < 2 or (i >= 4 and (i - 4) % 3 == 0) or i >= 25)   # 搖桿回覆裡不是通道值的那幾個位元組
                                if sp != sep and sep_n < 400:
                                    sep_n += 1; klog('搖桿回覆的其他位元組：', sp.hex(' ') + ('' if sep is None else '（原本 ' + sep.hex(' ') + '）')); sep = sp
                            elif is_key_reply(p): KEYS.feed(p['payload'])
                            else:                                 # 其他封包：每一種記第一包，內容變了再記（上限 40 行），找按鍵線索用
                                kind = (p['src'], p['dst'], p['type'], p['set'], p['id']); pl = bytes(p['payload'])
                                if seen.get(kind) != pl and (kind in seen or len(seen) < 16) and cntk.get(kind, 0) < 400:
                                    old = seen.get(kind); seen[kind] = pl; cntk[kind] = cntk.get(kind, 0) + 1
                                    diff = '' if old is None or len(old) != len(pl) else '　變的位置：' + ' '.join('%d:%02x→%02x' % (i, old[i], pl[i]) for i in range(len(pl)) if old[i] != pl[i])
                                    klog('其他封包 來源 0x%02x→0x%02x 類型 0x%02x 指令 0x%02x/0x%02x：' % kind, pl.hex(' ') + diff)
                now = time.time()
                if now - t_rate >= 2.0: ST.rate = cnt / (now - t_rate); cnt = 0; t_rate = now
                if now - last_rx > 1.0: why = '（1 秒沒回應）'; break
                if not ST.wanted(): why = '（遊戲頁面都關了，放開遙控器）'; break
        except OSError as e:
            why = '（%s）' % e.strerror
        try: os.close(fd)
        except OSError: pass
        ST.lost(why); time.sleep(1)

FAKE_KEYS = bytearray(KEY_FAKE)
def fake_loop():
    ST.fake = True; ST.port = '假資料'; i = 0
    while True:
        ST.put(list(ST.raw)); i += 1
        if i % KEY_EVERY == 0 and not getattr(ST, 'fake_nokeys', False): KEYS.feed(bytes(FAKE_KEYS))
        time.sleep(1.0 / HZ)

def range_log_loop():
    """每 5 秒把各通道看過的最小、最大值寫到 紀錄_通道範圍.json（用來確認哪個通道是哪支桿）。"""
    prev = None
    while True:
        time.sleep(5)
        cur = (tuple(ST.lo), tuple(ST.hi))
        if cur != prev and not ST.fake:
            prev = cur
            try:
                json.dump({'時間': time.strftime('%Y-%m-%d %H:%M:%S'), '埠': ST.port, '每秒回覆': round(ST.rate, 1),
                           '通道': {n: {'最小': ST.lo[i], '最大': ST.hi[i], '現在': ST.raw[i]} for i, n in enumerate(NAMES)}},
                          open(LOG_PATH, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            except OSError: pass

# ---------------- 網站 ----------------
class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=WEB, **k)
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def _json(self, obj):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(200); self.send_header('Content-Type', 'application/json; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        host = (self.headers.get('Host') or '').split(':')[0]
        if host not in ('127.0.0.1', 'localhost'):           # 只接受從本機網址來的請求
            self.send_error(403); return
        u = urlparse(self.path)
        if u.path == '/rc': return self.sse()
        if u.path == '/rc.json':
            if not ST.wanted(): ST.want = time.time() + 3; time.sleep(1.2)      # 有人來問狀態：接上遙控器幾秒再回答
            else: ST.want = max(ST.want, time.time() + 3)
            m = ST.msg(); m['clients'] = ST.clients; m.update(port=ST.port, rate=round(ST.rate, 1), lo=ST.lo, hi=ST.hi); return self._json(m)
        if u.path == '/%E5%81%87' or u.path == '/假':
            if not ST.fake: self.send_error(404); return
            q = parse_qs(u.query); raw = list(ST.raw)
            for k, v in q.items():
                if k in NAMES: raw[NAMES.index(k)] = int(v[0])
            if 'reset' in q: raw = [1024] * 8; FAKE_KEYS[:] = KEY_FAKE
            # 假裝按鍵：/假?key=11 把位元 11 反過來（再送一次就放開）；/假?key=-1 全部放開；/假?nokeys=1 假裝這支遙控器讀不到按鍵
            for v in q.get('key', []):
                bit = int(v)
                if bit < 0: FAKE_KEYS[:] = KEY_FAKE
                elif bit // 8 < len(FAKE_KEYS): FAKE_KEYS[bit // 8] ^= 1 << (bit % 8)
            if 'nokeys' in q: ST.fake_nokeys = q['nokeys'][0] == '1'
            ST.raw = raw; return self._json({'raw': raw, 'keys': bytes(FAKE_KEYS).hex(' ')})
        return super().do_GET()
    def do_POST(self):
        host = (self.headers.get('Host') or '').split(':')[0]; org = self.headers.get('Origin')
        if host not in ('127.0.0.1', 'localhost') or (org and urlparse(org).hostname not in ('127.0.0.1', 'localhost')):
            self.send_error(403); return
        if urlparse(self.path).path == '/rc-forget':            # 遊戲裡按 B：忘掉返航鍵，下一顆按下又放開的鍵重新認
            KEYS.forget(); return self._json({'ok': True})
        self.send_error(404)
    def sse(self):
        self.send_response(200); self.send_header('Content-Type', 'text/event-stream'); self.send_header('X-Accel-Buffering', 'no'); self.end_headers()
        last = -1; t_send = 0
        with ST.cv: ST.clients += 1
        try:
            self.wfile.write(b'retry: 1000\n\n')
            while True:
                with ST.cv:
                    if ST.n == last: ST.cv.wait(0.5)
                    changed = ST.n != last; last = ST.n
                    m = ST.msg()
                now = time.time()
                if changed or now - t_send > 0.5:
                    self.wfile.write(('data: ' + json.dumps(m) + '\n\n').encode('utf-8')); self.wfile.flush(); t_send = now
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with ST.cv: ST.clients -= 1; ST.want = max(ST.want, time.time() + 3)     # 重新整理頁面的那一兩秒不放開

class Server(ThreadingHTTPServer):
    daemon_threads = True; allow_reuse_address = True

if __name__ == '__main__':
    args = sys.argv[1:]; port = 8777; fixed = None
    for i, a in enumerate(args):
        if a == '--port': port = int(args[i + 1])
        if a == '--埠': fixed = args[i + 1]
    if not os.path.exists(os.path.join(WEB, 'index.html')):
        sys.exit('找不到遊戲檔 %s/index.html，先跑 python3 -I 網頁飛行/打包.py' % WEB)
    url = 'http://127.0.0.1:%d/' % port
    try: srv = Server(('127.0.0.1', port), H)
    except OSError as e:
        if '--開瀏覽器' in args: subprocess.Popen(['/usr/bin/open', url])
        sys.exit('開不了 127.0.0.1:%d（%s）。多半是已經有一個在跑了：直接開 %s 就好。' % (port, e.strerror, url))
    if '--假資料' in args:
        KEYS.persist = False; KEY_LOG = os.path.join('/tmp', '_neo_假按鍵.log')        # 假資料不動真的 按鍵.json 和紀錄
        threading.Thread(target=fake_loop, daemon=True).start()
    else:
        KEYS.load()
        threading.Thread(target=serial_loop, args=(fixed,), daemon=True).start()
        threading.Thread(target=range_log_loop, daemon=True).start()
    log('遊戲網址：', url, '（這個視窗開著才連得到；要停按 Control-C）')
    if '--開瀏覽器' in args: subprocess.Popen(['/usr/bin/open', url])
    try: srv.serve_forever()
    except KeyboardInterrupt: log('結束')
