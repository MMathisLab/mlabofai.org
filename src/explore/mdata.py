import numpy as np,json,base64
b64=lambda a:base64.b64encode(a.tobytes()).decode()
e=np.load('epm.npz'); x,y,z,sp=e['x'],e['y'],e['zone'],e['sp']; N=1900
i=np.round(np.linspace(0,len(x)-1,N)).astype(int)
print('sec: centre,open,closed',np.bincount(z,minlength=4)/25, 'frac',np.bincount(z,minlength=4)/len(z)); 
fast=sp>np.percentile(sp,90)
def visits(m):
    import scipy.ndimage as nd
    m=nd.binary_closing(m,np.ones(13)); m=nd.binary_opening(m,np.ones(13)); l,n=nd.label(m); return n
print('visits open',visits(z==1),'closed',visits(z==2),'speed90',np.percentile(sp,90))
E_=dict(xy=b64(np.stack([x[i]*10,y[i]*10],1).round().astype('<i2')),zone=b64(z[i].astype('u1')),sp=b64(np.clip(sp[i],0,255).astype('u1')),sec=[round(float(v)) for v in np.bincount(z,minlength=4)/25],tot=round(len(x)/25))
c=np.load('cells.npz'); L,dl,pk=c['L'],c['dlog'],c['pk']; rng=np.random.default_rng(3)
# a sub-volume with fewer cells so that each is visible
Z,Y,X=L.shape; sub=(slice(30,80),slice(18,68),slice(20,70)); l=L[sub]; ids=[k for k in np.unique(l) if k and (l==k).sum()>60]; print('cells in crop',len(ids))
fg=np.argwhere(np.isin(l,ids)); w=dl[sub][tuple(fg.T)]; w=np.clip(w,0,None); n1=1500; p=fg[rng.choice(len(fg),n1,replace=len(fg)<n1,p=w/w.sum())]; lab=np.array([ids.index(k) for k in l[tuple(p.T)]])
q=rng.integers(0,50,(N-n1,3)); P=np.r_[p,q].astype(float)+rng.uniform(-.5,.5,(N,3)); la=np.r_[lab,np.full(N-n1,255)]
o=rng.permutation(N); P,la=P[o],la[o]
C_=dict(p=b64(((P-25)*100).round().astype('<i2')),l=b64(la.astype('u1')),n=len(ids))
js='window.MACHINES='+json.dumps(dict(epm=E_,cells=C_),separators=(',',':'))+';\n'; open('/home/claude/w/site/assets/explore/machines.js','w').write(js); print(len(js))
