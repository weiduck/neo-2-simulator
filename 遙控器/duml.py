# DJI DUML 封包（0x55 開頭）的組包、拆包和檢查碼。只用標準函式庫。
import struct

def crc8(data, seed=0x77):           # 檔頭檢查碼：CRC-8/MAXIM 的表，起始值 0x77
    c = seed
    for b in data:
        c ^= b
        for _ in range(8):
            c = (c >> 1) ^ 0x8C if c & 1 else c >> 1
    return c

def crc16(data, seed=0x3692):        # 整包檢查碼：多項式 0x8408（反向 0x1021），起始值 0x3692
    c = seed
    for b in data:
        c ^= b
        for _ in range(8):
            c = (c >> 1) ^ 0x8408 if c & 1 else c >> 1
    return c

def pack(src, dst, seq, cmd_type, cmd_set, cmd_id, payload=b''):
    n = 13 + len(payload)
    p = bytearray([0x55, n & 0xFF, (n >> 8) | 0x04])
    p.append(crc8(p))
    p += bytes([src, dst]) + struct.pack('<H', seq) + bytes([cmd_type, cmd_set, cmd_id]) + payload
    p += struct.pack('<H', crc16(p))
    return bytes(p)

def split(buf):
    """從位元組流裡切出完整封包。回傳 (封包清單, 剩下沒用完的位元組)。"""
    out = []; i = 0; n = len(buf)
    while True:
        j = buf.find(b'\x55', i)
        if j < 0: return out, b''
        if n - j < 4: return out, buf[j:]
        ln = buf[j + 1] | ((buf[j + 2] & 0x03) << 8)
        if ln < 13 or crc8(buf[j:j + 3]) != buf[j + 3]: i = j + 1; continue
        if n - j < ln: return out, buf[j:]
        f = buf[j:j + ln]
        if crc16(f[:-2]) == struct.unpack('<H', f[-2:])[0]:
            out.append(f); i = j + ln
        else: i = j + 1

def parse(f):
    return dict(src=f[4], dst=f[5], seq=struct.unpack('<H', f[6:8])[0], type=f[8], set=f[9], id=f[10], payload=f[11:-2])

if __name__ == '__main__':
    # 用 2026-12-23 從 RC-N3 聽到的真實封包驗算檢查碼
    f = bytes.fromhex('55130403060a010020061ea60900005f01f743')
    print('crc8', hex(crc8(f[:3])), '應為', hex(f[3]))
    print('crc16', hex(crc16(f[:-2])), '應為', hex(struct.unpack('<H', f[-2:])[0]))
    fs, rest = split(f * 2 + f[:5]); print('切出', len(fs), '包，剩', len(rest), 'bytes；', parse(fs[0]))
