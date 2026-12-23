# 把 Neo 2 模型和遊戲程式打包成單一 index.html（網頁飛行遊戲）
# 用法：python3 -I 網頁飛行/打包.py [輸出.html]
# 先要有 網頁飛行/build/模型.json（blender -b DJI_Neo_2.blend -P 網頁飛行/匯出模型.py -- 網頁飛行/build/模型.json）
# src/ 裡的 NN_*.js 照檔名順序接起來，塞進 遊戲.html 的 /*__CODE__*/；模型資料塞進 /*__DATA__*/。
import sys, os, glob, shutil, unicodedata
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(HERE, "成品", "index.html")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
tpl = open(os.path.join(HERE, "遊戲.html"), encoding="utf-8").read()
data = open(os.path.join(HERE, "build", "模型.json"), encoding="utf-8").read().strip()
assert "</" not in data
# 校園地圖（校舍模型＋街道底圖）：兩張地圖放在同一頁，網址帶 ?map=school 才會用到
sch = open(os.path.join(HERE, "build", "校園模型.json"), encoding="utf-8").read().strip()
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
html = tpl.replace("/*__TOUR__*/null", tour).replace("/*__SCHOOL__*/null", sch).replace("/*__SCHOOLMAP__*/null", schmap).replace("/*__DATA__*/null", data).replace("/*__CODE__*/", code)
open(OUT, "w", encoding="utf-8").write(html)
# three.js（r170，MIT 授權）放在 成品/ 旁邊；輸出到別的資料夾時跟著複製一份。頁面先讀同資料夾的，讀不到才連 CDN
T = os.path.join(HERE, "成品", "three.module.min.js")
if os.path.exists(T) and not os.path.exists(os.path.join(os.path.dirname(OUT), "three.module.min.js")):
    shutil.copy(T, os.path.dirname(OUT))
# 沒指定輸出位置時，順便更新專案根目錄的 docs/（GitHub Pages 讀這個資料夾）
DOCS = os.path.normpath(os.path.join(HERE, "..", "docs"))
if len(sys.argv) <= 1 and os.path.isdir(DOCS):
    shutil.copy(OUT, DOCS)
    if os.path.exists(T):
        shutil.copy(T, DOCS)
    print("同步到", DOCS)
kb = len(html.encode("utf-8")) / 1024
print("寫出", OUT, "%.0f KB" % kb, "；程式檔", [os.path.basename(f) for f in files])
assert kb < 2000, "超過 2 MB：把 匯出模型.py 的量化調粗或刪掉看不到的面"
