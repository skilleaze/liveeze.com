"""LIVEEZE daily home carousel builder.
python3 tools/carousel/make.py <work-dir>   (work-dir holds meta.json + hero/ext2/<room>.png)  -> <work-dir>/out/slide-1..6.jpg (1080x1350)"""
import sys, os, json, asyncio
from PIL import Image
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
L = 'file://' + ROOT + '/website/assets/logo'
WA = os.environ.get('LZ_WA', '+91 91878 01229')   # LIVEEZE WhatsApp (end card)
d = os.path.abspath(sys.argv[1]); meta = json.load(open(f'{d}/meta.json'))
os.makedirs(f'{d}/out', exist_ok=True)

def prep(name):   # crop generator output to 4:5, drop the top strip (generator mark), save jpg
    im = Image.open(f'{d}/{name}.png').convert('RGB'); w, h = im.size; th = int(w * 5 / 4)
    top = min(h - th, max(0, int(h * 0.06))); im.crop((0, top, w, top + th)).resize((1080, 1350), Image.LANCZOS).save(f'{d}/{name}.jpg', quality=93)
    return f'file://{d}/{name}.jpg'

CSS = """*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1350px;overflow:hidden;background:#282822}
body{font-family:'Playfair Display',serif;color:#FBF9F4;-webkit-font-smoothing:antialiased;font-variant-numeric:lining-nums}
.bg{position:absolute;inset:0;background-size:cover;background-position:center}
.sans{font-family:Montserrat,sans-serif;font-weight:500;text-transform:uppercase}
.abs{position:absolute}"""
def page(body): return f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}</style></head><body>{body}</body></html>"

slides = []
imgs = meta['images']   # [[file, label], ...] first is the cover
n = len(imgs) + 1
for i, (f, label) in enumerate(imgs):
    src = prep(f)
    if i == 0:
        slides.append(page(f"<div class='bg' style=\"background-image:linear-gradient(180deg,rgba(40,40,34,.55) 0%,rgba(40,40,34,0) 22%,rgba(40,40,34,0) 55%,rgba(40,40,34,.88) 100%),url('{src}')\"></div>"
            f"<img class='abs' src='{L}/wordmark-ivory.png' style='width:200px;left:64px;top:60px'>"
            f"<p class='abs sans' style='right:64px;top:70px;font-size:16px;letter-spacing:.32em;color:#E8DBCB'>Design {meta['no']:02d}</p>"
            f"<div class='abs' style='left:64px;right:64px;bottom:76px'>"
            f"<p class='sans' style='font-size:17px;letter-spacing:.36em;color:#CFB9A0;margin-bottom:18px'>{meta['kicker']}</p>"
            f"<p style='font-size:68px;line-height:1.05'>{meta['title']}</p>"
            f"<div style='display:flex;justify-content:space-between;align-items:center;margin-top:26px'><p class='sans' style='font-size:16px;letter-spacing:.24em;color:#E8DBCB'>{meta['specs']}</p>"
            f"<p class='sans' style='font-size:16px;letter-spacing:.3em;color:#FBF9F4'>Swipe &nbsp;→</p></div></div>"))
    else:
        slides.append(page(f"<div class='bg' style=\"background-image:linear-gradient(180deg,rgba(40,40,34,0) 72%,rgba(40,40,34,.75) 100%),url('{src}')\"></div>"
            f"<div class='abs' style='left:56px;right:56px;bottom:50px;display:flex;justify-content:space-between;align-items:center'>"
            f"<p class='sans' style='font-size:17px;letter-spacing:.34em'>{label}</p>"
            f"<p class='sans' style='font-size:15px;letter-spacing:.3em;color:#E8DBCB'>{i + 1} / {n}</p></div>"
            f"<img class='abs' src='{L}/monogram-ivory.png' style='width:46px;right:56px;top:52px;opacity:.9'>"))
# end card
cover = f'file://{d}/{imgs[0][0]}.jpg'
SERVICES = ['3D walkthrough video', 'Exterior 3D design', 'Interior 3D design', 'Elevation design',
            '2D floor plans', '3D floor plans', 'Space planning', 'Photo-real 3D renders']
wa_num = WA or '+ ___ ___ ____'
svc_html = ''.join(f"<div style='display:flex;align-items:center;gap:16px;padding:24px 0;border-bottom:1px solid rgba(207,185,160,.35)'>"
                   f"<span style='width:9px;height:9px;background:#CFB9A0;transform:rotate(45deg);flex:none'></span>"
                   f"<span style='font-size:33px'>{x}</span></div>" for x in SERVICES)
slides.append(page(f"<div class='bg' style=\"background-image:url('{cover}');filter:blur(18px) brightness(.4);transform:scale(1.1)\"></div>"
    f"<div class='bg' style='background:rgba(40,40,34,.6)'></div>"
    f"<div class='abs' style='inset:56px;border:1px solid rgba(207,185,160,.5)'></div>"
    f"<div class='abs' style='left:110px;right:110px;top:110px;bottom:110px;display:flex;flex-direction:column'>"
    f"<div style='display:flex;justify-content:space-between;align-items:center'><img src='{L}/wordmark-ivory.png' style='width:210px'>"
    f"<p class='sans' style='font-size:14px;letter-spacing:.32em;color:#CFB9A0'>Design · 3D · Build</p></div>"
    f"<p style='font-size:66px;line-height:1.1;margin-top:80px'>See your home <em>before</em><br>it is built.</p>"
    f"<p class='sans' style='font-size:15px;letter-spacing:.34em;color:#CFB9A0;margin-top:56px'>What we design for you</p>"
    f"<div style='display:grid;grid-template-columns:1fr 1fr;column-gap:44px;margin-top:8px;border-top:1px solid rgba(207,185,160,.35)'>{svc_html}</div>"
    f"<div style='display:flex;justify-content:space-between;align-items:flex-end;margin-top:auto'>"
    f"<div><p class='sans' style='font-size:15px;letter-spacing:.32em;color:#E8DBCB'>Starting from</p>"
    f"<p style='font-size:116px;line-height:1;margin-top:10px'>₹4,900</p>"
    f"<p style='font-size:46px;font-style:italic;color:#E8DBCB;margin-top:6px'>or AED 240</p></div>"
    f"<div style='text-align:right'><p class='sans' style='font-size:15px;letter-spacing:.32em;color:#CFB9A0'>WhatsApp us</p>"
    f"<p style='font-size:42px;margin-top:10px'>{wa_num}</p>"
    f"<p class='sans' style='font-size:13px;letter-spacing:.5em;color:#C1B7AA;margin-top:22px;padding-left:.5em'>LIVE EXQUISITELY.</p></div></div></div>"))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--allow-file-access-from-files'])
        for k, html in enumerate(slides, 1):
            hp = f'{d}/out/slide-{k}.html'; open(hp, 'w').write(html)
            pg = await b.new_page(viewport={'width': 1080, 'height': 1350})
            await pg.goto('file://' + hp); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'{d}/out/slide-{k}.jpg', type='jpeg', quality=92); await pg.close()
        await b.close()
    print(len(slides), 'slides ->', f'{d}/out')
asyncio.run(main())
