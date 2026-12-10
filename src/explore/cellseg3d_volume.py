"""Writes the CellSeg3D demo volume into assets/explore/machines.js (key "cells").

Input: CellSeg3D's demo volume, examples/c5image.tif in the CellSeg3D repo (IDR project 853),
and WNet3D's semantic and instance predictions of it from the napari plugin (same shape, 124x86x94).

Output, for a 40^3 crop (z, y, x order, x fastest):
  n  crop size [x, y, z]
  i  base64 uint8 RGBA per voxel: raw intensity (1st..99.9th percentile of the whole volume -> 0..255);
     the semantic prediction (whole-volume median, i.e. background, .. 99.9th percentile -> 0..255);
     the same inside the kept cells, edges blurred by 0.7 voxel; 0
  l  base64 uint8 cell id per voxel, grown 3 voxels into the background, 0 beyond; ids shuffled so neighbours get distant hues
  k  number of cells

Run with any Python that has numpy, scipy and tifffile, e.g. the CellSeg3D dev venv:
  python src/explore/cellseg3d_volume.py <c5image.tif> <c5image_WNet3D_pred.tif> <instance_pred.tif>
"""
import argparse, base64, json, os, re
import numpy as np, tifffile
from scipy import ndimage as ndi

ap = argparse.ArgumentParser()
ap.add_argument('image'); ap.add_argument('semantic'); ap.add_argument('labels')
ap.add_argument('--origin', type=int, nargs=3, default=(70, 0, 54), help='crop corner, z y x: the 40^3 block with most whole cells, fewest cut by its faces and fewest touching')
ap.add_argument('--size', type=int, default=40)
ap.add_argument('--min-voxels', type=int, default=12, help='drop cell fragments smaller than this inside the crop')
a = ap.parse_args()

img = tifffile.imread(a.image).astype(np.float32)
sem = tifffile.imread(a.semantic).astype(np.float32)
lab = tifffile.imread(a.labels)
assert img.shape == sem.shape == lab.shape, (img.shape, sem.shape, lab.shape)
lo, hi = np.percentile(img, [1, 99.9])
z, y, x = a.origin; n = a.size
I = np.clip((img[z:z+n, y:y+n, x:x+n] - lo) / (hi - lo), 0, 1)
bg, top = np.percentile(sem, [50, 99.9])
P = np.clip((sem[z:z+n, y:y+n, x:x+n] - bg) / (top - bg), 0, 1)
L = lab[z:z+n, y:y+n, x:x+n].astype(np.int64)

ids, cnt = np.unique(L[L > 0], return_counts=True)
keep = ids[cnt >= a.min_voxels]
rng = np.random.default_rng(853)
new = np.zeros(L.max() + 1, np.uint8)
new[keep] = rng.permutation(len(keep)) + 1
L = new[L]
C = P * np.clip(ndi.gaussian_filter((L > 0).astype(np.float32), 0.7) * 1.6, 0, 1)
# ids reach 3 voxels into the background, so the blurred edge of C takes its cell's color
dist, near = ndi.distance_transform_edt(L == 0, return_indices=True)
L = np.where(dist <= 3, L[tuple(near)], 0).astype(np.uint8)

q = lambda v: np.round(v * 255).astype(np.uint8)
b64 = lambda v: base64.b64encode(np.ascontiguousarray(v).tobytes()).decode()
cells = {'n': [n, n, n], 'i': b64(np.stack([q(I), q(P), q(C), np.zeros_like(L)], -1)), 'l': b64(L), 'k': int(len(keep))}

out = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'explore', 'machines.js')
# line 1 is window.MACHINES={...}; later lines (other demos' data) are kept as they are
first, nl, rest = open(out, encoding='utf-8', newline='').read().partition('\n')
data = json.loads(re.match(r'window\.MACHINES=(.*);\s*$', first, re.S).group(1))
data['cells'] = cells
open(out, 'w', encoding='utf-8', newline='').write('window.MACHINES=' + json.dumps(data, separators=(',', ':')) + ';' + nl + rest)
print('cells', len(keep), 'crop', a.origin, n)
