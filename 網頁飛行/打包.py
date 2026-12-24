# 把 Neo 2 模型和遊戲程式打包成單一 index.html（網頁飛行遊戲）
# 用法：python3 -I 網頁飛行/打包.py [輸出.html] [--對話版 輸出資料夾]
# --對話版：照常輸出之外，再出一份固定開校園地圖、沒有換地圖按鈕的 index.html＋three.module.min.js 到指定資料夾
# 先要有 網頁飛行/build/模型.json（blender -b DJI_Neo_2.blend -P 網頁飛行/匯出模型.py -- 網頁飛行/build/模型.json）
# src/ 裡的 NN_*.js 照檔名順序接起來，塞進 遊戲.html 的 /*__CODE__*/；模型資料塞進 /*__DATA__*/。
import sys, os, re, json, glob, shutil, unicodedata, gzip, base64
HERE = os.path.dirname(os.path.abspath(__file__))
args, CHAT = sys.argv[1:], None
if "--對話版" in args:
    i = args.index("--對話版")
    if i + 1 >= len(args) or args[i + 1].startswith("--"): sys.exit("--對話版 後面要接輸出資料夾")
    CHAT = os.path.abspath(args[i + 1]); del args[i:i + 2]
OUT = os.path.abspath(args[0]) if args else os.path.join(HERE, "成品", "index.html")
if CHAT and os.path.realpath(CHAT) in [os.path.realpath(p) for p in (os.path.dirname(OUT), os.path.join(HERE, "成品"), os.path.join(HERE, "..", "docs"))]:
    sys.exit("對話版不能輸出到一般版的資料夾，會蓋掉一般版")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
tpl = open(os.path.join(HERE, "遊戲.html"), encoding="utf-8").read()
data = open(os.path.join(HERE, "build", "模型.json"), encoding="utf-8").read().strip()
assert "</" not in data
# 校園地圖（校舍模型＋街道底圖）：兩張地圖放在同一頁，網址帶 ?map=school 才會用到
sch = open(os.path.join(HERE, "build", "校園模型.json"), encoding="utf-8").read().strip()
# 校舍模型壓縮後才塞進頁面：JSON 裡的 base64 先換回原始位元組（接在 JSON 後面，中間隔一個換行，原處留「#起點,長度」），
# 整包 gzip，最後轉一次 base64。頁面只在開校園地圖時才解開（遊戲.html，用瀏覽器內建的 DecompressionStream；沒有的話用 src/05_解壓.js）
BIN = bytearray()
def pull(o, k=""):
    if isinstance(o, dict): return {a: pull(b, a) for a, b in o.items()}
    if isinstance(o, list): return [pull(b) for b in o]
    if isinstance(o, str) and k and len(o) >= 16 and len(o) % 4 == 0 and re.fullmatch(r"[A-Za-z0-9+/]+={0,2}", o):
        b = base64.b64decode(o); BIN.extend(b); return "#%d,%d" % (len(BIN) - len(b), len(b))
    assert not (isinstance(o, str) and o.startswith("#"))
    return o
schj = json.dumps(pull(json.loads(sch)), ensure_ascii=False, separators=(",", ":"))
assert "\n" not in schj
schz = '"' + base64.b64encode(gzip.compress(schj.encode("utf-8") + b"\n" + bytes(BIN), 9, mtime=0)).decode() + '"'
schmap = open(os.path.join(HERE, "build", "校園底圖.json"), encoding="utf-8").read().strip()
assert "</" not in sch and "</" not in schmap and "/*__" not in data + sch + schmap
# 校園導覽點（15 站的介紹文字；來自校園導覽網頁那個專案的 導覽點.json，只留遊戲用得到的欄位）
tour = open(os.path.join(HERE, "build", "校園導覽點.json"), encoding="utf-8").read().strip()
assert "</" not in tour and "/*__" not in tour
files = sorted(glob.glob(os.path.join(HERE, "src", "*.js")), key=lambda p: unicodedata.normalize("NFC", os.path.basename(p)))
code = "\n".join(open(f, encoding="utf-8").read() for f in files)
assert "</script" not in code.lower()
assert "/*__DATA__*/null" in tpl and "/*__CODE__*/" in tpl and "/*__SCHOOL__*/null" in tpl and "/*__SCHOOLMAP__*/null" in tpl and "/*__TOUR__*/null" in tpl
assert "/*__" not in code
html = tpl.replace("/*__TOUR__*/null", tour).replace("/*__SCHOOL__*/null", schz).replace("/*__SCHOOLMAP__*/null", schmap).replace("/*__DATA__*/null", data).replace("/*__CODE__*/", code)
open(OUT, "w", encoding="utf-8").write(html)
# three.js（r170，MIT 授權）放在 成品/ 旁邊；輸出到別的資料夾時跟著複製一份。頁面先讀同資料夾的，讀不到才連 CDN
T = os.path.join(HERE, "成品", "three.module.min.js")
if os.path.exists(T) and not os.path.exists(os.path.join(os.path.dirname(OUT), "three.module.min.js")):
    shutil.copy(T, os.path.dirname(OUT))
# 沒指定輸出位置時，順便更新專案根目錄的 docs/（GitHub Pages 讀這個資料夾）
DOCS = os.path.normpath(os.path.join(HERE, "..", "docs"))
if not args and os.path.isdir(DOCS):
    shutil.copy(OUT, DOCS)
    if os.path.exists(T):
        shutil.copy(T, DOCS)
    print("同步到", DOCS)
kb = len(html.encode("utf-8")) / 1024
print("寫出", OUT, "%.0f KB" % kb, "；程式檔", [os.path.basename(f) for f in files])
assert len(html.encode("utf-8")) <= 2000000, "超過 2,000,000 位元組：先看是誰變大：模型.json、校園底圖.json，還是壓縮後的校園模型"
# 對話版：和一般版只差 <head> 開頭這兩行。放在 <meta charset> 後面，不放在 <!doctype> 前面（那樣瀏覽器會改用舊式排版）
if CHAT:
    head = '<meta charset="utf-8">\n'
    assert html.count(head) == 1
    chat = html.replace(head, head + "<script>var __NEO_MAP='school';</script>\n<style>.row.maps{display:none!important}</style>\n")
    size = len(chat.encode("utf-8"))
    assert size <= 2000000, "對話版超過 2,000,000 位元組：%d" % size
    os.makedirs(CHAT, exist_ok=True)
    open(os.path.join(CHAT, "index.html"), "w", encoding="utf-8").write(chat)
    shutil.copy(T, CHAT)
    print("對話版", CHAT, size, "位元組")
