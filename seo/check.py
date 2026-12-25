# Publish checks: one title, H1, description and canonical per page, all unique; no empty values; all internal links open; images have alt.
# Run after node seo/build.mjs:  python3 seo/check.py
import os,re,sys,collections,html
D='dist'; pages={}
for r,_,fs in os.walk(D):
    if r.startswith('dist/admin') or r.startswith('dist/social'): continue
    for f in fs:
        if f.endswith('.html'): pages[os.path.join(r,f)]=open(os.path.join(r,f),encoding='utf8').read()
def url(p):
    u=p[len(D):].replace('.html','')
    return '/' if u=='/index' else u
exists=set(url(p) for p in pages)
for r,_,fs in os.walk(D):
    for f in fs: exists.add(os.path.join(r,f)[len(D):])
T=collections.Counter();Ds=collections.Counter();C=collections.Counter();bad=[]
for p,h in pages.items():
    if p.endswith('404.html'): continue
    t=re.findall(r'<title>(.*?)</title>',h,re.S); d=re.findall(r'<meta name="description" content="([^"]*)"',h); c=re.findall(r'<link rel="canonical" href="([^"]*)"',h); h1=re.findall(r'<h1[\s>]',h)
    if len(t)!=1 or len(d)!=1 or len(c)!=1 or len(h1)!=1: bad.append((p,'counts',len(t),len(d),len(c),len(h1)))
    for x in t: T[x]+=1
    for x in d: Ds[x]+=1
    for x in c: C[x]+=1
    vis=re.sub(r'<script.*?</script>','',h,flags=re.S)
    if re.search(r'undefined|\{city\}|\{\w+\}|NaN',vis): bad.append((p,'placeholder'))
    for a in re.findall(r'href="(/[^"#?]*)',h):
        a=a.rstrip('/') or '/'
        if a not in exists and a+'.html' not in exists and not a.startswith('/admin'): bad.append((p,'link',a))
    for img in re.findall(r'<img[^>]*>',h):
        if 'alt=' not in img: bad.append((p,'noalt'))
dup=lambda c:[k for k,v in c.items() if v>1]
print('pages',len(pages),'bad',len(bad)); print(bad[:15]); print('dupT',dup(T)[:5],'dupD',dup(Ds)[:5],'dupC',dup(C)[:5])
