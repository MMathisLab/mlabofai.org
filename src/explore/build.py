import sys,json,base64,numpy as np
from scipy import ndimage as ndi
from skimage import measure,draw
import fast_simplification as fs
D='/home/claude/w/dl/'; OUT={}
def b64(a): return base64.b64encode(a.tobytes()).decode()
def pack(name,V,F,extra=None):
    t=V[F]; vol=np.einsum('ij,ij->',t[:,0],np.cross(t[:,1],t[:,2]))
    if vol<0: F=F[:,::-1].copy(); print('flipped',name)

    lo,hi=V.min(0),V.max(0); q=np.round((V-lo)/(hi-lo)*65535).astype('<u2')
    OUT[name]=dict(lo=lo.round(5).tolist(),hi=hi.round(5).tolist(),v=b64(q),f=b64(F.astype('<u2')),n=len(V)); OUT[name].update(extra or {})
    print(name,len(V),len(F),lo,hi)
# ---- human ----
V=[];faces=[];joints={};g=None;gv={}
for l in open(D+'base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g=l[2:].strip()
    elif l.startswith('f '):
        idx=[int(t.split('/')[0])-1 for t in l.split()[1:]]
        if g=='body': faces.append(idx)
        elif g.startswith('joint-'): gv.setdefault(g[6:],set()).update(idx)
V=np.array(V)
for f in('caucasian-male-young','caucasian-female-young'):
    for l in open(D+f+'.target'):
        if l[0]=='#' or not l.strip(): continue
        t=l.split(); V[int(t[0])]+=.5*np.array([float(x) for x in t[1:4]])
J={k:V[list(s)].mean(0) for k,s in gv.items()}
tri=np.array([t for f in faces for t in ([f[0],f[1],f[2]],[f[0],f[2],f[3]]) ] if all(len(f)==4 for f in faces) else [t for f in faces for k in range(1,len(f)-1) for t in [[f[0],f[k],f[k+1]]]])
used=np.unique(tri); rm=-np.ones(len(V),int); rm[used]=np.arange(len(used)); tri=rm[tri]
bones=['hips','spine','chest','neck','head']+[b+s for s in'LR' for b in('clav','uarm','farm','hand','thigh','shin','foot')]
bi={b:i for i,b in enumerate(bones)}
def mp(n):
    s=n[-1] if n[-2:] in('.L','.R') else ''
    b=n[:-2] if s else n
    if b.startswith(('finger','metacarpal','wrist')): return 'hand'+s
    if b.startswith('toe') or b=='foot': return 'foot'+s
    if b.startswith('lowerleg'): return 'shin'+s
    if b.startswith('upperleg'): return 'thigh'+s
    if b.startswith('lowerarm'): return 'farm'+s
    if b.startswith('upperarm'): return 'uarm'+s
    if b.startswith(('clavicle','shoulder')): return 'clav'+s
    if b in('root','pelvis','spine05'): return 'hips'
    if b in('spine04','spine03'): return 'spine'
    if b in('spine02','spine01','breast'): return 'chest'
    if b.startswith('neck'): return 'neck'
    return 'head'
W=np.zeros((len(V),len(bones)))
for n,a in json.load(open(D+'default_weights.mhw'))['weights'].items():
    for i,w in a: W[int(i),bi[mp(n)]]+=w
W=W[used]; top=np.argsort(-W,1)[:,:4]; tw=np.take_along_axis(W,top,1); tw/=np.maximum(tw.sum(1,keepdims=True),1e-9)
S=.1; H=V[used]*S; y0=H[:,1].min(); H[:,1]-=y0
def j(k): p=J[k]*S; return [round(float(p[0]),4),round(float(p[1]-y0),4),round(float(p[2]),4)]
bp={'hips':j('pelvis'),'spine':j('spine-3'),'chest':j('spine-2'),'neck':j('neck') if 'neck' in J else j('spine-1'),'head':j('head')}
for s in'LR':
    q=s.lower()
    for b,k in(('clav','clavicle'),('uarm','shoulder'),('farm','elbow'),('hand','hand'),('thigh','upper-leg'),('shin','knee'),('foot','ankle')): bp[b+s]=j(f'{q}-{k}')
ex={k:j(k) for k in J if k.split('-')[-1] in('eye',) or 'finger-3-4' in k or 'toe-1-3' in k or 'toe-3' in k or 'head' in k}
print(sorted(J)); print(bp)
pack('human',H,tri,dict(bones=bones,joints=bp,extra=ex,si=b64(top.astype('u1')),sw=b64((tw*255).round().astype('u1'))))
# ---- mouse (cm; x forward, y up, z right) ----
h=.055; xs=np.arange(-7.8,6.3,h,dtype='f4'); ys=np.arange(.4,5.7,h,dtype='f4'); zs=np.arange(-1.75,1.75,h,dtype='f4')
P=np.stack(np.meshgrid(xs,ys,zs,indexing='ij'),-1)
def ell(c,r):
    q=(P-np.array(c,'f4'))/np.array(r,'f4'); return (np.linalg.norm(q,axis=-1)-1)*min(r)
def cone(a,b,ra,rb):
    a=np.array(a,'f4');b=np.array(b,'f4');d=b-a;t=np.clip(((P-a)@d)/(d@d),0,1); return np.linalg.norm(P-a-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
def smin(a,b,k): hh=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-hh)+a*hh-k*hh*(1-hh)
def disc(c,nrm,r,th):
    n=np.array(nrm,'f4');n/=np.linalg.norm(n);q=P-np.array(c,'f4');h_=q@n;rad=np.linalg.norm(q-h_[...,None]*n,axis=-1); cup=.17*np.clip(1-(rad/r)**2,0,1); h_=h_+cup
    w=np.maximum(rad-(r-th),0); return np.sqrt(w**2+h_**2)-th
sp=[(-.95,4.12,0,.8),(.1,4.08,0,1.15),(1.25,3.8,0,1.0),(2.35,3.22,0,.88),(3.3,2.85,0,.74)]
d=None
for p,q in zip(sp,sp[1:]):
    c=cone(p[:3],q[:3],p[3],q[3]); d=c if d is None else smin(d,c,.25)
d=smin(d,cone((3.55,2.74,0),(4.4,2.42,0),.74,.72),.3); d=smin(d,cone((4.5,2.28,0),(5.6,1.7,0),.6,.25),.25); d=smin(d,ell((5.83,1.6,0),(.13,.11,.13)),.08)
KPT={}; SEG=[]
def limb(nm,pts,rad,k): # bones nm0..
    global d
    for i in range(len(pts)-1):
        d=smin(d,cone(pts[i],pts[i+1],rad[i],rad[i+1]),k[i]); SEG.append((nm+str(i),pts[i],pts[i+1]))
    KPT[nm]=pts
for s,n in((1,'fR'),(-1,'fL')):
    e,w,p=((2.96,1.8),(3.38,1.05),(3.86,.93)) if s>0 else ((3.3,2.05),(3.66,1.48),(4.16,1.42))
    z=.62*s; limb(n,[(2.95,2.6,.5*s),(*e,z),(*w,z),(*p,z)],[.44,.26,.15,.14],[.25,.12,.08])
    for t in range(4): d=smin(d,cone((p[0]-.05,p[1],z+(t-1.5)*.07),(p[0]+.3,p[1]-.16-.05*abs(t-1.5),z+(t-1.5)*.17),.07,.05),.04)
for s,n in((1,'hR'),(-1,'hL')):
    kn,an,ft=((-.45,3.5),(-1.5,3.4),(-1.5,2.62)) if s>0 else ((-.8,3.62),(-1.9,3.85),(-1.95,2.95))
    z=.85*s; limb(n,[(-.65,3.95,.6*s),(*kn,z),(*an,z),(*ft,z)],[.72,.42,.2,.15],[.3,.14,.1])
    for t in range(4): d=smin(d,cone((ft[0],ft[1]+.04,z+(t-1.5)*.07),(ft[0]-.16+.02*t,ft[1]-.34,z+(t-1.5)*.16),.075,.055),.04)
for s in(-1,1):
    d=smin(d,disc((3.72,3.62,s*.8),(.55,.2,s*.8),.68,.12),.12); d=smin(d,cone((3.85,3.0,s*.5),(3.78,3.35,s*.68),.22,.14),.12)
from scipy.interpolate import CubicSpline
kt=np.array([(-1.0,4.38,0),(-3.08,4.65,0),(-4.97,4.49,0),(-6.24,4.06,0),(-7.4,3.62,0)]); tc=CubicSpline(range(5),kt); cs=tc(np.linspace(0,4,29)); tl=None
for i in range(28):
    c=cone(cs[i],cs[i+1],.27-.0073*i,.263-.0073*i); tl=c if tl is None else np.minimum(tl,c)
d=smin(d,tl,.3)
for i in range(4): SEG.append(('t%d'%i,tuple(kt[i]),tuple(kt[i+1])))
KPT['t']=[tuple(p) for p in kt]
d=ndi.gaussian_filter(d,.5)
v,f,_,_=measure.marching_cubes(d,0); v=v*h+np.array([xs[0],ys[0],zs[0]])
v,f=fs.simplify(v.astype('f4'),f.astype('i4'),target_count=18000); 
sel=v[(abs(v[:,0]-5.0)<.1)&(abs(v[:,1]-2.4)<.1)]; ez=float(abs(sel[:,2]).max())
def sdist(p,a,b): a=np.array(a);b=np.array(b);q=b-a;t=np.clip(((p-a)@q)/(q@q),0,1); return np.linalg.norm(p-a-t[:,None]*q,axis=1)
tor=np.min([sdist(v,p[:3],q[:3])-(p[3]+q[3])/2*.85 for p,q in zip(sp,sp[1:])]+[sdist(v,(3.55,2.74,0),(5.8,1.6,0))-.4],0)
rb={'f':[.3,.2,.14],'h':[.5,.28,.16],'t':[.22,.18,.13,.08]}
mb=['torso']+[n for n,_,_ in SEG]; D_=[tor]+[sdist(v,a,b)-rb[n[0]][int(n[-1])] for n,a,b in SEG]
D_=np.array(D_).T; dm=D_.min(1,keepdims=True); W=np.exp(-((D_-dm)/.13)**2); W[W<.02]=0
# a segment only blends with its chain neighbours or the torso
for i,n in enumerate(mb[1:],1):
    own=D_.argmin(1); nb=[i]+[k for k,m in enumerate(mb) if m[:-1]==n[:-1] and abs(int(m[-1])-int(n[-1]))==1] if n!='torso' else [i]
    if n[-1]=='0': nb.append(0)
    bad=(own==i); mask=np.ones(len(mb),bool); mask[nb]=False; W[np.ix_(bad,mask)]=0
top_=np.argsort(-W,1)[:,:4]; tw=np.take_along_axis(W,top_,1); tw/=tw.sum(1,keepdims=True)
mj={'torso':[0,0,0]}; mj.update({n:[round(float(x),3) for x in a] for n,a,_ in SEG})
pack('mouse',v,f,dict(eye=round(ez,3),bones=mb,joints=mj,kp={k:[[round(float(x),3) for x in p] for p in q] for k,q in KPT.items()},si=b64(top_.astype('u1')),sw=b64((tw*255).round().astype('u1'))))
# ---- brain (Allen CCFv3 grid, AP,LR,DV in 10um) ----
G=np.load(D+'brainGridData.npy').astype(int); strips=[];cur=[]
for p in G:
    if (p==0).all():
        if cur: strips.append(np.array(cur));cur=[]
    else: cur.append(p)
if cur: strips.append(np.array(cur))
cor=[s for s in strips if np.ptp(s[:,0])==0 and len(s)>10]; aps=sorted({int(s[0,0]) for s in cor}); print('strips',len(strips),'coronal AP',aps)
R=10; sd=[]
for ap in aps:
    m=np.zeros((116,82),bool)
    for s in cor:
        if s[0,0]==ap: rr,cc=draw.polygon(s[:,1]/R,s[:,2]/R,m.shape); m[rr,cc]=True
    sd.append(ndi.distance_transform_edt(m)-ndi.distance_transform_edt(~m))
sd=np.array(sd); from scipy.interpolate import PchipInterpolator
ap2=np.arange(aps[0]-40,aps[-1]+41,10); 
aps2=[aps[0]-40]+aps+[aps[-1]+40]; sd2=np.concatenate([[sd[0]-9],sd,[sd[-1]-9]])
vol=PchipInterpolator(aps2,sd2,axis=0)(ap2); vol=ndi.gaussian_filter(vol,(1.5,1,1)); vol=np.pad(vol,1,constant_values=-9)
v,f,_,_=measure.marching_cubes(-vol,0); v-=1
bv=np.stack([-(v[:,0]*10+ap2[0]-540)*.01, -(v[:,2]*R)*.01, (v[:,1]*R-570)*.01],1)  # mm: x anterior, y up, z right, bregma-centred AP/ML
full=bv.copy(); v2,f2=fs.simplify(bv.astype('f4'),f.astype('i4'),target_count=9000)
pack('brain',v2,f2)
gl=[]
for s in strips:
    if len(s)<6: continue
    s=s[::3]; gl.append(np.stack([-(s[:,0]-540)*.01,-s[:,2]*.01,(s[:,1]-570)*.01],1))
OUT['brainlines']=[b64((np.round(l*1000)).astype('<i2')) for l in gl]
print('lines pts',sum(map(len,gl)))
labs={l['acronym']:l for l in json.load(open(D+'wf/references/dorsal_cortex_ccf_labels.json'))}
from scipy.spatial import cKDTree
tree=cKDTree(full[:,[0,2]])
def top(x,z):
    i=tree.query_ball_point([x,z],.14); i=i or list(tree.query([x,z],k=4)[1]); return max(full[k,1] for k in i)
regs={}
print({k:labs['MOp'][k][:3] if isinstance(labs['MOp'][k],list) else labs['MOp'][k] for k in labs['MOp']})
for a in('MOp','SSp-ul','SSp-ll','SSp-tr','SSp-n','SSp-m','SSp-bfd','MOs','VISp'):
    for side in('left','right'):
        x=np.array(labs[a][side+'_x']);y=np.array(labs[a][side+'_y'])
        # wfield: x = ML mm (left negative), y = AP mm (posterior positive)
        n=max(1,len(x)//90); x,y=x[::n],y[::n]
        regs[a+'_'+side]=[[round(float(-yy),3),round(float(top(-yy,xx)),3),round(float(xx),3)] for xx,yy in zip(x,y)]
OUT['regions']=regs
for k in('MOp_left','SSp-ul_left'): print(k,np.array(regs[k]).min(0),np.array(regs[k]).max(0))

from PIL import Image; import io
pr=np.load(D+'wf/references/dorsal_cortex_projection.npy'); lid=lambda a:labs[a]['label']
m1=(pr==lid('MOp')).astype(float); s1=(pr==lid('SSp-ul')).astype(float)
ed=((np.abs(np.diff(pr,axis=0,prepend=0))>0)|(np.abs(np.diff(pr,axis=1,prepend=0))>0)).astype(float)
ch=[ndi.gaussian_filter(a,3)[::3,::3] for a in(m1,s1)]+[np.clip(ndi.gaussian_filter(ed,2.2)*4,0,1)[::3,::3]]
im=Image.fromarray((np.stack(ch,-1)*255).astype('u1')); bio=io.BytesIO(); im.save(bio,'PNG'); OUT['areas']='data:image/png;base64,'+base64.b64encode(bio.getvalue()).decode(); print('areas',im.size,len(bio.getvalue()),m1.sum(),s1.sum())

# ---- human brain (fsaverage5 pial + Diedrichsen 2009 cerebellum, Harvard-Oxford labels) ----
import nibabel as nb
NL=D+'nl/nilearn/datasets/data/fsaverage5/'; T305=np.array([[.9975,-.0073,.0176,-.0429],[.0146,1.0009,-.0024,1.5496],[-.0130,-.0093,.9971,1.1840]])
ho=nb.load(D+'ar/atlasreader/data/atlases/atlas_harvard_oxford.nii.gz'); hp=np.asarray(ho.dataobj); hl={l.strip().split(',',1)[1]:int(l.split(',')[0]) for l in open(D+'ar/atlasreader/data/atlases/labels_harvard_oxford.csv').readlines()[1:]}
def pick(keys): return [i for n,i in hl.items() if any(k in n for k in keys)]
sys.path.insert(0,'/home/claude/w/prep'); import attr as AT
short=lambda n:n.split('_(')[0].replace('’',"'").replace('__','_')
hl={short(n):i for n,i in hl.items()}
VAL={AT.full(k):(AT.P[k],AT.C_[k]) for k in AT.P}; MD=sum(p-c for p,c in VAL.values())/len(VAL)
miss=[n for n in VAL if n not in hl and not n.split('_',1)[-1].strip('VIXabCrus_') in('','Dentate','Interposed','I_I')]; print('unmatched to atlas:',miss)
RN=sorted(VAL); RI={n:i for i,n in enumerate(RN)}
inv=np.linalg.inv(ho.affine)
HV=[];HF=[];HR=[];HS=[];o=0
for side in('left','right'):
    g=nb.load(NL+f'pial_{side}.gii.gz'); vv=g.darrays[0].data; ff=g.darrays[1].data; sul=nb.load(NL+f'sulc_{side}.gii.gz').darrays[0].data
    m=vv@T305[:,:3].T+T305[:,3]; m2,f2=fs.simplify(m.astype('f4'),ff.astype('i4'),target_count=13000)
    ij=(m2@inv[:3,:3].T+inv[:3,3]).T
    sg='Left' if side=='left' else 'Right'; names=[n for n,i in hl.items() if n.startswith(sg) and i<96]; sc=np.zeros((len(names),len(m2)))
    for q,n in enumerate(names):
        vol=ndi.gaussian_filter(hp[...,hl[n]].astype(float),1.2)
        for k in(0,.05,.1):
            pt=m2*(1-k)+np.array([np.sign(m2[:,0].mean())*30,-15,10])*k
            sc[q]=np.maximum(sc[q],ndi.map_coordinates(vol,(pt@inv[:3,:3].T+inv[:3,3]).T,order=1)*(1-k))
    w=sc.argmax(0); HR.append(np.array([RI.get(names[w[t]],255) if sc[w[t],t]>6 else 255 for t in range(len(m2))]))
    HS.append(sul[cKDTree(m).query(m2)[1]]); HV.append(m2);HF.append(f2+o);o+=len(m2)
cb=nb.load(D+'atl-Anatom_space-MNI_dseg.nii'); ca=np.pad(np.asarray(cb.dataobj),2); solid=ndi.gaussian_filter((ca>0).astype(float),1.1)
v,f,_,_=measure.marching_cubes(solid,.45); v,f=fs.simplify(v.astype('f4'),f.astype('i4'),target_count=8000); lobid=ca; 
mni=(v-2)@cb.affine[:3,:3].T+cb.affine[:3,3]
tsv={int(l.split('\t')[0]):l.split('\t')[1] for l in open(D+'atl-Anatom.tsv').read().splitlines()[1:]}
idx=ndi.distance_transform_edt(ca==0,return_distances=False,return_indices=True); vi=np.clip(np.round(v).astype(int),0,np.array(ca.shape)-1).T
lab=ca[tuple(idx[:,vi[0],vi[1],vi[2]])]; HR.append(np.array([RI.get(tsv.get(int(x),''),255) for x in lab])); HV.append(mni);HF.append(f+o); rel=ndi.gaussian_filter((ca>0).astype(float),3); HS.append(np.zeros(len(v)))
Vh=np.concatenate(HV); Rid=np.concatenate(HR).astype('u1'); Sh=np.concatenate(HS); Fh=np.concatenate(HF); Sh=np.clip(.5+Sh/30,0,1)
# mesh orientation per part
Fs=[]
for fpart in HF:
    t=Vh[fpart]; vol=np.einsum('ij,ij->',t[:,0]-Vh.mean(0),np.cross(t[:,1]-Vh.mean(0),t[:,2]-Vh.mean(0))); Fs.append(fpart if vol>0 else fpart[:,::-1])
Fh=np.concatenate(Fs); Vs=np.stack([-Vh[:,0],Vh[:,2],Vh[:,1]],1)*.001
sv=[];sf=[];sr=[];so=0
for n,i in hl.items():
    if i<96 or n not in VAL: continue
    vol=ndi.gaussian_filter(hp[...,i].astype(float),1.2); vv,ff,_,_=measure.marching_cubes(vol,40); vv,ff=fs.simplify(vv.astype('f4'),ff.astype('i4'),target_count=500); mm=vv@ho.affine[:3,:3].T+ho.affine[:3,3]
    ff=ff if np.einsum('ij,ij->',mm[ff][:,0]-mm.mean(0),np.cross(mm[ff][:,1]-mm.mean(0),mm[ff][:,2]-mm.mean(0)))>0 else ff[:,::-1]
    sv.append(np.stack([-mm[:,0],mm[:,2],mm[:,1]],1)*.001); sf.append(ff+so); sr+= [RI[n]]*len(mm); so+=len(mm)
pack('hsub',np.concatenate(sv).astype('f4'),np.concatenate(sf),dict(rid=b64(np.array(sr,'u1'))))
pack('hbrain',Vs.astype('f4'),Fh,dict(rid=b64(Rid),sulc=b64((Sh*255).round().astype('u1')),names=RN,pat=[VAL[n][0] for n in RN],con=[VAL[n][1] for n in RN]))
seen=set(Rid)|set(sr); print('regions drawn',len(seen-{255}),'not drawn',[RN[i] for i in range(len(RN)) if i not in seen],'unlabeled verts',(Rid==255).mean().round(3))
# ---- MusBioMaus arm: recorded reach, pull, return (holds shortened) ----
import struct
def blob(f):
    b=base64.b64decode(open(D+f).read());n=struct.unpack('<I',b[:4])[0];return b,json.loads(b[4:4+n]),4+n
bb,bh,bo=blob('bones.b64'); mb_,mh,mo=blob('muscles.b64'); rp=json.load(open(D+'replay.json')); i2=lambda b,c,o_:np.frombuffer(b,'<i2',c,o_)
keep=[f for lo_,hi_ in((32,130),(344,400),(516,596)) for f in range(lo_,hi_,2)]; cuts=[k for k in range(1,len(keep)) if keep[k]-keep[k-1]>2]
KT=sum(mh['K']); bp=i2(bb,600*22*3,bo+bh['pos']).reshape(600,22,3)[keep]; bq=i2(bb,600*22*4,bo+bh['quat']).reshape(600,22,4)[keep]
mp_=i2(mb_,300*KT*3,mo).reshape(300,KT,3)[[k//2 for k in keep]]; act=np.frombuffer(base64.b64decode(rp['a']),'u1').reshape(600,50)[keep]; mk=i2(base64.b64decode(rp['model']),600*18,0).reshape(600,6,3)[keep]
mp_=mp_.copy(); o_=0
for kk in mh['K']:   # unused wrap points: repeat the neighboring valid point so the path stays connected
    for fr in range(len(keep)):
        seg=mp_[fr,o_:o_+kk]; ok=np.where(seg[:,0]!=-32768)[0]
        for q in range(kk):
            if seg[q,0]==-32768 and len(ok): seg[q]=seg[ok[np.searchsorted(ok,q)-1]] if (ok<q).any() else seg[ok[0]]
    o_+=kk
print('arm frames',len(keep),'cuts',cuts,'nan pts',(mp_==-32768).any(2).sum())
OUT['arm']=dict(n=len(keep),cuts=cuts,frames=keep,K=mh['K'],colors=rp['mcolors'],names=rp['muscles'],pos=b64(bp),quat=b64(bq),mus=b64(mp_),act=b64(act),mk=b64(mk),meshes=[dict(lo=m['lo'],sc=m['sc'],nv=m['nv'],v=base64.b64encode(bb[bo+m['v']:bo+m['v']+m['nv']*6]).decode(),f=base64.b64encode(bb[bo+m['f']:bo+m['f']+m['nf']*6]).decode()) for m in bh['meshes']])
hd=json.load(open(D+'hpc.json')); OUT['emb']={k:hd[k] for k in('train_y','train_pos','train_dir','y','pos','dir')}
s='window.MLAB_MODELS='+json.dumps(OUT,separators=(',',':'))+';'
open('/home/claude/w/site/assets/explore/models.js','w').write(s); print(len(s)/1e6,'MB')
