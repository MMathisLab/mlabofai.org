import pickle,json,base64,struct,numpy as np,fast_simplification as fs,sys
b64=lambda a:base64.b64encode(a.tobytes()).decode()
ORDER,BN,out,info=pickle.load(open('/home/claude/w/prep/dd.pkl','rb'))
def stl(f):
    d=open(f,'rb').read(); n=struct.unpack('<I',d[80:84])[0]; a=np.frombuffer(d[84:],dtype=np.dtype([('n','<f4',3),('v','<f4',(3,3)),('a','<u2')]),count=n)['v'].reshape(-1,3)
    V,inv=np.unique(a.round(6),axis=0,return_inverse=True); return V.astype('f4'),inv.reshape(-1,3)
G={}
for b in ['thorax']+BN:
    V,F=stl(f'/home/claude/w/dl/myo_mesh/{b}.stl')
    if len(F)>5000: V,F=fs.simplify(V.astype('f4'),F.astype('i4'),target_count=5000)
    lo=V.min(0);sc=(V.max(0)-lo)/65535; G[b]=dict(lo=lo.round(6).tolist(),sc=sc.tolist(),v=b64(np.round((V-lo)/sc).astype('<u2')),f=b64(np.asarray(F).astype('<u2'))); print(b,len(V),len(F))
TR=['DELT1','DELT2','DELT3','PECM1','BIClong','TRIlong','BRD']
D=dict(names=ORDER,bones=BN,meshes=G,K=14,n=44,F=info['F'],ff=[round(a/(a+b),3) for a,b in zip(info['Lo'],info['Lt'])],tr=[ORDER.index(x) for x in TR],let={})
for k,o in out.items():
    FL=o['FL'].copy(); dl=np.diff(FL,axis=1); from scipy.ndimage import median_filter,gaussian_filter1d
    md=median_filter(dl,(1,9)); tol=np.maximum(4*np.median(np.abs(dl-md),1,keepdims=True),.25*np.abs(md).max(1,keepdims=True)); bad=np.abs(dl-md)>tol; print(k,'path jumps removed',{ORDER[i]:int(n) for i,n in enumerate(bad.sum(1)) if n}); dl=np.where(bad,md,dl)
    FL=np.c_[FL[:,:1],FL[:,:1]+np.cumsum(dl,1)]; FL=gaussian_filter1d(FL,1.2,axis=1); v=np.gradient(FL,.015,axis=1); sp=2*np.gradient(FL,axis=1)+4.3*np.sign(v)*np.abs(v)**.6; nrm=sp/np.abs(sp).max(1,keepdims=True); t=np.linspace(0,1,120); s=np.linspace(0,1,nrm.shape[1]); tr=np.array([np.interp(t,s,r) for r in nrm])
    D['let'][k]=dict(dur=round(o['n']*.015,2),pos=b64((o['pos']*1e4).round().astype('<i2')),q=b64((o['quat']*32767).round().astype('<i2')),mus=b64((o['mp']*1e4).round().astype('<i2')),tip=b64((o['tip']*1e4).round().astype('<i2')),hand=b64((o['hand']*1e4).round().astype('<i2')),sp=b64((tr*127).round().astype('i1')))
src=open('/home/claude/w/prep/build.py').read().split('# ---- mouse')[0]; ns={}; exec(src,ns); J=ns['j']; J.__globals__
D['fingers']={s:[[J(f'{s.lower()}-finger-{f}-{i}') for i in (1,2,3,4)] for f in (1,2,3,4,5)] for s in 'LR'}
js='window.DEEPDRAW='+json.dumps(D,separators=(',',':'))+';\n'
open('/home/claude/w/site/assets/explore/arm.js','w').write(js); print(len(js)); print(D['fingers']['L'])
