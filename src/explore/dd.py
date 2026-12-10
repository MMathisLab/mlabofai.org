import opensim as o,numpy as np,h5py,json,base64,struct,time
from scipy.optimize import least_squares
import fast_simplification as fs
o.Logger.setLevelString('Error'); D='/home/claude/w/dl/'
m=o.Model(D+'MoBL_ARMS_module5_scaleIK.osim')
ORDER=['CORB','DELT1','DELT2','DELT3','INFSP','LAT1','LAT2','LAT3','PECM1','PECM2','PECM3','SUBSC','SUPSP','TMAJ','TMIN','ANC','BIClong','BICshort','BRA','BRD','ECRL','PT','TRIlat','TRIlong','TRImed']
s=m.initSystem(); cs=m.getCoordinateSet(); bs=m.getBodySet(); th=bs.get('thorax'); ms=m.getMuscles()
for c in cs: print(c.getName(),round(np.rad2deg(c.getValue(s)),1),end=' ')
MUS=[ms.get(n) for n in ORDER]; keep=set(ORDER)
for mu in ms:
    if mu.getName() not in keep: mu.setAppliesForce(s,False)
Q=['elv_angle','shoulder_elv','shoulder_rot','elbow_flexion']; qc=[cs.get(n) for n in Q]
mn,mx=np.array([-90,0,-90,0.]),np.array([130,180,20,130.])
v3=lambda p:np.array([p.get(0),p.get(1),p.get(2)])
rad=bs.get('radius'); hand=bs.get('hand'); ul=bs.get('ulna')
def setq(q):
    for c,v in zip(qc,q): c.setValue(s,np.deg2rad(v),False)
    m.assemble(s); m.realizePosition(s)
def T(b):
    x=b.findTransformBetween(s,th); R=x.R(); M=np.array([[R.get(i,j) for j in range(3)] for i in range(3)]); return M,v3(x.p())
setq([50,40,20,75]); Mr,pr=T(rad); _,ph=T(hand); _,pu=T(ul); ax=(ph-pu)/np.linalg.norm(ph-pu)
tipL=Mr.T@(ph+ax*.145-pr)
def tip(q): setq(q); M,p=T(rad); return M@tipL+p
print('\nhand',ph,'tip',tip([50,40,20,75]))
for k,q in {'elv0':[0,60,0,60],'elv90':[90,60,0,60],'q':[60,50,0,80]}.items(): print(k,tip(np.array(q,float)).round(3), T(bs.get('humerus'))[1].round(3))
h=h5py.File(D+'pcr_trajectories.hdf5'); L=h['labels'][:]; TR=h['trajectories'][:]
def ikpath(P,q):
    out=[];err=0
    for p in P:
        f=lambda x:np.r_[(tip(x)-p)*1000,.02*(x-q)]
        r=least_squares(f,np.clip(q,mn+.01,mx-.01),bounds=(mn,mx),diff_step=1e-4,xtol=1e-6,ftol=1e-6,max_nfev=15); q=r.x; err=max(err,np.linalg.norm(tip(q)-p)); out.append(q.copy())
    return np.array(out),err
def path(mu,K=14):
    gp=mu.getGeometryPath(); cp=gp.getCurrentPath(s); P=[]
    for i in range(cp.getSize()):
        a=cp.get(i); w=o.PathWrapPoint.safeDownCast(a)
        if w is not None:
            wp=w.getWrapPath(s); fr=a.getParentFrame(); M,p=T(fr)
            for j in range(wp.getSize()): P.append(M@v3(wp.get(j))+p)
        P.append(v3(th.findStationLocationInAnotherFrame(s,o.Vec3(0),th)) if False else (lambda M,p:M@v3(a.getLocation(s))+p)(*T(a.getParentFrame())))
    P=np.array(P); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; ok=np.r_[True,np.diff(d)>1e-6]; P,d=P[ok],d[ok]
    return np.stack([np.interp(np.linspace(0,d[-1],K),d,P[:,k]) for k in range(3)],1)
def quat(M):
    from scipy.spatial.transform import Rotation as R; return R.from_matrix(M).as_quat()
BN=['clavicle','scapula','humerus','ulna','radius']; NF=44; out={}
for ch,lab in (('a',1),('e',5),('s',15),('m',9)):
    t0=time.time(); idx=np.where(L==lab)[0]; c=[TR[i][:,~np.isnan(TR[i][0])] for i in idx]
    n=[x.shape[1] for x in c]; k=int(np.argsort(n)[len(n)//2]); x=c[k]
    x=x-(x.max(1)+x.min(1))[:,None]/2; x=x/max(np.ptp(x,axis=1))*.24
    P=np.stack([np.full(x.shape[1],.47),-.07+x[1],.17-x[0]],1)
    q,err=ikpath(P,np.array([50,40,15,75.]))
    FL=np.zeros((25,len(q)))
    for i,qq in enumerate(q):
        setq(qq)
        for j,mu in enumerate(MUS):
            mu.computeFiberEquilibrium(s) if False else None
        m.equilibrateMuscles(s) if i==0 else None
        try:
            m.equilibrateMuscles(s)
        except Exception as e: pass
        m.realizeVelocity(s)
        for j,mu in enumerate(MUS): FL[j,i]=mu.getFiberLength(s)*1000
    sp=2*np.gradient(FL,1,axis=1)+4.3*np.sign(v:=np.gradient(FL,.015,axis=1))*np.abs(v)**.6
    fi=np.round(np.linspace(0,len(q)-1,NF)).astype(int); pos=[];quats=[];mp=[];tp=[];jp=[]
    for i in fi:
        tp.append(tip(q[i])); tr=[T(bs.get(b)) for b in BN]; pos.append([x[1] for x in tr]); quats.append([quat(x[0]) for x in tr]); mp.append([path(mu) for mu in MUS]); jp.append([T(hand)[1]])
    out[ch]=dict(sample=int(idx[k]),n=len(q),err=err,q=q,FL=FL,sp=sp,pos=np.array(pos),quat=np.array(quats),mp=np.array(mp),tip=np.array(tp),hand=np.array(jp)[:,0],x=x)
    print(ch,idx[k],'n',len(q),'err mm',round(err*1e3,2),'q',q.min(0).round(0),q.max(0).round(0),'dFL',np.ptp(FL,axis=1).round(1),round(time.time()-t0,1),'s',flush=True)
setq([0,0,0,0]); info=dict(F=[mu.getMaxIsometricForce() for mu in MUS],Lo=[mu.getOptimalFiberLength()*1e3 for mu in MUS],Lt=[mu.getTendonSlackLength()*1e3 for mu in MUS])
import pickle; pickle.dump((ORDER,BN,out,info),open('/home/claude/w/prep/dd.pkl','wb')); print(info)
