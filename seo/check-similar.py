# Near-duplicate check (Autopilot rule: no two pages more than 70% the same). 5-word overlap of the main text, without link lists and the contact block.
# Run after node seo/build.mjs:  python3 seo/check-similar.py
import re,itertools,sys,glob,os
def words(p):
    h=open(p).read(); m=re.search(r'<main.*?</main>',h,re.S).group(0)
    m=re.sub(r'<section class="(ct-more|pf-cta)".*?</section>','',m,flags=re.S)
    return re.sub(r'<[^>]+>',' ',m).lower().split()
def sh(w,n=5): return {' '.join(w[i:i+n]) for i in range(len(w)-n+1)}
def sim(a,b): A,B=sh(words(a)),sh(words(b)); return len(A&B)/len(A|B)
cities=[os.path.basename(d) for d in glob.glob('dist/*') if os.path.isdir(d) and os.path.exists(d+'.html') and d.split('/')[-1] not in('services','guides','projects','admin','assets')]
worst=[]
kws=sorted({os.path.basename(f)[:-5] for c in cities for f in glob.glob(f'dist/{c}/*.html')})
for kw in kws:
    fs=[f'dist/{c}/{kw}.html' for c in cities if os.path.exists(f'dist/{c}/{kw}.html')]
    for a,b in itertools.combinations(fs,2): worst.append((sim(a,b),a,b))
for c in cities:
    fs=glob.glob(f'dist/{c}/*.html')
    for a,b in itertools.combinations(fs,2): worst.append((sim(a,b),a,b))
worst.sort(reverse=True)
print('pairs',len(worst),'over 0.70:',sum(1 for w in worst if w[0]>0.7)); print(worst[:5]); print('median',worst[len(worst)//2][0])
