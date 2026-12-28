"""Cross-check an opened .blend against fresh samples from the playable simulation."""
import json
from pathlib import Path
import subprocess

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]


def target(flat, index):
    offset = 16*index
    return Matrix([flat[n:n+4] for n in range(offset,offset+16,4)]).transposed()


def difference(a,b):
    return max(abs(k) for row in a-b for k in row)


def check():
    take = json.loads(subprocess.check_output(['node','art/take.mjs'],cwd=ROOT))
    frames = take['frames']
    rig = json.loads((ROOT/'public/rig.json').read_text())
    scene = bpy.context.scene
    assert scene.render.fps==take['fps'] and scene.frame_end==len(frames)
    assert len(bpy.data.armatures)==len(rig['players'])==6
    assert all(i.packed_file for i in bpy.data.images
               if i.source=='FILE' and i.name!='Render Result')
    side = bpy.data.objects['Courtside']
    for frame,label in take['markers']['moves']:
        marker = scene.timeline_markers[label]
        assert marker.frame==frame and marker.camera==side
    hoop = {obj['basket']:obj.data.shape_keys.key_blocks for obj in bpy.data.objects
            if obj.get('basket')}
    assert set(hoop)=={'Rim','Net'}
    peak = flex = swing = stretch = 0.
    for index,data in enumerate(frames,1):
        scene.frame_set(index)
        if index>=take['markers']['moves'][0][0]:
            view = data['view']
            eye,aim = Vector(view['eye']),Vector(view['aim'])
            axis = side.rotation_quaternion @ Vector((0,0,-1))
            assert (side.location-eye).length<.0001
            assert (axis-(aim-eye).normalized()).length<.0001
            assert abs(side.data.lens-side.data.sensor_width/(2*view['size']))<.0001
            assert abs(side.data.dof.focus_distance-(aim-eye).length)<.0001
        bend,trail = data['basket'][:2]
        for keys in hoop.values():
            assert abs(keys['Flex'].value-bend)<.00001
        assert abs(hoop['Net']['Swing'].value-trail)<.00001
        flex = max(flex,bend)
        swing = max(swing,trail)
        stretch = max(stretch,hoop['Net']['Stretch 5'].value)
        mat = data['matrices']
        error = difference(bpy.data.objects['Basketball'].matrix_world,target(mat,rig['ball']))
        peak = max(peak,error)
        for number,parts in rig['players'].items():
            actor = bpy.data.objects['Athlete '+number]
            mesh = bpy.data.objects['Player '+number]
            assert mesh.modifiers[0].object==actor
            assert len(actor.pose.bones)==50
            for key,expected in zip(('Blink','Breath'),data['anchors'][number][4:]):
                assert abs(mesh.data.shape_keys.key_blocks[key].value-expected)<.0001
            for bone in actor.pose.bones:
                deform = actor.matrix_world @ bone.matrix @ bone.bone.matrix_local.inverted()
                peak = max(peak,difference(deform,target(mat,parts[bone.name])))
        assert peak<.0005, (index,peak)
    assert flex>.015 and swing>.05 and stretch>.32, (flex,swing,stretch)
    print(f'Checked all {len(frames)} frames, 300 bones, 12 expressions, the ball, hoop and camera. '
          f'Largest matrix deviation {peak:.7f}')


if __name__=='__main__':
    check()
