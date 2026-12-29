# Flow 雲帶 → 512×240 透明雲牆（左右無縫、2px 格、第 2 章雲色）
import numpy as np, json
from PIL import Image
from scipy import ndimage as nd
import sys
SRC=sys.argv[1] if len(sys.argv)>1 else 'raw/cloudwall-1.png';OUT=sys.argv[2] if len(sys.argv)>2 else 'cloudwall-S.png';FLIP=len(sys.argv)>3 and sys.argv[3]=='flip';ROT=len(sys.argv)>3 and sys.argv[3]=='rot'
src=np.array(Image.open(SRC).convert('RGB')).astype(float)
if FLIP: src=src[::-1]
if ROT: src=np.rot90(src,-1).copy()
H0,W0=src.shape[:2]
mag=(src[...,0]>180)&(src[...,2]>180)&(src[...,1]<110)
rows=np.where((~mag).mean(1)>0.02)[0];top=rows.min()-4
TW,TH=512,240;OV=72;s=(TW+OV+2)/W0;BH=int(round(TH/s))
band=src[top:top+BH];bm=mag[top:top+BH];print('top',top,'BH',BH,'avail',H0-top)
sw=int(round(band.shape[1]*s))
small=np.array(Image.fromarray(band.astype(np.uint8)).resize((sw,TH),Image.LANCZOS)).astype(float)
smag=np.array(Image.fromarray((bm*255).astype(np.uint8)).resize((sw,TH),Image.BILINEAR))>127
assert sw>=TW+OV, sw
# seamless: left OV columns = DP seam between continuation (small[:,TW:TW+OV]) and original start (small[:,0:OV])
A=small[:,TW:TW+OV];B=small[:,0:OV];Am=smag[:,TW:TW+OV];Bm=smag[:,0:OV]
cost=np.abs(A-B).sum(2)+300*(Am!=Bm)
n,m=cost.shape;acc=cost.copy();bk=np.zeros((n,m),int)
for i in range(1,n):
    p=np.stack([np.r_[np.inf,acc[i-1,:-1]],acc[i-1],np.r_[acc[i-1,1:],np.inf]]);j=p.argmin(0);acc[i]+=p[j,np.arange(m)];bk[i]=np.arange(m)+j-1
c=np.zeros(n,int);c[-1]=acc[-1].argmin()
for i in range(n-1,0,-1): c[i-1]=bk[i,c[i]]
T=small[:,:TW].copy();Tm=smag[:,:TW].copy()
for y in range(n):
    T[y,:c[y]]=A[y,:c[y]];Tm[y,:c[y]]=Am[y,:c[y]]
# luminance remap to ch2 cloud range, then quantize to ch2 cool cloud palette
PAL=np.array([[0xF5,0xED,0xE0],[0xE2,0xD8,0xCA],[0xCF,0xD5,0xCF],[0xB5,0xC9,0xCF],[0xB0,0xAA,0xA5]],float)
FILL=4
lum=T@[0.3,0.59,0.11];cl=~Tm
lo,hi=np.percentile(lum[cl],[3,97]);plo,phi=188,240
T2=T+((plo+(lum-lo)/(hi-lo)*(phi-plo))-lum)[...,None]
# 2px cells: mode of nearest palette index
d=((T2.reshape(-1,1,3)-PAL[None,:FILL])**2).sum(2);lab=d.argmin(1).reshape(TH,TW)
hc,wc=TH//2,TW//2
cells=lab.reshape(hc,2,wc,2).transpose(0,2,1,3).reshape(hc,wc,4)
cnt=np.stack([(cells==k).sum(2) for k in range(len(PAL))],-1).astype(float);cnt+=np.eye(len(PAL))[cells[...,0]]*0.5
mode=cnt.argmax(-1)
am=Tm.reshape(hc,2,wc,2).mean((1,3))<0.5      # cell is cloud if majority non-magenta
am=nd.binary_opening(am,np.ones((2,2)))|np.r_[np.zeros(hc-45,bool),np.ones(45,bool)][:,None]
# fill tiny holes, drop floating specks (wrap-aware via tiling 3x)
big=np.tile(am,(1,3));big=nd.binary_fill_holes(np.pad(big,((0,1),(0,0)),constant_values=True))[:-1]
lab3,nl=nd.label(big);keep=lab3==lab3[-1,wc];am=keep[:,wc:2*wc]
# bottom 40 cells (80px): solid shadow colour; 6-cell dither transition above it
SH=3
raw=mode.copy()
mode[-34:]=SH
# 上方 6 格：只把亮色留在雲團頂，其餘轉陰影色，避免一條硬線
K=raw[hc-47:hc-40]<=1
K=np.logical_and.accumulate(K,0)[1:]            # 只留從上面連下來的亮色
K=nd.binary_opening(np.tile(K,(1,3)),np.ones((1,4)))[:,wc:2*wc]   # 去掉細條
for k,yy in enumerate(range(hc-46,hc-34)):
    keep_light=K[k] if k<6 else np.zeros(wc,bool)
    mode[yy,~keep_light]=SH
# 前排雲團的下半圓往陰影帶裡收：每個亮色欄段往下延伸成半圓
light=np.zeros((hc,wc),bool);light[hc-46:hc-40]=K
row=light[hc-41]
if row.all(): row=row.copy();row[0]=False
st=int(np.argmin(row))          # start scanning from a dark cell so runs don't wrap
runs=[];x0=None
for i in range(wc+1):
    x=(st+i)%wc;v=row[x] and i<wc
    if v and x0 is None: x0=i
    if not v and x0 is not None: runs.append((x0,i));x0=None
for i0,i1 in runs:
    w=i1-i0
    if w<4: continue
    a_=w/2;c_=i0+a_;D=min(a_*0.7,7)
    for i in range(i0,i1):
        d=int(round(D*np.sqrt(max(0,1-((i+0.5-c_)/a_)**2))))
        if d>0: mode[hc-40:hc-40+d,(st+i)%wc]=np.where(np.arange(d)<d-1,1,2)
# 陰影帶上緣加一排較小、較暗的雲團蓋掉直線（畫在前排亮雲團後面、實心帶前面）
rng=np.random.default_rng(5);top0=hc-46
xs=[];x=rng.uniform(0,6)
while x<wc and not ROT: xs.append(x);x+=rng.uniform(7,12)
yy,xx=np.mgrid[0:hc,0:wc]
for cx in xs:
    r=rng.uniform(4.5,7.5);cy=top0+rng.uniform(0.5,2.5)+(3.0 if ROT else 0)
    dx=(xx+0.5-cx+wc/2)%wc-wc/2;dy=yy+0.5-cy
    m=(dx*dx+dy*dy<=r*r)&((mode==SH)|~am)
    # 左上亮緣 1 格、其餘中間色；底部融進陰影帶
    sh=((0.9*dx-0.45*dy) if ROT else (-0.45*dx+(0.9 if FLIP else -0.9)*dy))/r
    low=(dy/r>0.45) if ROT else ((dy/r>0.35)|(sh<=-0.1))
    mode[m&(sh>0.55)&~low]=1
    mode[m&(sh<=0.55)&~low]=2
    mode[m&low]=SH
    am|=m
if ROT:
    # 直條：陰影帶邊界改成一排圓弧（淺色雲團凸進陰影帶），消掉直線
    rng2=np.random.default_rng(11);x=rng2.uniform(0,4);prof=np.zeros(wc)
    xs_=np.arange(wc)+0.5
    while x<wc:
        r=rng2.uniform(4,7)
        d=(xs_-x+wc/2)%wc-wc/2
        prof=np.maximum(prof,np.sqrt(np.clip(r*r-d*d,0,None))*0.8)
        x+=rng2.uniform(7,11)
    y0=hc-40
    zz=mode[hc-47:hc-40];zz[zz==SH]=2
    for xx_ in range(wc):
        p=int(round(prof[xx_]))
        seg=slice(y0,y0+p)
        col=mode[seg,xx_]
        mode[seg,xx_]=np.where(col==SH,2,col)
# outline: top silhouette 1 cell in B0AAA5 (index 5), not too dark
edge=am&~np.roll(am,1,0);edge[0]=am[0]
mode[edge]=4
rgba=np.zeros((hc,wc,4),np.uint8);rgba[...,:3]=PAL[mode];rgba[...,3]=am*255
out=np.repeat(np.repeat(rgba,2,0),2,1)
if FLIP: out=out[::-1]
if ROT: out=np.rot90(out,1).copy()
Image.fromarray(out).save(OUT)
print('seam cols',c.min(),c.max(),'colors',len(np.unique(out[out[...,3]>0][:,:3],axis=0)),'alpha',np.unique(out[...,3]))
