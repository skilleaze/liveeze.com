"""LIVEEZE daily Reel (9:16, silent; Instagram adds licensed music at posting).
python3 tools/carousel/reel.py <work-dir>  -> <work-dir>/out/reel.mp4  (needs make.py run first: uses out/slide-N.jpg end card)"""
import sys, os, json, subprocess, asyncio
from PIL import Image
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
L = 'file://' + ROOT + '/website/assets/logo'
d = os.path.abspath(sys.argv[1]); meta = json.load(open(f'{d}/meta.json')); T = f'{d}/reel'; os.makedirs(T, exist_ok=True)
imgs = meta['images']; FPS = 30; SH = 3.0; XF = 0.6; END = 4.0

for k, (f, _) in enumerate(imgs):            # 9:16 crop of each generator image, a little oversized for the zoom
    im = Image.open(f'{d}/{f}.png').convert('RGB'); w, h = im.size; cw = int(h * 9 / 16)
    top = int(h * 0.05); hh = h - top; cw = int(hh * 9 / 16)
    x0 = (w - cw) // 2; im.crop((x0, top, x0 + cw, h)).resize((1188, 2112), Image.LANCZOS).save(f'{T}/p{k}.jpg', quality=94)

CSS = "*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1920px;background:transparent;overflow:hidden}body{font-family:'Playfair Display',serif;color:#FBF9F4}.sans{font-family:Montserrat;font-weight:500;text-transform:uppercase}.abs{position:absolute}"
ovs = []
ovs.append(f"<div class='abs' style='left:0;right:0;top:0;height:420px;background:linear-gradient(180deg,rgba(40,40,34,.7),rgba(40,40,34,0))'></div>"
           f"<div class='abs' style='left:0;right:0;bottom:0;height:760px;background:linear-gradient(0deg,rgba(40,40,34,.9),rgba(40,40,34,0))'></div>"
           f"<img class='abs' src='{L}/wordmark-ivory.png' style='width:250px;left:415px;top:150px'>"
           f"<div class='abs' style='left:80px;right:80px;bottom:330px'><p class='sans' style='font-size:22px;letter-spacing:.36em;color:#CFB9A0'>Design {meta['no']:02d} · {meta['kicker']}</p>"
           f"<p style='font-size:84px;line-height:1.05;margin-top:22px'>{meta['title']}</p>"
           f"<p class='sans' style='font-size:22px;letter-spacing:.24em;color:#E8DBCB;margin-top:28px'>{meta['specs']}</p></div>")
for f, label in imgs[1:]:
    ovs.append(f"<div class='abs' style='left:0;right:0;bottom:0;height:520px;background:linear-gradient(0deg,rgba(40,40,34,.75),rgba(40,40,34,0))'></div>"
               f"<p class='abs sans' style='left:80px;bottom:330px;font-size:26px;letter-spacing:.34em'>{label}</p>"
               f"<img class='abs' src='{L}/monogram-ivory.png' style='width:60px;right:80px;top:170px;opacity:.9'>")

async def render():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--allow-file-access-from-files'])
        for k, body in enumerate(ovs):
            hp = f'{T}/o{k}.html'; open(hp, 'w').write(f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}</style></head><body>{body}</body></html>")
            pg = await b.new_page(viewport={'width': 1080, 'height': 1920}); await pg.goto('file://' + hp)
            await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(250)
            await pg.screenshot(path=f'{T}/o{k}.png', omit_background=True); await pg.close()
        await b.close()
asyncio.run(render())

# end card: the carousel end card centred on charcoal
end = Image.new('RGB', (1080, 1920), (40, 40, 34)); n = len(imgs) + 1
end.paste(Image.open(f'{d}/out/slide-{n}.jpg').convert('RGB'), (0, 285)); end.save(f'{T}/end.jpg', quality=94)

clips = []
for k in range(len(imgs)):
    out = f'{T}/c{k}.mp4'; fr = int((SH + XF) * FPS)
    zin = k % 2 == 0
    z = f"'1+{0.09/fr:.6f}*on'" if zin else f"'1.09-{0.09/fr:.6f}*on'"
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', f'{T}/p{k}.jpg', '-i', f'{T}/o{k}.png', '-filter_complex',
        f"[0]zoompan=z={z}:d={fr}:s=1080x1920:fps={FPS}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'[v];[v][1]overlay=0:0,format=yuv420p",
        '-frames:v', str(fr), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', out], check=True)
    clips.append(out)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', f'{T}/end.jpg', '-t', str(END + XF), '-r', str(FPS), '-vf', 'format=yuv420p',
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', f'{T}/cend.mp4'], check=True)
clips.append(f'{T}/cend.mp4')
# chain crossfades
inp = sum([['-i', c] for c in clips], []); fc = []; last = '[0]'; t = SH
for i in range(1, len(clips)):
    fc.append(f"{last}[{i}]xfade=transition=fade:duration={XF}:offset={t:.2f}[x{i}]"); last = f'[x{i}]'; t += SH
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inp, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', ';'.join(fc),
                '-map', last, '-map', f'{len(clips)}:a', '-shortest', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p',
                '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', f'{d}/out/reel.mp4'], check=True)
print('reel ->', f'{d}/out/reel.mp4')
