"""One-time preparation of the CC0 character data. See art/README.md.

Reads only the base, skin weights, selected sculpt targets and four material
maps. No third-party Python, scripts or plugins are run. The ordinary Blender
build uses the two local outputs and needs neither archive.
"""
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import zipfile

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = '30c159e4632ce72a6c0c6ec9650987cf432608cc'
MAPS = ['young_african_male/young_darkskinned_male_diffuse',
        'young_asian_male/young_lightskinned_male_diffuse3',
        'young_caucasian_male/young_lightskinned_male_diffuse',
        'middleage_african_male/middleage_darkskinned_male_diffuse']

# Adult base blends, muscle, mass, proportions, material, individual sculpts.
# The separate jaw, lid, bridge, cheek and brow adjustments break symmetry.
ATHLETES = {
    7: ((.81,.06,.13),.92,.08,.51,0, {
        'head-rectangular':.31, 'chin-width-incr':.33, 'chin-prominent-incr':.22,
        'eyebrows-angle-down':.16, 'nose-scale-horiz-decr':.19, 'nose-point-down':.13,
        'asym-brown-1-r':.17, 'mouth-angles-down':.16, '*-cheek-bones-incr':.24,
        '*-eye-height2-decr':.16, '*-upperarm-muscle-incr':.21,
        'torso-vshape-incr':.1, 'neck-scale-horiz-incr':.09}),
    11: ((.03,.86,.11),.78,.02,.66,1, {
        'head-oval':.18,'chin-height-incr':.19,'chin-prominent-incr':.27,
        'nose-scale-depth-incr':.16,'asym-cheek-1-l':.13,
        'mouth-lowerlip-height-incr':.23, 'eyebrows-trans-down':.19,
        '*-eye-corner2-up':.12, '*-cheek-bones-incr':.21}),
    22: ((.94,.04,.02),.86,.02,.74,0, {
        'head-diamond':.28, 'head-scale-horiz-decr':.12, '*-cheek-bones-incr':.2,
        'nose-width2-incr':.12, 'asym-cheek-1-r':.16, 'eyebrows-trans-down':.19,
        'mouth-scale-horiz-incr':.24, 'mouth-angles-up':.21,
        'chin-height-incr':.34, '*-eye-eyefold-up':.2, 'torso-vshape-incr':.16}),
    4: ((.02,.04,.94),.81,.06,.28,2, {
        'head-square':.24, 'head-age-incr':.08, '*-cheek-inner-decr':.28,
        'chin-cleft-incr':.27, 'chin-bones-incr':.18, 'nose-hump-incr':.34,
        'nose-flaring-incr':.12, '*-eye-bag-incr':.16, 'eyebrows-angle-down':.19,
        'asym-brown-1-l':.22, 'mouth-upperlip-height-incr':.21}),
    15: ((.33,.16,.51),.94,.14,.56,2, {
        'head-rectangular':.16, 'chin-width-incr':.26, 'nose-scale-vert-incr':.19,
        'nose-point-up':.11, '*-eye-corner1-down':.18, '*-eye-height2-decr':.14,
        'mouth-laugh-lines-in':.19, 'mouth-scale-horiz-incr':.1,
        '*-upperarm-shoulder-muscle-incr':.18, 'asym-brown-1-r':.15}),
    32: ((.92,.03,.05),1,.23,.46,3, {
        'head-age-incr':.29, 'head-square':.29, 'chin-jaw-drop-incr':.18,
        'nose-width1-incr':.15, '*-eye-bag-incr':.19, 'asym-cheek-1-l':.19,
        'eyebrows-angle-down':.21, 'mouth-laugh-lines-in':.21,
        'neck-scale-horiz-incr':.16, '*-upperarm-shoulder-muscle-incr':.21,
        '*-lowerarm-muscle-incr':.16, 'torso-vshape-incr':.16}),
}


def pack(data, fmt):
    return base64.b64encode(np.asarray(data, dtype=fmt).tobytes()).decode()


def source(bundle):
    prefix = f'mpfb2-{UPSTREAM}/src/mpfb/data/'
    files = {f.name[len(prefix):]: f for f in bundle if f.isfile() and f.name.startswith(prefix)}

    def file(path):
        return bundle.extractfile(files[path]).read()

    # MPFB faces clockwise in our +Y forward coordinates. Reverse the loops.
    points, uv, faces, helpers = [], [], [], {}
    for line in file('3dobjs/base.obj').decode().splitlines():
        if line.startswith('v '):
            points.append([float(c) for c in line.split()[1:]])
        if line.startswith('vt '):
            uv.append([float(c) for c in line.split()[1:3]])
        if line.startswith('g '):
            group = line[2:].strip()
        if line.startswith('f '):
            pairs = [p.split('/') for p in line.split()[:0:-1]]
            if group == 'body':
                faces.append([[int(i)-1,int(j)-1] for i,j,*_ in pairs])
            elif group.startswith('joint-') and 'toe' not in group:
                helpers.setdefault(group[6:],set()).update(int(i)-1 for i,*_ in pairs)
    joints = {k: sorted(v) for k,v in helpers.items()}
    mesh = np.array(points)
    weights = json.loads(file('rigs/standard/weights.game_engine.json'))['weights']
    names = {path.split('/')[-1][:-10]:path for path in files if path.endswith('.target.gz')}

    def apply(dest, path, factor):
        if not factor:
            return
        if '*' in path:
            for side in ('l','r'):
                apply(dest, path.replace('*',side), factor)
            return
        key = 'targets/'+path+'.target.gz' if '/' in path else names[path]
        data = np.fromstring(gzip.decompress(file(key)).decode(), sep=' ').reshape((-1,4))
        dest[data[:,0].astype(int)] += factor*data[:,1:]

    def sculpt(blend, muscle, mass, ideal, tile, adjustments):
        vertices = mesh.copy()
        blink = np.zeros_like(vertices)
        jaw = np.zeros_like(vertices)
        for group, fraction in zip(('african','asian','caucasian'),blend):
            apply(vertices, group+'-male-young', fraction)
            unit = 'expression/units/'+group+'/'
            for side in ('left','right'):
                apply(blink, unit+'eye-'+side+'-closure', fraction)
                apply(vertices, unit+'eyebrows-'+side+'-down', .21*fraction)
            apply(jaw, unit+'mouth-open', fraction)
        for shape, m in [('max',muscle),('average',1-muscle)]:
            for size, w in [('max',mass),('average',1-mass)]:
                target = 'male-young-'+shape+'muscle-'+size+'weight'
                apply(vertices, 'universal-'+target, m*w)
                apply(vertices, target+'-idealproportions', m*w*ideal)
        for name, strength in adjustments.items():
            apply(vertices, name, strength)
        apply(vertices, '*-hand-fingers-diameter-incr',.13)
        apply(vertices, '*-leg-valgus-decr',.06)
        return vertices, blink, jaw, tile

    sculpts = {n: sculpt(*spec) for n,spec in ATHLETES.items()}
    base = sculpts[7][0]
    x, h, depth = (base-base[joints['pelvis']].mean(axis=0)).T
    # Keep only the exposed anatomy and a small overlap with the kit.
    use = (h > 2.85) | ((np.abs(x) > 2.65) & (h > -.9)) | ((h < -1.32) & (h > -8.13))
    faces = np.array(faces)
    faces = faces[use[faces[:,:,0]].any(axis=1)]
    ids, indices = np.unique(faces[:,:,0], return_inverse=True)
    skin = indices.reshape(-1,4)
    tex = np.asarray(uv)[faces[:,:,1]]
    pivot = {i:j for j,i in enumerate(ids)}
    maps = {}
    for key, items in weights.items():
        subset = [(pivot[i],round(65535*w)) for i,w in items if i in pivot]
        if subset:
            maps[key] = pack(subset,'<u2')
    result = dict(faces=pack(skin,'<u2'),uv=pack(np.rint(tex*65535),'<u2'),weights=maps,players={})
    for number, (co,blink,jaw,tile) in sculpts.items():
        # Quantize to hundredths of a millimetre. Keep facial movements local.
        def xyz(data):
            return np.rint(data[:,[0,2,1]]*10000)
        centers = {k:co[v].mean(axis=0) for k,v in joints.items()}
        origin = centers['pelvis']
        result['players'][number] = dict(
            position=pack(xyz(co[ids]-origin),'<i4'),tile=tile,
            blink=pack(xyz(blink[ids]),'<i2'),jaw=pack(xyz(jaw[ids]),'<i2'),
            centers={k:xyz((p-origin)[None])[0].astype(int).tolist() for k,p in centers.items()})
    return result


def pack_heads(archive):
    # The four unwrapped head islands share one texture. The rest of the kit
    # and limbs have procedural materials and never use the body images.
    heads = []
    with tempfile.TemporaryDirectory() as tmp:
        for i,name in enumerate(MAPS):
            path = Path(tmp)/f'map-{i}.png'
            path.write_bytes(archive.read('skins/'+name+'.png'))
            image = bpy.data.images.load(str(path))
            image.colorspace_settings.name = 'Non-Color'
            data = np.empty(2048*2048*4,dtype=np.float32)
            image.pixels.foreach_get(data)
            heads.append(data.reshape(2048,2048,4)[272:1712,1328:,:].copy())
            bpy.data.images.remove(image)
    atlas = bpy.data.images.new('Head UV',2880,1440,alpha=False)
    atlas.colorspace_settings.name = 'Non-Color'
    atlas.pixels.foreach_set(np.concatenate(heads,axis=1).ravel())
    atlas.filepath_raw = str(ROOT/'public/heads.jpg')
    atlas.file_format = 'JPEG'
    atlas.save(quality=96)


def verify(path, checksum):
    with open(path,'rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest() != checksum:
            raise ValueError(f'Unexpected asset archive {path}')


basis, system = sys.argv[sys.argv.index('--')+1:]
verify(basis, '8ba904806c11fd138585a35f739ecb84d56f4eec3839baf2a912e4ec877eb6a6')
verify(system, 'b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107')
with tarfile.open(fileobj=io.BytesIO(gzip.decompress(Path(basis).read_bytes()))) as bundle:
    data = json.dumps(source(bundle),separators=(',',':')).encode()
    (ROOT/'art/anatomy.json.gz').write_bytes(gzip.compress(data,mtime=0))
with zipfile.ZipFile(system) as archive:
    pack_heads(archive)
