import numpy as np,pandas as pd,tifffile,json,base64
from scipy import ndimage as nd
from skimage.feature import peak_local_max
from skimage.segmentation import watershed
b64=lambda a:base64.b64encode(a.tobytes()).decode()
# --- elevated plus maze
d=pd.read_hdf('/home/claude/w/dl/epm.h5'); sc=d.columns.get_level_values(0)[0]; m=d[sc]['mouse_center']; x=m['x'].where(m['likelihood']>.6).interpolate(limit_direction='both').to_numpy(); y=m['y'].where(m['likelihood']>.6).interpolate(limit_direction='both').to_numpy()
x=nd.median_filter(x,9); y=nd.median_filter(y,9)
H,xe,ye=np.histogram2d(x,y,bins=[np.arange(200,1000,20),np.arange(100,840,20)])
print('x mass',[(int(a),int(v)) for a,v in zip(xe,H.sum(1))]); print('y mass',[(int(a),int(v)) for a,v in zip(ye,H.sum(0))])
X0,X1,Y0,Y1=553,632,442,515
inx=(x>X0)&(x<X1); iny=(y>Y0)&(y<Y1); zone=np.where(inx&iny,0,np.where(iny&~inx,1,np.where(inx&~iny,2,3)))
print('zones (centre,open=horizontal,closed=vertical,other)',np.bincount(zone,minlength=4)/25,'sec')
sp=np.hypot(np.gradient(nd.gaussian_filter1d(x,5)),np.gradient(nd.gaussian_filter1d(y,5)))*25; print('speed pct',np.percentile(sp,[50,75,90,95,99]))
np.savez('/home/claude/w/prep/epm.npz',x=x,y=y,zone=zone,sp=sp)
# --- cells
a=tifffile.imread('/home/claude/w/dl/c5image.tif').astype('f4')[20:120]
bg=nd.gaussian_filter(a,8); s=nd.gaussian_filter(a,1); dlog=nd.gaussian_filter(a,1.2)-nd.gaussian_filter(a,4)
t=dlog.mean()+2.5*dlog.std(); pk=peak_local_max(dlog,min_distance=3,threshold_abs=t); mk=np.zeros(a.shape,int); mk[tuple(pk.T)]=np.arange(1,len(pk)+1); L=watershed(-dlog,mk,mask=dlog>dlog.mean()+1.2*dlog.std())
print('cells',len(pk),'sizes',np.percentile(np.bincount(L.ravel())[1:],[5,50,95]))
np.savez('/home/claude/w/prep/cells.npz',L=L,dlog=dlog,pk=pk)
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
f,ax=plt.subplots(1,3,figsize=(15,5)); ax[0].imshow(a[40:44].max(0)); ax[1].imshow(L[42],cmap='nipy_spectral'); ax[2].plot(x,y,lw=.3); ax[2].invert_yaxis(); ax[2].axvline(X0);ax[2].axvline(X1);ax[2].axhline(Y0);ax[2].axhline(Y1); plt.savefig('/home/claude/w/prep/mm.png',dpi=50)
