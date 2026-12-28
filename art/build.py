"""Generate the Next Read Blender scene and its small browser mesh from the repo root."""
import gzip
import json
from math import sqrt, sin, cos
from pathlib import Path
import struct
import subprocess
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'art'))
from court import create_court
from neighborhood import create_neighborhood
from players import create_players, SOURCES


def night_sky():
    """Twilight gradient and moon for Cycles. The browser shades its own sky."""
    world = bpy.data.worlds.new('Blue hour')
    if not world.node_tree:
        world.use_nodes = True
    nodes, link = world.node_tree.nodes, world.node_tree.links.new
    background = nodes.get('Background')
    sky = nodes.new('ShaderNodeTexCoord')
    sky.location = (-1050, 0)
    height = nodes.new('ShaderNodeSeparateXYZ')
    height.location = (-810, 160)
    link(sky.outputs['Generated'], height.inputs[0])
    gradient = nodes.new('ShaderNodeValToRGB')
    gradient.location = (-620, 160)
    stops = gradient.color_ramp.elements
    stops[0].color = (.66, .122, .16, 1)
    stops[1].color = (.003, .005, .029, 1)
    stops.new(.075).color = (.24, .06, .25, 1)
    stops.new(.22).color = (.063, .052, .24, 1)
    stops.new(.46).color = (.01, .025, .097, 1)
    link(height.outputs['Z'], gradient.inputs[0])
    disk = nodes.new('ShaderNodeVectorMath')
    disk.location = (-810, -100)
    disk.operation = 'DISTANCE'
    link(sky.outputs['Generated'], disk.inputs[0])
    disk.inputs[1].default_value = Vector((-.35, .9, .39)).normalized()
    glow = nodes.new('ShaderNodeValToRGB')
    glow.location = (-620, -150)
    stops = glow.color_ramp.elements
    stops[0].color = (3.4, 8.7, 12, 1)
    stops[1].color = (0, 0, 0, 1)
    stops[1].position = .29
    stops.new(.09).color = (.031, .092, .19, 1)
    stops.new(.036).color = (.19, .45, .9, 1)
    stops.new(.034).color = (2.4, 7.3, 10, 1)
    link(disk.outputs['Value'], glow.inputs[0])
    add = nodes.new('ShaderNodeVectorMath')
    add.operation = 'ADD'
    add.location = (-300, 100)
    link(gradient.outputs[0], add.inputs[0])
    link(glow.outputs[0], add.inputs[1])
    mix = nodes.new('ShaderNodeMixRGB')
    mix.location = (-50, 100)
    rays = nodes.new('ShaderNodeLightPath')
    rays.location = (-300, -110)
    link(rays.outputs['Is Camera Ray'], mix.inputs[0])
    mix.inputs[1].default_value = (.036, .064, .176, 1)
    link(add.outputs[0], mix.inputs[2])
    background.location = (170, 100)
    nodes.get('World Output').location = (415, 100)
    link(mix.outputs[0], background.inputs[0])
    return world


def court_lights():
    bpy.ops.object.light_add(type='SUN', location=(-5, 6, 9))
    moon = bpy.context.object
    moon.name = 'Moonlight'
    moon.rotation_euler = Vector((.35, -.9, -.39)).to_track_quat('-Z', 'Y').to_euler()
    moon.data.energy = .81
    moon.data.angle = .073
    moon.data.color = (.35, .65, 1)

    def area(name, position, aim, color, watts, size):
        bpy.ops.object.light_add(type='AREA', location=position)
        obj = bpy.context.object
        obj.name = name
        obj.rotation_euler = (Vector(aim)-obj.location).to_track_quat('-Z', 'Y').to_euler()
        obj.data.energy, obj.data.size, obj.data.color = watts, size, color

    for sign, color in ((-1, (.27, .89, 1)), (1, (1, .48, .76))):
        for x, y in ((7.67, 1.54), (9.4, -13.1)):
            area('Park flood', (sign*x, y, 6.8), (0, -5, .82), color, 1730, 2.2)
    area('Overhead', (3, -9, 8), (0, -4.5, 0), (1, .97, .91), 1250, 3.5)
    area('Vista neon', (7, 13.1, 4), (7, 8, 0), (1, .025, .26), 650, 5)
    area('Bay lights', (-8, 11, 4), (-6, 5, 0), (.04, .63, 1), 620, 5)


def make_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Keep one source of truth for positions and jerseys.
    roster = json.loads(subprocess.check_output([
        'node', '--input-type=module', '-e',
        'import {possession} from "./public/possession.mjs";'
        'console.log(JSON.stringify(possession("strong").players))'
    ], cwd=ROOT))
    create_court()
    create_neighborhood()
    rig = create_players(roster)
    court_lights()
    scene = bpy.context.scene
    for name, pos, aim, lens in [
        ('Wide', (2.3, -15.4, 4.55), (.25, -4.8, 1.86), 20),
        ('Corner', (-8.65, -9.1, 2.65), (-1.65, -3.35, 1.35), 16.5),
        ('Overhead', (0, -8.1, 16), (0, -5.75, .35), 26),
        ('Drive', (1.37, -8.63, 1.89), (-.84, -2.05, 1.60), 17.5),
    ]:
        bpy.ops.object.camera_add(location=pos)
        camera = bpy.context.object
        camera.name = name
        camera.rotation_euler = (Vector(aim) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.lens = lens
        scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.world = night_sky()
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1200
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = 'MATERIAL'
    bpy.context.view_layer.update()
    return rig


# Bake contact shading into the players. Everything else uses the runtime shadow map.
def occlusion(mesh):
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                               [p.vertices[:] for p in mesh.polygons])
    rays = []
    for i in range(32):
        z = (i+.5)/16-1
        radius = sqrt(1-z*z)
        rays.append(Vector((radius*cos(i*2.4), radius*sin(i*2.4), z)))
    for vertex in mesh.vertices:
        normal = vertex.normal
        origin = vertex.co + normal*.0017
        blocked = 0
        for direction in rays:
            cosine = normal.dot(direction)
            if cosine > 0:
                distance = tree.ray_cast(origin, direction, .175)[3]
                if distance is not None:
                    blocked += cosine*(1-distance/.175)
        yield round(255 * max(.34, 1-.081*blocked))


def influences(model, index, joint):
    weights = model.weights.get(index)
    if not weights:
        return joint-model.base,0,0,0,255,0,0,0
    items = sorted(weights.items(),key=lambda x:-x[1])[:4]
    total = sum(v for _,v in items)
    ids = [k-model.base for k,_ in items]
    w = [round(255*v/total) for _,v in items]
    w[0] += 255-sum(w)
    return (*ids,*([0]*(4-len(ids))),*w,*([0]*(4-len(w))))


def web_mesh(rig):
    # Indexed vertices. Byte layout is shared with public/renderer.mjs.
    # Position, normal, AO, sRGB, material, 4 joint ids and weights, UV, morph.
    pack = struct.Struct('<3f3b13B2H4b').pack
    vertices, indices = bytearray(),bytearray()
    graph = bpy.context.evaluated_depsgraph_get()
    rigid = (0,0,0,0,255,0,0,0)
    no_delta = (0,0,0,0)
    push = struct.Struct('<I').pack
    objects = sorted(bpy.context.scene.objects,key=lambda o:(o.name in SOURCES,o.name))
    for source in objects:
        if source.type not in ('MESH','CURVE','FONT'):
            continue
        model = SOURCES.get(source.name)
        obj = source.evaluated_get(graph)
        mesh = obj.to_mesh()
        mesh.transform(obj.matrix_world)
        mesh.update()
        mesh.calc_loop_triangles()
        shade = list(occlusion(mesh)) if model and model.number else [255]*len(mesh.vertices)
        surfaces = []
        for mat in mesh.materials:
            rgb = [round(255*min(c,1)**(1/2.2)) for c in mat.diffuse_color[:3]]
            flag = mat.get('surface') if model else (
                255 if mat.get('pavement') else min(254,round(mat.get('glow',0)*32)))
            surfaces.append((*rgb,flag))
        positions = [v.co[:] for v in mesh.vertices]
        normals = [tuple(round(c*127) for c in n.vector) for n in mesh.corner_normals]
        uv = mesh.uv_layers.active.data if model and model.uv else None
        first = len(indices)//4
        seen = {}
        blends = {}
        deltas = {}
        if model:
            for i,(delta,kind) in model.morph.items():
                deltas[i] = (*[max(-127,min(127,round(v*8000))) for v in delta],kind)
        for tri in mesh.loop_triangles:
            surface = surfaces[tri.material_index]
            bone = model.bones[tri.polygon_index] if model else 0
            for i,loop in zip(tri.vertices,tri.loops):
                if model and i not in blends:
                    blends[i] = influences(model,i,bone)
                st = tuple(round(v*65535) for v in uv[loop].uv) if uv else (0,0)
                data = pack(*positions[i],*normals[loop],shade[i],*surface,
                            *blends.get(i,rigid),*st,*deltas.get(i,no_delta))
                index = seen.get(data)
                if index is None:
                    index = seen[data] = len(vertices)//36
                    vertices.extend(data)
                indices.extend(push(index))
        count = len(indices)//4-first
        if not model and rig['draws']:
            rig['draws'][0]['count'] += count
        else:
            rig['draws'].append(dict(first=first,count=count,player=model.number if model else None,
                                     base=model.base if model else 0,joints=len(model.parts) if model else 0))
        obj.to_mesh_clear()
    rig['version'] = 2
    header = struct.pack('<4sIII',b'NR02',len(vertices)//36,len(indices)//4,len(rig['bind']))
    compressed = gzip.compress(header+vertices+indices,compresslevel=7,mtime=0)
    print(f'{len(indices)//12:,} triangles, {len(vertices)//36:,} vertices, {len(compressed):,} bytes gzipped')
    (ROOT/'public/sunset.bin.gz').write_bytes(compressed)
    (ROOT/'public/rig.json').write_text(json.dumps(rig,separators=(',',':'))+'\n')


def build():
    rig = make_scene()
    web_mesh(rig)
    if '--blend' in sys.argv:
        from studio import pose_scene
        output = ROOT/'output'
        output.mkdir(exist_ok=True)
        pose_scene(rig)
        bpy.ops.wm.save_as_mainfile(filepath=str(output/'sunset.blend'))
        if '--still' in sys.argv:
            bpy.context.scene.render.filepath = str(output/'drive.png')
            bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    build()
