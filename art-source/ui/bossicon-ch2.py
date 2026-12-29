# 第 2 章頭目地圖圖示：齒輪邊的時鐘（16×16，描邊 #2F2718，同獎牌規格）
import numpy as np
from PIL import Image
C={'O':'#2F2718','B':'#C9874F','b':'#9A5E3B','d':'#6E3F2A','W':'#EFE6C8','w':'#D9CBA6','H':'#463F2C','R':'#A25141'}
G=["......OOOO......",
   "..OO.OBBBbO.OO..",
   ".OBBOBBBBbbObbO.",
   ".OBBBOOOOOObbbO.",
   "..OBOWWWWWwObO..",
   ".OBOWWWHWWWwObO.",
   "OBBOWWWHWWWwObbO",
   "OBOWWWWHWWWWwObO",
   "OBOWWWWHHHHWwObO",
   "OBBOWWWWWWWwObbO",
   ".OBOwWWWWWWwObO.",
   "..ObOwwWWwwObdO.",
   ".ObbbOOOOOObddO.",
   ".ObbOdbbbbdOddO.",
   "..OO.Odddd.OOO..",
   "......OOOO......"]
a=np.zeros((16,16,4),np.uint8)
for y,row in enumerate(G):
    assert len(row)==16,(y,len(row))
    for x,c in enumerate(row):
        if c in C: a[y,x,:3]=[int(C[c][i:i+2],16) for i in (1,3,5)];a[y,x,3]=255
im=Image.fromarray(a);im.save('bossicon-ch2-16-native.png')
for s in (2,3): im.resize((16*s,16*s),0).save(f'bossicon-ch2-16-x{s}.png')
m=Image.open('../medal-v1/medal-16-native.png')
P=Image.new('RGBA',(16*2+16*3+30+16*3+10,60),(58,46,36,255));P.alpha_composite(im.resize((32,32),0),(8,14));P.alpha_composite(im.resize((48,48),0),(52,6));P.alpha_composite(m.resize((48,48),0),(110,6))
P.resize((P.width*4,P.height*4),0).save('bossicon-ch2-preview-zoom4.png')
