import numpy as np,json,base64,struct
from scipy.spatial.transform import Rotation as Ro
D='/home/claude/w/dl/'
def blob(f):
    b=base64.b64decode(open(D+f).read());n=struct.unpack('<I',b[:4])[0];return b,json.loads(b[4:4+n]),4+n
bb,bh,bo=blob('bones.b64'); i2=lambda b,c,o:np.frombuffer(b,'<i2',c,o)
keep=[f for a,c in((32,130),(344,400),(516,596)) for f in range(a,c,2)]
bp=i2(bb,600*22*3,bo+bh['pos']).reshape(600,22,3)[keep]*1e-3; bq=i2(bb,600*22*4,bo+bh['quat']).reshape(600,22,4)[keep].astype(float)
rp=json.load(open(D+'replay.json')); mk=i2(base64.b64decode(rp['model']),600*18,0).reshape(600,6,3)[keep]*1e-3
b=np.array([[0,-1,0],[0,0,1],[-1,0,0]],float)  # columns: makeBasis((0,0,-1),(-1,0,0),(0,1,0))
b=np.stack([(0,0,-1),(-1,0,0),(0,1,0)],1).astype(float)
c,s=np.cos(-.42),np.sin(-.42); Rz=np.array([[c,-s,0],[s,c,0],[0,0,1]]); piv=np.array([.84,-.58,.96]); T=np.array([2.98,2.6,.68])
G=lambda p:(Rz@((b@p.T).T-piv).T).T+T
Gr=Rz@b
ME=[]
for m in bh['meshes']:
    q=i2(bb,m['nv']*3,bo+m['v']).reshape(-1,3).astype(float); v=np.array(m['lo'])+(q+32767)*np.array(m['sc']); f=np.frombuffer(bb,'<u2',m['nf']*3,bo+m['f']).reshape(-1,3); ME.append((v,f))
def body(i,fr):
    w,x,y,z=bq[fr,i]; return Ro.from_quat([x,y,z,w]).as_matrix(),bp[fr,i]
def verts(i,fr): R,p=body(i,fr); return G(ME[i][0]@R.T+p)
if __name__=='__main__':
    print([ {k:v for k,v in m.items() if k not in('v','f','lo','sc','nv','nf')} for m in bh['meshes']][:22], list(bh.keys())); print(len(keep))
    for i in range(22): V=verts(i,24); print(i,bh['meshes'][i].get('name'),V.min(0).round(2),V.max(0).round(2))
    print('mk',G(mk[24]).round(2))
