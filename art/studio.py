"""An editable Blender take of the real-time six-player simulation."""

from collections import defaultdict
import json
from pathlib import Path
import subprocess

import bpy
from mathutils import Matrix, Vector

from players import SOURCES, Y, Z

ROOT = Path(__file__).resolve().parents[1]


def palette(flat, index):
    start = index*16
    return Matrix([flat[i:i+4] for i in range(start,start+16,4)]).transposed()


def bind(rig, index):
    rows = rig['bind'][index]
    return Matrix([rows[i:i+4] for i in range(0,12,4)]+[[0,0,0,1]]).inverted()


class Action:
    """Write all samples in one batch per channel. Omit constant identity curves."""
    def __init__(self, obj, name):
        data = obj.animation_data_create()
        action = bpy.data.actions.new(name)
        slot = action.slots.new(obj.id_type, obj.name)
        layer = action.layers.new('Court')
        self.channels = layer.strips.new(type='KEYFRAME').channelbag(slot,ensure=True)
        data.action, data.action_slot = action,slot

    def track(self, path, values, default=None):
        for index,column in enumerate(zip(*values)):
            if default and max(abs(x-default[index]) for x in column)<.000003:
                continue
            curve = self.channels.fcurves.new(path,index=index)
            curve.keyframe_points.add(len(column))
            curve.keyframe_points.foreach_set('co',[v for f,x in enumerate(column,1) for v in (f,x)])
            for key in curve.keyframe_points:
                key.interpolation = 'LINEAR'
            curve.update()

    def samples(self, matrices, path=''):
        locations, rotations, scales = [],[],[]
        for matrix in matrices:
            loc,rot,scale = matrix.decompose()
            if rotations and rot.dot(rotations[-1])<0:
                rot.negate()
            locations.append(loc)
            rotations.append(rot)
            scales.append(scale)
        self.track(path+'location',locations,(0,0,0))
        self.track(path+'rotation_quaternion',rotations,(1,0,0,0))
        self.track(path+'scale',scales,(1,1,1))


def chain():
    parents = {'pelvis': None, 'body':'pelvis', 'neck':'body', 'head':'neck'}
    for side in ('L','R'):
        parents.update({
            'clavicle'+side:'body', 'arm'+side:'clavicle'+side,
            'forearm'+side:'arm'+side, 'twist'+side:'forearm'+side,
            'hand'+side:'twist'+side, 'thigh'+side:'pelvis',
            'calf'+side:'thigh'+side, 'shoe'+side:'calf'+side,
        })
        for digit in ('thumb','index','middle','ring','pinky'):
            previous = 'hand'+side
            for k in range(3):
                key = digit+str(k)+side
                parents[key] = previous
                previous = key
    return parents


def skeleton(model, rig):
    name = 'Athlete '+str(model.number)
    armature = bpy.data.armatures.new(name)
    actor = bpy.data.objects.new(name,armature)
    actor.rotation_mode = 'QUATERNION'
    armature.display_type = 'STICK'
    bpy.context.collection.objects.link(actor)
    actor.show_in_front = True
    bpy.context.view_layer.objects.active = actor
    actor.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    parents = chain()
    source = {key:bind(rig,index) for key,index in model.parts.items()}
    for key,parent in parents.items():
        bone = armature.edit_bones.new(key)
        frame = source[key]
        joint = frame.translation
        if key.startswith(('arm','forearm','calf','thigh','twist')):
            offset = frame.col[2].xyz
            if key.startswith('forearm'):
                offset *= .5
        elif key.startswith(('clavicle','hand')):
            nxt = ('arm' if key.startswith('clavicle') else 'middle0')+key[-1]
            offset = source[nxt].translation-joint
        elif key=='body':
            offset = source['neck'].translation-joint
        elif key=='neck':
            offset = source['head'].translation-joint
        elif key=='pelvis':
            offset = Z*.14
        elif key=='head':
            offset = Z*.151
        elif key.startswith('shoe'):
            offset = Y*.187-Z*.047
        elif key[-2]=='2':
            offset = frame.col[1].xyz*.022
        else:
            offset = source[key[:-2]+str(int(key[-2])+1)+key[-1]].translation-joint
        bone.head, bone.tail = joint, joint+offset
        if parent:
            bone.parent = armature.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    actor.select_set(False)
    return actor, parents


def attach(mesh, model, actor):
    """Use the same four influences as the packed WebGL palette."""
    by_bone = {i:mesh.vertex_groups.new(name=key) for key,i in model.parts.items()}
    rigid = {i:k for poly,k in zip(model.faces,model.bones) for i in poly}
    groups = defaultdict(list)
    for i,k in rigid.items():
        skin = model.weights.get(i)
        if not skin:
            groups[k,255].append(i)
            continue
        top = sorted(skin.items(),key=lambda x:-x[1])[:4]
        total = sum(v for _,v in top)
        values = [round(255*v/total) for _,v in top]
        values[0] += 255-sum(values)
        for (bone,_),weight in zip(top,values):
            if weight:
                groups[bone,weight].append(i)
    for (bone,weight),indices in groups.items():
        by_bone[bone].add(indices,weight/255.,'REPLACE')
    mesh.parent = actor
    mod = mesh.modifiers.new('Skin',type='ARMATURE')
    mod.object = actor
    mesh.shape_key_add(name='Basis')
    for key,tag in [('Blink',1),('Breath',2)]:
        shape = mesh.shape_key_add(name=key,from_mix=False)
        for index,(delta,kind) in model.morph.items():
            if kind==tag:
                shape.data[index].co += delta


def changes(states):
    """Hold each value until a cut, with keys on both sides of the cut."""
    yield 1, states[0]
    for i in range(1,len(states)):
        if states[i]!=states[i-1]:
            if i>1:
                yield i, states[i-1]
            yield i+1, states[i]


def alternate_kit(mesh, gold):
    """Only Bell switches to gold for 21. Keep the red materials shared by
    his teammates unchanged and preserve the original print and cloth."""
    for slot,source in enumerate(mesh.data.materials):
        red,green,blue,_ = source.diffuse_color
        if source.get('surface') not in (1,7,12) or red<=3*green or red<=2*blue:
            continue
        mat = source.copy()
        mesh.data.materials[slot] = mat
        mat['alternate'] = True
        tree = mat.node_tree
        base = tree.nodes['Principled BSDF'].inputs['Base Color']
        ink = None
        if base.is_linked:
            # Flip the print from white to navy on the gold jersey.
            print_mix = base.links[0].from_node
            base = print_mix.inputs[1]
            print_color = print_mix.inputs[2]
            ink = tree.nodes.new('ShaderNodeMixRGB')
            ink.location = (-640,60)
            ink.inputs[2].default_value = (.039,.101,.224,1)
            tree.links.new(print_color.links[0].from_socket,ink.inputs[1])
            tree.links.new(ink.outputs[0],print_color)
        weight = min(1.,red*1.86)
        alternate = (.009,.025,.075,1) if red<.22 else (weight,.559*weight,.019*weight,1)
        for frame,enabled in changes(gold):
            base.default_value = alternate if enabled else source.diffuse_color
            base.keyframe_insert(data_path='default_value',frame=frame)
            mat.diffuse_color = base.default_value
            mat.keyframe_insert(data_path='diffuse_color',frame=frame)
            if ink:
                ink.inputs[0].default_value = float(enabled)
                ink.inputs[0].keyframe_insert(data_path='default_value',frame=frame)


def pose_player(rig, model, mesh, frames):
    actor, parents = skeleton(model,rig)
    attach(mesh,model,actor)
    number = str(model.number)
    visible = [number in f['anchors'] for f in frames]
    gold = [model.number==f.get('gold') for f in frames]
    if any(gold):
        alternate_kit(mesh,gold)
    # The game emits no palette for players off the court. Hold the
    # last valid pose while hidden so every rig stays editable.
    samples = []
    for frame,active in zip(frames,visible):
        samples.append(frame if active else samples[-1])
    anchors = [f['anchors'][number] for f in samples]
    facial = Action(mesh.data.shape_keys,'Expression '+number)
    for i,channel in enumerate(('Blink','Breath')):
        facial.track(f'key_blocks["{channel}"].value',[(v[i+4],) for v in anchors])
    # Each web matrix D deforms a vertex from bind pose directly to world
    # space. A posed Blender bone has matrix P = world^-1 D B, with B the
    # bone's rest transform. Convert that absolute pose to parent space.
    action = Action(actor,'Possession '+number)
    scale = rig['players'][model.number]['scale']
    roots = [Matrix.Translation(v[:3]) @ Matrix.Rotation(-v[3],4,'Z') @ Matrix.Scale(scale,4)
             for v in anchors]
    action.samples(roots)
    inv = [r.inverted() for r in roots]
    for key,parent in parents.items():
        bone = actor.pose.bones[key]
        bone.rotation_mode = 'QUATERNION'
        rest = bone.bone.matrix_local
        reverse = rest.inverted()
        def basis(i,frame):
            matrices = frame['matrices']
            prev = palette(matrices,model.parts[parent]).inverted() if parent else inv[i]
            return reverse @ prev @ palette(matrices,model.parts[key]) @ rest
        action.samples([basis(i,frame) for i,frame in enumerate(samples)],bone.path_from_id()+'.')
    for frame,active in changes(visible):
        for obj in (actor,mesh):
            obj.hide_viewport = obj.hide_render = not active
            for prop in ('hide_viewport','hide_render'):
                obj.keyframe_insert(data_path=prop,frame=frame)


def add_camera(name,eye,aim,lens):
    data = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(cam)
    cam.location = eye
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (Vector(aim)-Vector(eye)).to_track_quat('-Z','Y')
    data.lens = lens
    return cam


def pose_basket(obj, frames):
    """Match the breakaway hinge and the net's swing to the web court.
    Sample stretch around each row of knots so it remains easy to edit.
    """
    def unit(v):
        return min(1., max(0., v))

    def pull(ball, row):
        amount = 0.
        for point in row:
            t = unit(1.-(point-ball).length/.37)
            amount += t*t*(3.-2.*t)
        return amount/len(row)

    obj.shape_key_add(name='Basis')
    motion = Action(obj.data.shape_keys, obj['basket']+' response')
    basket = [f['basket'] for f in frames]

    def channel(name, values):
        shape = obj.shape_key_add(name=name, from_mix=False)
        shape.slider_min = -1.
        motion.track(f'key_blocks["{name}"].value', [(v,) for v in values])
        return shape

    flex = channel('Flex', (v[0] for v in basket))
    for p in flex.data:
        p.co.z -= unit((-1.42-p.co.y)*2.1)
    if obj['basket']=='Rim':
        return
    swing = channel('Swing', (v[1] for v in basket))
    for p in swing.data:
        p.co.y += unit((3.018-p.co.z)*2.52)**2
    balls = [Vector(v[2:]) for v in basket]
    knots = len(obj.data.splines[0].points)
    for i in range(1,knots):
        row = [spline.points[i].co.xyz for spline in obj.data.splines]
        shape = channel('Stretch '+str(i),
                        (pull(b,row) if abs(b.z-row[0].z)<.37 else 0. for b in balls))
        for index in range(i,len(shape.data),knots):
            co = shape.data[index].co
            depth = 3.05-co.z
            co.x += co.x*.79*depth
            co.y += (co.y+1.66)*.79*depth
            co.z -= .46*depth


def pose_scene(rig):
    take = json.loads(subprocess.check_output(['node','art/take.mjs'],cwd=ROOT))
    frames = take['frames']
    scene = bpy.context.scene
    scene.render.fps = take['fps']
    scene.frame_start,scene.frame_end = 1,len(frames)
    bpy.ops.object.select_all(action='DESELECT')
    for name,model in SOURCES.items():
        obj = bpy.data.objects[name]
        obj.rotation_mode = 'QUATERNION'
        if model.number:
            pose_player(rig,model,obj,frames)
        else:
            Action(obj,'Ball flight').samples([palette(f['matrices'],rig['ball']) for f in frames])
    for obj in bpy.data.objects:
        if obj.get('basket'):
            pose_basket(obj,frames)
    # Use the same courtside move and cut to the rim as the interactive
    # replay. Switch to a wide lens for the untimed six-player sequence.
    side = add_camera('Courtside',(0,0,0),(0,1,1),30)
    follow,zoom = Action(side,'Courtside track'),Action(side.data,'Courtside zoom')
    # Keep keys aligned with the timeline while the practice camera is on.
    views = [f['view'] or frames[0]['view'] for f in frames]
    def tracking(view):
        eye = Vector(view['eye'])
        direction = Vector(view['aim'])-eye
        return Matrix.Translation(eye) @ direction.to_track_quat('-Z','Y').to_matrix().to_4x4()
    follow.samples([tracking(view) for view in views])
    zoom.track('lens',[(side.data.sensor_width/(2*view['size']),) for view in views])
    side.data.dof.use_dof = True
    side.data.dof.aperture_fstop = 3.5
    zoom.track('dof.focus_distance',[
        ((Vector(v['aim'])-Vector(v['eye'])).length,) for v in views])
    wide = add_camera('Practice',(1.43,-14.85,3.54),(0,-5.43,1.34),17.7)
    for frame,label,camera in [
            (1,'Drive',bpy.data.objects['Drive']), (8,'Crossover',side),
            (take['markers']['practice'],'3x3 Practice',wide),
            *[(i,name,side) for i,name in take['markers']['moves']]]:
        marker = scene.timeline_markers.new(label,frame=frame)
        marker.camera = camera
    scene.frame_set(1)
    scene.camera = bpy.data.objects['Drive']
    bpy.context.view_layer.objects.active = bpy.data.objects['Athlete 7']
    bpy.context.view_layer.update()
    print(f'Animated {len(frames)} frames at {take["fps"]} fps with six armatures and one basketball')
