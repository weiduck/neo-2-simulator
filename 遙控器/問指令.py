# 向 DJI 遙控器送幾個「只讀」的查詢（名字是 Get 的指令、空內容），看它回什麼。不送任何 Set 指令。
# 用法：python3 -I 問指令.py /dev/cu.usbmodemXXXX 05 25 27 ...   （十六進位的指令代號，指令組固定 0x06＝遙控器）
#       前面加 來源=02 可以改成用「手機 App」的身分問（預設 0a＝電腦）
# 指令名稱來源：dji-firmware-tools 的 comm_dissector/wireshark/dji-dumlv1-proto.lua（RC_UART_CMD_TEXT）
import os, sys, time, select
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from duml import pack, split, parse
from 聽序列埠 import open_raw

def ask(fd, cmd_id, seq, sec=0.5, payload=b'', times=2, src=0x0a):
    buf = b''; out = []; t0 = time.time(); sent = 0
    while time.time() - t0 < sec:
        if sent < times and time.time() - t0 >= sent * 0.15:
            os.write(fd, pack(src, 0x06, seq + sent, 0x40, 0x06, cmd_id, payload)); sent += 1
        r, _, _ = select.select([fd], [], [], 0.02)
        if r:
            try: buf += os.read(fd, 4096)
            except BlockingIOError: pass
            fs, buf = split(buf)
            for f in fs:
                p = parse(f)
                if p['set'] == 0x06 and p['id'] == 0x1e and not (p['type'] & 0x80): continue      # 遙控器自己每秒送的電池資訊，略過
                out.append(p)
    return out

if __name__ == '__main__':
    fd = open_raw(sys.argv[1]); seq = 0x3500; src = 0x0a
    for h in sys.argv[2:]:
        if h.startswith('來源='): src = int(h[3:], 16); print('— 用來源 0x%02x 問 —' % src); continue
        c = int(h, 16); rs = ask(fd, c, seq, src=src); seq += 16
        print('指令 0x06/0x%02x：' % c, '沒有回應' if not rs else '')
        for p in rs:
            print('   來源 0x%02x → 0x%02x 類型 0x%02x 指令 0x%02x/0x%02x 內容 %d bytes： %s' % (p['src'], p['dst'], p['type'], p['set'], p['id'], len(p['payload']), p['payload'].hex(' ')))
    os.close(fd)
