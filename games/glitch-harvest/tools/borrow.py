"""Copies the yeti and the helicopter out of their own games into assets/visitors.glb.

    python3 tools/borrow.py        (from this game's folder; needs nothing installed)

Run it again if those games get new models. The numbers are copied as they are, so nothing is lost or rounded twice.
"""
import json
import struct
from pathlib import Path

GAMES = Path(__file__).resolve().parents[2]
WANT = [
    ("yeti-or-not", ["yeti_body", "yeti_head", "yeti_jaw", "yeti_arm_l", "yeti_arm_r", "yeti_leg_l", "yeti_leg_r"], {"plain": "soft"}),
    ("apache-thunder", ["heli", "rotor", "tail_rotor", "chin_gun"], {"plain": "matt", "metal": "metal", "glass": "glass"}),
]
out = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "materials": [], "accessors": [], "bufferViews": [], "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"]}
body = b""
looks = {}
for game, names, rename in WANT:
    raw = (GAMES / game / "public" / "models.glb").read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]

    def copy(i):
        global body
        a = dict(doc["accessors"][i])
        v = dict(doc["bufferViews"][a["bufferView"]])
        start = v.get("byteOffset", 0)
        v["byteOffset"] = len(body)
        piece = blob[start:start + v["byteLength"]]
        body += piece + bytes(-len(piece) % 4)
        out["bufferViews"].append(v)
        a["bufferView"] = len(out["bufferViews"]) - 1
        out["accessors"].append(a)
        return len(out["accessors"]) - 1

    for name in names:
        node = dict(next(x for x in doc["nodes"] if x["name"] == name))
        prims = []
        for p in doc["meshes"][node["mesh"]]["primitives"]:
            look = rename[doc["materials"][p["material"]]["name"]]
            if look not in looks:
                looks[look] = len(looks)
                out["materials"].append({"name": look})
            prims.append({"attributes": {k: copy(i) for k, i in p["attributes"].items()}, "indices": copy(p["indices"]), "material": looks[look]})
        out["meshes"].append({"primitives": prims})
        node["mesh"] = len(out["meshes"]) - 1
        out["scenes"][0]["nodes"].append(len(out["nodes"]))
        out["nodes"].append(node)
out["buffers"] = [{"byteLength": len(body)}]
head = json.dumps(out, separators=(",", ":")).encode()
head += b" " * (-len(head) % 4)
path = Path(__file__).resolve().parents[1] / "assets" / "visitors.glb"
path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(body)) + struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(body), 0x004E4942) + body)
print(f"{path.name}: {path.stat().st_size // 1024} KB")
