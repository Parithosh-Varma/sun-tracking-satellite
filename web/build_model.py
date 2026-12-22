"""Packs the STLs exported from Onshape into satellite.glb for the web page.
python build_model.py <folder of exported STLs>      needs: trimesh"""
import glob, os, sys
import trimesh

scene = trimesh.Scene()
count = {}
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.stl"))):
    name = os.path.basename(path)[:-4].split(" - ")[-1]
    if name.startswith("Stand"):
        continue                                    # no stand in space
    mesh = trimesh.load(path)
    if name.startswith("Solar"):
        side = "R" if mesh.centroid[0] > 0 else "L"
        name = f"cell-{'outer' if abs(mesh.centroid[0]) > 214.5 else 'inner'}-{side}"
        count[name] = count.get(name, 0) + 1
        name += f"-{count[name]}"
    name = name.lower().replace(" (sensor)", "").replace(" ", "-")
    scene.add_geometry(trimesh.Trimesh(mesh.vertices, mesh.faces), node_name=name, geom_name=name)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "satellite.glb")
scene.export(out)
print(len(scene.geometry), "parts,", os.path.getsize(out) // 1024, "KB:", ", ".join(scene.geometry))
