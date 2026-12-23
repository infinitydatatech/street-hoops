"""把 MakeHuman (CC0) 的基础人体处理成球员蒙皮网格与低模观众。
用法: python build_humans.py <makehuman/data 目录> <输出目录>"""
import sys,json,numpy as np,fast_simplification as fs
D,OUT=sys.argv[1],sys.argv[2]
V=[];F=[];G=[];g=''
for l in open(D+'/3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f': F.append([int(x.split('/')[0])-1 for x in p[1:5]]);G.append(g)
V=np.array(V);NV=len(V)
def target(n):
    d=np.zeros((NV,3))
    for l in open(f'{D}/targets/macrodetails/{n}.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split();d[int(a[0])]=[float(x) for x in a[1:4]]
    return d
def human(parts):
    v=V.copy()
    for n,w in parts: v+=target(n)*w
    return v
sk=json.load(open(D+'/rigs/default.mhskel'));B=sk['bones'];J=sk['joints'];W=json.load(open(D+'/rigs/default_weights.mhw'))['weights']
KEEP=['root','spine04','spine02','neck01','head']
for s in 'LR':
    KEEP+=[f'{b}.{s}' for b in('clavicle','upperarm01','lowerarm01','lowerarm02','wrist')]+[f'finger{i}-{j}.{s}' for i in range(1,6) for j in(1,2,3)]+[f'{b}.{s}' for b in('upperleg01','lowerleg01','foot','toe1-1')]
def keep(b):
    if b.startswith('toe'): return 'toe1-1'+b[-2:]
    while b not in KEEP: b=B[b]['parent'] or 'root'
    return b
IDX={b:i for i,b in enumerate(KEEP)}
PAR=[-1 if b=='root' else IDX[keep(B[b]['parent'])] for b in KEEP]
WM=np.zeros((NV,len(KEEP)))
for b,l in W.items():
    for i,w in l: WM[i,IDX[keep(b)]]+=w
WM[WM.sum(1)==0,IDX['head']]=1   # 眼睛等
WM/=WM.sum(1,keepdims=True)
def joints(v): return np.array([v[J[B[b]['head']]].mean(0) for b in KEEP])
def tris(fs_): return np.array([t for f in fs_ for t in((f[0],f[1],f[2]),(f[0],f[2],f[3]))])
def normals(v,t):
    n=np.zeros_like(v);c=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    for k in range(3): np.add.at(n,t[:,k],c)
    l=np.linalg.norm(n,axis=1,keepdims=True);n=np.where(l>1e-9,n/np.maximum(l,1e-12),[0,1,0]);return n
def smooth(v,faces,mask,it,k=.5):
    # 边界点只沿边界平滑，避免衣摆、领口向内收缩
    from collections import Counter
    cnt=Counter(tuple(sorted((f[i],f[(i+1)%4]))) for f in faces for i in range(4));bd={i for q,c in cnt.items() if c==1 for i in q}
    e=np.array([d for q,c in cnt.items() for d in(q,q[::-1]) if d[0] not in bd or c==1])
    v=v.copy()
    for _ in range(it):
        a=np.zeros_like(v);c=np.zeros(len(v));np.add.at(a,e[:,0],v[e[:,1]]);np.add.at(c,e[:,0],1)
        m=mask&(c>0);v[m]+=(a[m]/c[m,None]-v[m])*k
    return v
BODY=[f for f,g in zip(F,G) if g=='body'];EYE=[f for f,g in zip(F,G) if g in('helper-l-eye','helper-r-eye')]
bi=lambda *p:[i for i,b in enumerate(KEEP) if b.startswith(p)]
ARM=bi('upperarm','lowerarm','wrist','finger');LEG=bi('upperleg','lowerleg','foot','toe');LOW=bi('lowerleg','foot','toe');FT=bi('foot','toe');HD=bi('head');NK=bi('neck')
def prep(parts,height):
    v=human(parts);b=np.unique(np.array(BODY));lo=v[b,1].min();s=height/(v[b,1].max()-lo);v=(v-[0,lo,0])*s
    return v,joints(v)
# 区域：0 皮肤 1 球衣/上衣 2 短裤/裤 3 鞋 4 袜 5 头发 6 发带 7 眼白 8 瞳孔 9 鞋底 10 滚边
def pack(parts):
    P=[];N=[];S=[];R=[];T=[];o=0
    for v,n,w,r,t in parts:
        u,inv=np.unique(t,return_inverse=True);P.append(v[u]);N.append(n[u]);S.append(w[u]);R.append(np.broadcast_to(r,(len(v),))[u]);T.append(inv.reshape(-1,3)+o);o+=len(u)
    return np.vstack(P),np.vstack(N),np.vstack(S),np.concatenate(R),np.vstack(T)
def player():
    v,j=prep([('african-male-young',1),('universal-male-young-maxmuscle-averageweight',.62),('universal-male-young-averagemuscle-averageweight',.38),('height/male-young-maxmuscle-averageweight-maxheight',.5),('proportions/male-young-maxmuscle-averageweight-idealproportions',.8)],1.98)
    ji=lambda b:j[IDX[b]]
    bt=tris(BODY);n=normals(v,bt);wa=WM[:,ARM].sum(1);y=v[:,1];hip=ji('upperleg01.L')[1];knee=ji('lowerleg01.L')[1];ank=ji('foot.L')[1];nk=ji('neck01')[1];sh=ji('upperarm01.L')
    parts=[]
    waist=hip+.09
    jer=lambda f:all((wa[i]<.42) and y[i]>hip-.09 and WM[i,NK+HD].sum()<.3 and y[i]<nk+.03 for i in f) and np.mean([abs(v[i,0]) for i in f])<abs(sh[0])+.012
    sho=lambda f:all(y[i]<waist+.05 and y[i]>knee+.02 and wa[i]<.2 for i in f)
    jf=[f for f in BODY if jer(f)];sf=[f for f in BODY if sho(f)]
    def cloth(faces,off,it):
        m=np.zeros(NV,bool);m[np.unique(np.array(faces))]=True
        c=v+n*off[:,None]
        for _ in range(4):
            c=smooth(c,faces,m,it,.5);d=((c-v)*n).sum(1);c+=n*np.maximum(0,off*.6-d)[:,None]
        c=smooth(c,faces,m,2,.4)
        return c
    offj=.014+.02*np.clip((nk-.18-y)/.3,0,1)+.014*np.clip((waist+.1-y)/.12,0,1);cj=cloth(jf,offj,22)
    offs=.012+.06*np.clip((waist-y)/(waist-knee),0,1)**.8;cs=cloth(sf,offs,26)
    # 裤腿外张
    for i in np.unique(np.array(sf)):
        k=np.clip((hip-.03-y[i])/(hip-knee)*1.3,0,1)
        if k>0:
            leg=ji('upperleg01.L' if v[i,0]>0 else 'upperleg01.R');lk=ji('lowerleg01.L' if v[i,0]>0 else 'lowerleg01.R');c=leg+(lk-leg)*k;d=cs[i]-c;d[1]=0;cs[i]+=d*.3*k
    edge=lambda faces:(lambda cnt:{i for e,c in cnt.items() if c==1 for i in e})(__import__('collections').Counter(tuple(sorted((f[i],f[(i+1)%4]))) for f in faces for i in range(4)))
    for faces,c,r in((jf,cj,1),(sf,cs,2)):
        t=tris(faces);reg=np.full(NV,r);reg[list(edge(faces))]=10;nn=normals(c,t);parts.append((c,nn,WM,reg,t))
        # 布料内侧
        parts.append((c-nn*.004,-nn,WM,np.full(NV,r),t[:,::-1]))
    cov=set(np.unique(np.array(jf)))|set(np.unique(np.array(sf)));ed=edge(jf)|{i for i in edge(sf) if y[i]<hip};near=set(ed)
    for _ in range(2): near|={i for f in BODY if any(k in near for k in f) for i in f}
    inner=cov-near
    # 鞋
    foot=WM[:,FT].sum(1);shoe=np.array([(foot[i]>.5 and y[i]<ank+.045) for i in range(NV)]);vb=v.copy()
    shoeF=[f for f in BODY if all(shoe[i] for i in f)];m=np.zeros(NV,bool);m[np.unique(np.array(shoeF))]=True
    sv=smooth(v+n*.012,shoeF,m,14,.6);sv=np.where(m[:,None],sv+normals(sv,tris(shoeF))*.013,sv);sv[:,1]=np.maximum(sv[:,1],.004);sv[m&(sv[:,1]<.03),1]*=.5
    reg=np.where(sv[:,1]<.028,9,3);fz=ji('foot.L')[2];reg[(sv[:,1]>=.034)&(sv[:,1]<.1)&(np.abs(sv[:,2]-fz-.05-sv[:,1]*.5)<.022)]=10;reg[(sv[:,2]<fz-.045)&(sv[:,1]>.06)]=10;parts.append((sv,normals(sv,tris(shoeF)),WM,reg,tris(shoeF)));hidden=inner|{i for i in np.nonzero(m)[0] if y[i]<ank}
    # 身体
    head_y=ji('head')[1];top=v[np.unique(np.array(BODY)),1].max();hw=WM[:,HD].sum(1)
    reg=np.zeros(NV,int);bv=v.copy()
    zc=ji('head')[2];hl=top-.105+np.clip((v[:,2]-zc)/.12,-1,1)*.03-np.clip(-(v[:,2]-zc)/.08,0,1)*.075
    hair=(hw>.6)&(y>hl);reg[hair]=5;bv[hair]+=n[hair]*.007
    ear=(hw>.6)&(abs(v[:,0])>.082)&(y<top-.09);reg[ear]=0
    band=(hw>.6)&(abs(y-(top-.092+np.clip((v[:,2]-zc)/.12,-1,1)*.012))<.017);reg[band]=6;bv[band]=v[band]+n[band]*.011
    sock=(WM[:,LOW].sum(1)>.5)&(y<ank+.17)&~m;reg[sock]=4;bv[sock]+=n[sock]*.005
    bf=[f for f in BODY if not all(i in hidden for i in f)];t=tris(bf);parts.append((bv,normals(bv,tris(BODY)),WM,reg,t))
    et=tris(EYE);en=normals(v,et);reg=np.full(NV,7);ez=v[np.unique(et),2].max();reg[v[:,2]>ez-.0022]=8;parts.append((v,en,WM,reg,et))
    P,N,S,R,T=pack(parts)
    o=np.argsort(-S,axis=1)[:,:4];w=np.take_along_axis(S,o,1);w/=w.sum(1,keepdims=True)
    hdr=dict(bones=KEEP,parents=PAR,joints=np.round(j,5).tolist(),nv=len(P),nt=len(T))
    h=json.dumps(hdr,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
    import io,base64;f=io.BytesIO()
    if 1:
        f.write(np.uint32(len(h)).tobytes());f.write(h);f.write(P.astype('<f4').tobytes());f.write((N*127).round().astype('i1').tobytes());f.write(b'\0'*(-(len(N)*3)%4))
        f.write((w*255).round().astype('u1').tobytes());f.write(o.astype('u1').tobytes());f.write(R.astype('u1').tobytes());f.write(b'\0'*(-len(R)%4));f.write(T.astype('<u4').tobytes())
    json.dump({'b64':base64.b64encode(f.getvalue()).decode()},open(OUT+'/player.json','w'))
    print('player',len(P),len(T),{b:np.round(j[IDX[b]],3).tolist() for b in('root','upperarm01.L','lowerarm01.L','wrist.L','finger3-1.L','finger3-3.L','finger1-1.L','upperleg01.L','lowerleg01.L','foot.L','toe1-1.L','head')})
def rotv(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);c=np.cross(a,b);d=a@b;K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]);return np.eye(3)+K+K@K/(1+d)
def rx(a): c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def pose(v,j,dirs,lean=0):
    R=[None]*len(KEEP);pj=[None]*len(KEEP);child={'upperarm01':'lowerarm01','lowerarm01':'wrist','upperleg01':'lowerleg01','lowerleg01':'foot'}
    for i,b in enumerate(KEEP):
        p=PAR[i];Rp=np.eye(3) if p<0 else R[p];pj[i]=j[i] if p<0 else pj[p]+Rp@(j[i]-j[p]);r=Rp
        if b=='spine04': r=rx(lean)
        if b in dirs:
            c=IDX[child[b[:-2]]+b[-2:]];r=rotv(j[c]-j[i],np.array(dirs[b],float))
        if b[:4] in('foot',) : r=np.eye(3)
        R[i]=r
    out=np.zeros_like(v)
    for i in range(len(KEEP)): out+=WM[:,i:i+1]*((v-j[i])@R[i].T+pj[i])
    return out
def spect(sex,muscle,race,h,dirs,lean,name,nt=300):
    pre=[(f'{race}-{sex}-young',1),(f'universal-{sex}-young-{muscle}muscle-averageweight',1)]
    v,j=prep(pre,h);wa=WM[:,ARM].sum(1);y=v[:,1];t=tris(BODY);n=normals(v,t)
    el=IDX['lowerarm01.L'];nk=j[IDX['neck01']][1];hip=j[IDX['upperleg01.L']][1];fa=WM[:,[IDX[b] for b in KEEP if b.startswith(('lowerarm','wrist','finger'))]].sum(1)
    reg=np.zeros(NV,int);reg[(y<nk+.01)&(fa<.5)]=1;reg[(WM[:,LEG].sum(1)>.4)|((y<hip+.05)&(wa<.1))]=2;reg[WM[:,FT].sum(1)>.5]=3
    top=v[np.unique(np.array(BODY)),1].max();zc=j[IDX['head']][2];hw=WM[:,HD].sum(1);low=.17 if sex=='female' else .06
    hair=(hw>.5)&(y>top-.095-np.clip(-(v[:,2]-zc-.02)/.06,0,1)*low);reg[hair]=5;off=np.where(hair,.02 if sex=='female' else .012,0)+np.where((reg==1)|(reg==2),.014,0)
    v=v+n*off[:,None];w=pose(v,j,dirs,lean)
    u,inv=np.unique(t,return_inverse=True);P=w[u].astype('f4');T=inv.reshape(-1,3).astype('i4')
    # 头部加权保留：先整体简化
    p2,t2=fs.simplify(P,T,target_count=nt,agg=4)
    from scipy.spatial import cKDTree
    # 按面分区，拆分顶点得到干净的颜色边界
    kd=cKDTree(P);cen=p2[t2].mean(1);_,k=kd.query(cen,k=5);rg=np.array([np.bincount(r).argmax() for r in reg[u][k]])
    nn=normals(p2,t2);ar=np.linalg.norm(np.cross(p2[t2[:,1]]-p2[t2[:,0]],p2[t2[:,2]]-p2[t2[:,0]]),axis=1);t2,rg=t2[ar>1e-7],rg[ar>1e-7];pos=p2[t2].reshape(-1,3);nor=nn[t2].reshape(-1,3);rr=np.repeat(rg,3)
    key=np.round(np.hstack([pos,rr[:,None]]),5);_,ix,iv=np.unique(key,axis=0,return_index=True,return_inverse=True)
    root=np.array([0,(np.percentile(pos[:,1],0)),0])
    print(name,len(ix),len(t2));return dict(name=name,p=np.round(pos[ix]-root,3).ravel().tolist(),n=np.round(nor[ix],2).ravel().tolist(),r=rr[ix].tolist(),i=iv.ravel().tolist())
player()
sit={'upperleg01.L':(.12,-.12,1),'upperleg01.R':(-.12,-.12,1),'lowerleg01.L':(0,-1,-.05),'lowerleg01.R':(0,-1,-.05)}
A=lambda ul,ll,ur,lr:{'upperarm01.L':ul,'lowerarm01.L':ll,'upperarm01.R':ur,'lowerarm01.R':lr}
S=[spect('male','average','caucasian',1.78,{**sit,**A((.2,-1,.35),(-.25,-.35,1),(-.2,-1,.35),(.25,-.35,1))},.12,'sit0'),
   spect('female','average','asian',1.66,{**sit,**A((.2,-1,.3),(-.6,-.1,1),(-.2,-1,.3),(.6,-.1,1))},.06,'sit1'),
   spect('male','max','african',1.84,{**sit,**A((.35,-1,.5),(-.5,.75,.6),(-.35,-1,.5),(.5,.75,.6))},.22,'sit2'),
   spect('male','average','african',1.8,A((.45,1,.1),(.05,1,.1),(-.45,1,.15),(-.1,1,.1)),-.05,'up0'),
   spect('female','average','caucasian',1.68,A((.6,.7,.3),(-.3,1,.1),(-.6,.6,.3),(.4,1,.2)),0,'up1'),
   spect('male','average','asian',1.76,A((.3,-1,.2),(-.4,.3,1),(-.5,1,.2),(.1,1,.05)),0,'up2')]
json.dump(S,open(OUT+'/../src/game/crowd.json','w'),separators=(',',':'))
