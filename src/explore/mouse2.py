import sys,re,json,numpy as np,time
sys.path.insert(0,'/home/claude/w/prep'); import armfit as A
from scipy.spatial import cKDTree
src=open('/home/claude/w/prep/build.py').read()
head=src.split('# ---- human ----')[0]; mouse=src[src.index('# ---- mouse'):src.index('# ---- brain')]
# densely sampled bones
def samp(i):
    v,f=A.ME[i]; t=v[f]; U=[(1,0,0),(0,1,0),(0,0,1),(1/3,)*3,(.5,.5,0),(0,.5,.5),(.5,0,.5)]; return np.concatenate([t[:,0]*a+t[:,1]*b+t[:,2]*c for a,b,c in U])
S_=[samp(i) for i in range(22)]
def pts(i,fr): R,p=A.body(i,fr); return A.G(S_[i]@R.T+p)
# rest frame: fingers most spread
ch=[[4,5]]+[[6+4*k+j for j in range(1,4)] for k in range(4)]
best=[]
for fr in range(0,117):
    T=[cKDTree(np.concatenate([pts(i,fr) for i in c])) for c in ch]; m=min(np.percentile(T[a].query(T[b].data)[0],3) for a in range(1,5) for b in range(1,5) if abs(a-b)==1); best.append(m)
best=np.array(best); r=24; print('rest frame',r,'spread',best[r].round(3),'f24',best[24].round(3)); R0=r
Jm=A.G(A.mk[r]); chain=[Jm[0],Jm[1],Jm[2],(Jm[4]+Jm[5])/2]; print(np.round(chain,2))
m=mouse.replace('h=.055;','h=.0275;')
# drop the generic right forelimb; build it from the bones instead
a=m.index("for s,n in((1,'fR'),(-1,'fL')):"); b=m.index("for s,n in((1,'hR'),(-1,'hL')):")
blk=m[a:b].replace("for s,n in((1,'fR'),(-1,'fL')):","for s,n in((-1,'fL'),):")
arm='''
KPT['fR']=[tuple(p) for p in chain]
for i in range(3): SEG.append(('fR'+str(i),tuple(chain[i]),tuple(chain[i+1])))
t0=time.time()
allp=np.concatenate([pts(i,R0) for i in range(1,22)]); lo=allp.min(0)-.75; hi=allp.max(0)+.75
ii=[slice(max(0,int(np.searchsorted(ax,l))),int(np.searchsorted(ax,u))) for ax,l,u in zip((xs,ys,zs),lo,hi)]
Pb=P[ii[0],ii[1],ii[2]]; sh=Pb.shape[:3]; Q=Pb.reshape(-1,3)
def dist(ids): return cKDTree(np.concatenate([pts(i,R0) for i in ids])).query(Q,distance_upper_bound=.8)[0].clip(0,.8).reshape(sh).astype('f4')
def cn(a,b,ra,rb):
    a=np.array(a,'f4');b=np.array(b,'f4');q=b-a;t=np.clip(((Q-a)@q)/(q@q),0,1); return (np.linalg.norm(Q-a-t[:,None]*q,axis=-1)-(ra+(rb-ra)*t)).reshape(sh)
sub=d[ii[0],ii[1],ii[2]]
up=smin(cn(chain[0],chain[1],.46,.25),dist([1])-.13,.1)
mid=chain[1]*.45+chain[2]*.55
fo=smin(smin(cn(chain[1],mid,.24,.17),cn(mid,chain[2],.17,.105),.06),dist([2])-.075,.06)
ha=dist([3])-.06
ar=smin(fo,ha,.08)
for c in ch:
    f0=[4] if c[0]==4 else [c[0]-1]
    fi=smin(dist(f0+[c[0]])-.042,dist(c)-.036,.02)
    ar=smin(ar,fi,.035)
d[ii[0],ii[1],ii[2]]=smin(sub,up,.16); darm=ndi.gaussian_filter(ar,.6); olo=np.array([xs[ii[0].start],ys[ii[1].start],zs[ii[2].start]])
print('arm sdf',round(time.time()-t0,1))
'''
m=m[:a]+blk+arm+m[b:]
m=m.replace("target_count=18000)","target_count=16000); nb_=len(v); va,fa,_,_=measure.marching_cubes(darm,0); va=va*h+olo; va,fa=fs.simplify(va.astype('f4'),fa.astype('i4'),target_count=5000); t_=va[fa]; fa=fa if np.einsum('ij,ij->',t_[:,0]-va.mean(0),np.cross(t_[:,1]-va.mean(0),t_[:,2]-va.mean(0)))>0 else fa[:,::-1]; t_=v[f]; f=f if np.einsum('ij,ij->',t_[:,0]-v.mean(0),np.cross(t_[:,1]-v.mean(0),t_[:,2]-v.mean(0)))>0 else f[:,::-1]; f=np.concatenate([f,fa+nb_]); v=np.concatenate([v,va])").replace("d=ndi.gaussian_filter(d,.5)","d=ndi.gaussian_filter(d,.6)")
# weights
wa=m.index("tor=np.min("); wb=m.index("mj={'torso'")
m=m[:wa]+'''
tor=np.min([sdist(v,p[:3],q[:3])-(p[3]+q[3])/2*.85 for p,q in zip(sp,sp[1:])]+[sdist(v,(3.55,2.74,0),(5.8,1.6,0))-.4],0)
rb={'f':[.3,.2,.14],'h':[.5,.28,.16],'t':[.22,.18,.13,.08]}
OS=[x for x in SEG if not x[0].startswith('fR')]
mb=['torso']+[n for n,_,_ in OS]+['a%d'%i for i in range(1,22)]
na=len(OS)+1
thick={1:.2,2:.12,3:.06}
D_=[tor]+[sdist(v,a,b)-rb[n[0]][int(n[-1])] for n,a,b in OS]+[cKDTree(pts(i,R0)).query(v)[0]-thick.get(i,.036) for i in range(1,22)]
D_=np.array(D_).T; isarm=np.arange(len(v))>=nb_; D_[~isarm][:,na+1:]; D_[np.ix_(~isarm,range(na+1,D_.shape[1]))]=9; D_[np.ix_(isarm,range(0,na))]=9; own=D_.argmin(1)
W=np.zeros_like(D_)
adj={1:[0,2],2:[1,3],3:[2,4,6,10,14,18],4:[3,5],5:[4]}
for k in range(4):
    q=6+4*k; adj[q]=[3,q+1]; adj[q+1]=[q,q+2]; adj[q+2]=[q+1,q+3]; adj[q+3]=[q+2]
ix=lambda i:0 if i==0 else na+i-1
for i in range(len(mb)):
    sel=own==i
    if not sel.any(): continue
    if i>=na:
        bi_=i-na+1; nb=[i]+[ix(j) for j in adj[bi_]]; s_=.14 if bi_==1 else .09 if bi_==2 else .05 if bi_==3 else .03
    elif i==0:
        nb=[0]+[k for k,n in enumerate(mb[:na]) if n[-1]=='0']+[ix(1)]; s_=.13
    else:
        n=mb[i]; nb=[i]+[k for k,q in enumerate(mb[:na]) if q[:-1]==n[:-1] and q!='torso' and abs(int(q[-1])-int(n[-1]))==1]+([0] if n[-1]=='0' else []); s_=.13
    X=D_[sel][:,nb]; w=np.exp(-((X-X.min(1,keepdims=True))/s_)**2); w[w<.02]=0; W[np.ix_(np.where(sel)[0],nb)]=w
# the helper bones fR* carry keypoints only
mb+=['fR0','fR1','fR2']; W=np.c_[W,np.zeros((len(v),3))]
top_=np.argsort(-W,1)[:,:4]; tw=np.take_along_axis(W,top_,1); tw/=tw.sum(1,keepdims=True)
'''+m[wb:]
m=m.replace("; mj.update({n:","\nfor i in range(1,22): mj['a%d'%i]=[round(float(x),4) for x in A.G(A.bp[R0,i][None])[0]]\nmj.update({n:")
m=m.replace("dict(eye=","dict(armRest=R0,eye=")
ns=dict(cKDTree=cKDTree,pts=pts,R0=R0,chain=[np.array(c) for c in chain],ch=ch,A=A,time=time)
t=time.time(); exec(head,ns); ns['chain']=[np.array(c) for c in chain]; exec(m,ns); print('built',round(time.time()-t),'s')
M=ns['OUT']['mouse']
p='/home/claude/w/site/assets/explore/models.js'; s=open(p).read(); i=s.index('{'); j=s.rindex('}')+1; D=json.loads(s[i:j]); D['mouse']=M; out=s[:i]+json.dumps(D,separators=(',',':'))+s[j:]; open(p,'w').write(out); print(len(s),'->',len(out))
