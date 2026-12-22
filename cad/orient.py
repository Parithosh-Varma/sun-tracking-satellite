"""Turns the parts exported from Onshape into print-ready STLs, flat on the bed.
python orient.py <folder of exported STLs>      needs: pip install trimesh numpy
"""
import pathlib, sys
import numpy as np, trimesh
from trimesh.transformations import rotation_matrix as rot

OUT = pathlib.Path(__file__).resolve().parent.parent / "stl"
X, Y, Z = np.eye(3)
q = np.pi / 2
# exported name: (file, turns that put its flat side down)
PARTS = {
    "Body": ("body", []),
    "Front armour": ("front-armour", [(2 * q, X)]),
    "Eye": ("eye", []),
    "Eye glow ring": ("eye-glow-ring", []),
    "Back armour": ("back-armour", []),
    "Wing hub R": ("wing-hub", [(q, Y)]),
    "Wing arm R": ("wing-arm", [(q, X)]),
    "Inner wing R": ("wing-inner", []),
    "Outer wing R": ("wing-outer", []),
    "Fin A": ("fin", [(-np.pi / 3, Z), (q, X)]),
    "Sensor pod": ("sensor-pod", [(2 * q, X)]),
    "Stand arm": ("stand-arm", [(q, Y)]),
    "Stand base": ("stand-base", [(q, X)]),
}
src = pathlib.Path(sys.argv[1])
for name, (file, turns) in PARTS.items():
    m = trimesh.load(next(src.glob(f"*- {name}.stl")))
    for angle, axis in turns:
        m.apply_transform(rot(angle, axis))
    m.apply_translation(-np.append(m.bounds.mean(axis=0)[:2], m.bounds[0][2]))
    assert m.is_watertight, name
    flat = m.area_faces[(m.triangles_center[:, 2] < 0.01)].sum()
    m.export(OUT / f"{file}.stl")
    print(f"{file:14} {np.round(m.extents, 1)}  {m.volume / 1000:6.1f} cm3  on bed {flat / 100:.1f} cm2")
