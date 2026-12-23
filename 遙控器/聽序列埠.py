# 只聽、不送：看 DJI 遙控器的序列埠會不會自己吐資料。
# 用法：python3 -I 聽序列埠.py /dev/cu.usbmodemXXXX [秒數]
import os, sys, termios, time, select

def open_raw(path):
    fd = os.open(path, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
    a = termios.tcgetattr(fd)
    a[0] = 0; a[1] = 0; a[3] = 0                       # iflag, oflag, lflag：全關（raw）
    a[2] = termios.CS8 | termios.CREAD | termios.CLOCAL  # cflag
    a[4] = a[5] = termios.B115200
    a[6][termios.VMIN] = 0; a[6][termios.VTIME] = 0
    termios.tcsetattr(fd, termios.TCSANOW, a)
    return fd

if __name__ == '__main__':
    path = sys.argv[1]; sec = float(sys.argv[2]) if len(sys.argv) > 2 else 2.0
    fd = open_raw(path); buf = b''; t0 = time.time()
    while time.time() - t0 < sec:
        r, _, _ = select.select([fd], [], [], 0.1)
        if r:
            try: buf += os.read(fd, 4096)
            except BlockingIOError: pass
    os.close(fd)
    print(path, '收到', len(buf), 'bytes')
    if buf: print(buf[:96].hex(' '))
