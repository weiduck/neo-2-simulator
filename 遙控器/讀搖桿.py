# 向 DJI 遙控器問搖桿位置（只送「讀通道值」這一個查詢，不開模擬器模式、不改任何設定）。
# 用法：python3 -I 讀搖桿.py /dev/cu.usbmodemXXXX [秒數] [每秒問幾次]
import os, sys, time, select, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from duml import pack, split, parse
from 聽序列埠 import open_raw

Q_READ = pack(0x0a, 0x06, 0x34eb, 0x40, 0x06, 0x01)      # PC → 遙控器：讀通道值
assert Q_READ.hex() == '550d04330a06eb34400601' + '7424', Q_READ.hex()   # 和公開腳本裡的範例封包一字不差

def sticks(payload):
    """回覆內容 → 五個通道原始值（中心 1024，約 364–1684）。位置照 RC-N1 的公開逆向結果。"""
    if len(payload) < 16: return None
    v = lambda o: struct.unpack('<H', payload[o:o + 2])[0]
    return dict(rh=v(2), rv=v(5), lv=v(8), lh=v(11), cam=v(14))

if __name__ == '__main__':
    path = sys.argv[1]; sec = float(sys.argv[2]) if len(sys.argv) > 2 else 2.0
    hz = float(sys.argv[3]) if len(sys.argv) > 3 else 20.0
    fd = open_raw(path); buf = b''; t0 = time.time(); nxt = t0; sent = 0; got = 0; kinds = {}; last = None; shown = 0
    while time.time() - t0 < sec:
        now = time.time()
        if now >= nxt:
            os.write(fd, Q_READ); sent += 1; nxt += 1.0 / hz
        r, _, _ = select.select([fd], [], [], 0.01)
        if r:
            try: buf += os.read(fd, 4096)
            except BlockingIOError: pass
            fs, buf = split(buf)
            for f in fs:
                p = parse(f); k = (p['src'], p['dst'], p['type'], p['set'], p['id'], len(f)); kinds[k] = kinds.get(k, 0) + 1
                if p['set'] == 0x06 and p['id'] == 0x01 and p['type'] & 0x80:      # 回覆（RC-N3 的來源是 0x0e）
                    got += 1; s = sticks(p['payload'])
                    if shown < 2: print('回覆', len(f), 'bytes：', f.hex(' ')); shown += 1
                    if s != last: print('%.2f s' % (time.time() - t0), s); last = s
    os.close(fd)
    print('送出', sent, '次查詢，收到', got, '個搖桿回覆（%.1f 個/秒）' % (got / sec))
    for k, n in sorted(kinds.items()): print('  來源 0x%02x → 0x%02x 類型 0x%02x 指令 0x%02x/0x%02x 長度 %d：%d 包' % (*k, n))
