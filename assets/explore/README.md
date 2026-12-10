# 3D explorer (homepage hero)

| File | What it is |
|---|---|
| `explore.js` | The explorer: all text, links and papers (`ITEMS`, `PUBS`, `REL` at the top), cameras (`VIEW`) and demos. Edit this by hand. |
| `explore-home.css` | Its styles, scoped to `#stage`. Light theme at the bottom. |
| `models.js` | Meshes and recorded data (human, mouse, brains, MusBioMaus replay, hippocampal embedding). Generated. |
| `arm.js` | DeepDraw arm: bones, 25 muscle paths and spindle-like signals for m, a, e, s, plus the hand keypoints. Generated. |
| `machines.js` | Data for the Machines demos: a tracked mouse on an elevated plus maze (AmadeusGPT examples, Apache 2.0) and a 40³ crop of the CellSeg3D demo volume (IDR project 853) with its WNet3D semantic and instance predictions. Generated; the cells by `src/explore/cellseg3d_volume.py`. |
| `three.min.js` | three.js r160 (MIT). |

`index.html` loads them after `main.js`, with a `?v=` hash of each file; update the hash when a file changes so visitors get the new copy.

`src/explore/` keeps the Python scripts that generated the data, as a record. They use absolute paths and downloaded inputs, so adjust the paths before running them.

## Credits

- Human mesh: MakeHuman (CC0).
- Arm and muscles: MoBL-ARMS upper-limb model, Saul et al. 2015, doi:10.1080/10255842.2014.916698, with the version and handwriting trajectories from amathislab/DeepDraw (MIT). **Check the MoBL-ARMS terms before publishing.**
- Arm and rib bone meshes: MyoHub/myo_sim (Apache 2.0); simplified and re-encoded here.
- Mouse arm: M-Lab MusBioMaus.
- Human brain: FreeSurfer fsaverage5, Harvard-Oxford atlas, cerebellar atlas by Diedrichsen et al. 2009.
- Mouse brain: Allen Mouse Brain CCFv3, Wang et al. 2020.
- Hippocampal embedding: data from Grosmark & Buzsaki 2016.
