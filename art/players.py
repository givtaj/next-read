"""Athletes, shoes and ball. All actor meshes share the same local bind space."""
from math import atan2, cos, sin, sqrt, tau, radians
from functools import lru_cache
from pathlib import Path

import bpy
from mathutils import Vector as V, Matrix

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
WHITE, BLACK = 'FFF8E9', '141725'
GOLD, ICE = 'FFD063', '7DF3FF'
BALL = V()
# Non-emissive material ids used only on the dynamic draw calls.
SURFACES = {'kit':1, 'skin':2, 'head':3, 'hair':4, 'eye':5, 'leather':6,
            'knit':7, 'rubber':8, 'trim':9, 'ink':10, 'lip':11,'jersey':12,'tattoo':13}
SOURCES = {}


@lru_cache(None)
def atlas(name):
    image = bpy.data.images.load(str(Path(__file__).resolve().parents[1]/'public'/name))
    image.pack()
    return image


@lru_cache(None)
def material(code):
    label, _, color = code.rpartition(':')
    label = label or 'kit'
    mat = bpy.data.materials.new(label.title()+' '+color)
    mat.diffuse_color = [pow(int(color[i:i + 2], 16) / 255, 2.2) for i in (0, 2, 4)] + [1]
    mat['surface'] = SURFACES[label]
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    shader = nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    rough = {'skin':.47,'tattoo':.47,'head':.43,'eye':.21,'leather':.52,'hair':.55}.get(label,.74)
    shader.inputs['Roughness'].default_value = mat.roughness = rough
    if label in ('head','skin','tattoo'):
        shader.inputs['Subsurface Weight'].default_value = .072
        shader.inputs['Subsurface Scale'].default_value = .004
    if label=='eye':
        coord = nodes.new('ShaderNodeTexCoord')
        coord.location = (-990,180)
        radial = nodes.new('ShaderNodeVectorMath')
        radial.location = (-790,180)
        radial.operation = 'DISTANCE'
        radial.inputs[1].default_value = (.5,.5,0)
        link(coord.outputs['UV'],radial.inputs[0])
        iris = nodes.new('ShaderNodeValToRGB')
        iris.location = (-530,190)
        stops = iris.color_ramp.elements
        stops[0].color = (.0006,.00055,.00045,1)
        stops[0].position = .061
        stops[1].color = (.55,.505,.487,1)
        stops[1].position = .195
        stops.new(.074).color = mat.diffuse_color
        stops.new(.13).color = tuple(v*.72 for v in mat.diffuse_color[:3])+(1,)
        stops.new(.168).color = (.003,.002,.001,1)
        link(radial.outputs['Value'],iris.inputs[0])
        link(iris.outputs[0],shader.inputs['Base Color'])
    if label == 'head':
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = atlas('heads.jpg')
        tex.location = (-850,200)
        mix = nodes.new('ShaderNodeMixRGB')
        mix.location = (-450,300)
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.
        link(tex.outputs['Color'],mix.inputs[1])
        mix.inputs[2].default_value = tuple(4*c for c in mat.diffuse_color[:3])+(1,)
        link(mix.outputs[0],shader.inputs['Base Color'])
    if label in ('jersey','tattoo'):
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = atlas('lettering.png')
        tex.location = (-850,200)
        mix = nodes.new('ShaderNodeMixRGB')
        mix.location = (-450,300)
        link(tex.outputs['Alpha'],mix.inputs[0])
        mix.inputs[1].default_value = mat.diffuse_color
        link(tex.outputs['Color'],mix.inputs[2])
        link(mix.outputs[0],shader.inputs['Base Color'])
    if label in ('head','kit','jersey','knit','skin','tattoo','leather','hair'):
        coord = nodes.new('ShaderNodeTexCoord')
        coord.location = (-1050,-210)
        noise = nodes.new('ShaderNodeTexNoise')
        noise.location = (-805,-210)
        noise.inputs['Scale'].default_value = 760 if label in ('head','skin') else 442
        link(coord.outputs['Object'],noise.inputs['Vector'])
        bump = nodes.new('ShaderNodeBump')
        bump.location = (-508,-163)
        bump.inputs['Strength'].default_value = .28
        bump.inputs['Distance'].default_value = .00037
        link(noise.outputs[0],bump.inputs['Height'])
        link(bump.outputs[0],shader.inputs['Normal'])
    return mat


class Model:
    """One indexed mesh and one palette per athlete, including the accessories."""

    def __init__(self, rig, number):
        self.vertices, self.faces, self.shading, self.bones = [], [], [], []
        self.weights, self.parts, self.uv, self.morph = {}, {}, {}, {}
        self.rig, self.number = rig, number
        self.base = len(rig['bind'])-1
        self.current = None
        self.dimensions = {}

    def part(self, name, center, basis=None):
        local = (basis or Matrix.Identity(3)).to_4x4()
        local.translation = center
        self.current = len(self.rig['bind'])
        self.rig['bind'].append([round(v,8) for row in local.inverted()[:3] for v in row])
        self.parts[name] = self.current
        return self.current

    def segment(self, name, start, end):
        axis = end - start
        cross = X if abs(axis.normalized().x) < .96 else Y
        front = axis.cross(cross).normalized()
        return self.part(name, start, Matrix((front.cross(axis).normalized(),front,axis)).transposed())

    def face(self, indices, color, smooth=True, uv=None):
        if uv is not None:
            self.uv[len(self.faces)] = uv
        self.faces.append(indices)
        self.shading.append((color,smooth))
        self.bones.append(self.current)

    def loft(self, loops, color, smooth=True, weights=None, caps=True):
        n = len(loops[0])
        base = len(self.vertices)
        for i, loop in enumerate(loops):
            if weights and weights[i]:
                joint, influence = weights[i]
                self.weights.update(dict.fromkeys(range(len(self.vertices), len(self.vertices)+n),
                                                   {self.current:1-influence, joint:influence}))
            self.vertices.extend(loop)
            if not i:
                continue
            start = base + (i - 1) * n
            for j in range(n):
                a, b = start + j, start + (j + 1) % n
                surface = color(i,j) if callable(color) else color
                if surface is not None:
                    self.face((a,b,b+n,a+n),surface,smooth)
        if caps:
            end = base + (len(loops) - 1)*n
            col = color(0,0) if callable(color) else color
            self.face(tuple(reversed(range(base,base+n))),col,False)
            self.face(tuple(range(end,end+n)),col,False)

    def form(self, frame, rows, color, n=12, smooth=True):
        """Each row contains height, left-right radius, depth and forward offset."""
        self.loft([[frame(x * cos(tau * i / n), y * sin(tau * i / n) + offset, z)
                    for i in range(n)] for z, x, y, offset in rows], color, smooth)

    def limb(self, start, end, rows, color, n=10):
        axis = end - start
        right = (Y if abs(axis.normalized().y) < .96 else Z).cross(axis).normalized()
        forward = axis.normalized().cross(right)
        self.loft([[start + axis * t + r * (right * cos(tau * i / n) + forward * sin(tau * i / n))
                    for i in range(n)] for t, r in rows], color)

    def line(self, a, b, radius, color, n=6):
        self.limb(a, b, [(0, radius), (1, radius)], color, n)

    def oval(self, center, sizes, color, n=10, steps=6):
        rx, ry, rz = sizes
        self.form(lambda x, y, z: center + V((x, y, z)),
                  [(rz * sin(t), rx * cos(t), ry * cos(t), 0)
                   for t in ((i / steps - .5) * 3.04 for i in range(steps + 1))], color, n)

    def finish(self, name):
        if self.number and any(v.length>2.25 for v in self.vertices):
            raise ValueError(f'{name} has geometry outside the athlete frame. Check unit conversion.')
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        colors = list(dict.fromkeys(c for c, _ in self.shading))
        indexes = {c:i for i,c in enumerate(colors)}
        for c in colors:
            mesh.materials.append(material(c))
        for face, (color, smooth) in zip(mesh.polygons, self.shading):
            face.material_index = indexes[color]
            face.use_smooth = smooth
        if self.uv:
            layer = mesh.uv_layers.new(name='Atlas',do_init=False)
            for i,coords in self.uv.items():
                for loop,st in zip(mesh.polygons[i].loop_indices,coords):
                    layer.data[loop].uv = st
        mesh.update()
        obj = bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        SOURCES[obj.name] = self
        if len(self.parts)>63:
            raise ValueError(f'{name} exceeds one 64-matrix uniform palette')
        return obj


def basketball(ball):
    """Eight raised leather panels over a rubber core. Channels are recessed."""
    ball.part('ball', BALL, Matrix.Identity(3))
    ball.oval(BALL, (.1192,) * 3, '211816', 36, 20)
    rotation = Matrix.Rotation(.49, 3, 'X') @ Matrix.Rotation(.3, 3, 'Y')

    def surface(latitude, angle, r):
        x = sin(latitude)
        return BALL + rotation @ V((x, cos(latitude)*cos(angle), cos(latitude)*sin(angle))) * r

    def face(indices, color):
        ball.faces.append(indices)
        ball.shading.append((color, True))
        ball.bones.append(ball.current)

    # Denser sections at the rolled edge. Longitudes narrow near the poles,
    # so maintain constant physical channel width rather than angular width.
    arc = [0,.013] + [j/24 for j in range(1,24)] + [.987,1]
    span = [0,.025] + [i/10 for i in range(1,10)] + [.975,1]
    leather = ('EF6E25','F07526','EE7022','F67928','F27323')
    for hemisphere in (0,1):
        for panel in range(4):
            for i,v in enumerate(span):
                for j,u in enumerate(arc):
                    angle = (hemisphere + u)*tau/2
                    curve = .315 + .595*sin(angle)**2
                    cuts = (-tau/4,-curve,0,curve,tau/4)
                    latitude = cuts[panel]+.021 + v*(cuts[panel+1]-cuts[panel]-.042)
                    angle += (1-2*u)*.021/cos(latitude)
                    rim = min(i,j,len(span)-1-i,len(arc)-1-j)
                    grain = .00026*sin(73*i+37*j+15*panel)
                    ball.vertices.append(surface(latitude,angle,.117 if not rim else .121+grain))
                    if i and j:
                        k = len(ball.vertices)-1
                        n = len(arc)
                        edge = min(i,j,len(span)-i,len(arc)-j) == 1
                        color = '98401E' if edge else leather[(i*17+j*7+panel+i*j)%len(leather)]
                        face((k-n-1,k-n,k,k-1),color)

    # The same two angled strokes as the inlaid park mark, printed on leather.
    for side in (-1,1):
        for offset in (-.13,.01):
            k = len(ball.vertices)
            for dy, dx in ((.135,0),(0,.09),(-.135,0)):
                for width in (0,.081):
                    ball.vertices.append(surface(.845*side+offset+dx+width, tau/2-.53-dy, .1218))
            face((k,k+2,k+3,k+1),'211816')
            face((k+2,k+4,k+5,k+3),'211816')
    ball.shading = [('leather:'+c,s) for c,s in ball.shading]
    return ball


def socks(m, knee, ankle, sign, main, dark):
    """Ribbed cuffs over the lower calf and loose folds above the shoe."""
    size = {7:1.,11:.91,4:.94,15:1.,22:.958,32:1.101}[m.number]
    start = {7:.509,11:.461,4:.512,15:.534,22:.493,32:.46}[m.number]
    # Axial position, transverse and front-back radii, rearward offset, fabric.
    rows = [(0,.048,.045,.024,WHITE),(.001,.060,.065,.024,'B6B7C1'),
            (.009,.061,.065,.024,WHITE),(.028,.061,.063,.024,WHITE),
            (.045,.06,.062,.024,dark),(.064,.06,.062,.024,main),
            (.084,.059,.061,.022,WHITE),(.096,.059,.06,.022,dark),
            (.119,.057,.058,.021,WHITE)]
    axis = ankle-knee
    out = axis.cross(Y).normalized()
    back = axis.normalized().cross(out)
    loops, colors = [], []
    rows = [(start+t,rx,ry,c,col) for t,rx,ry,c,col in rows]
    rows.extend([(.675,.051,.056,.018,WHITE),(.735,.048,.051,.014,WHITE),
                 (.788,.043,.049,.008,WHITE),(.803,.045,.048,.006,WHITE),
                 (.827,.041,.046,.006,WHITE),(.842,.043,.048,.004,WHITE),
                 (.862,.04,.046,.002,WHITE),(.882,.042,.047,.001,WHITE),
                 (.95,.044,.048,0,WHITE),(1.04,.046,.049,0,WHITE)])
    for i,(t,rx,ry,c,col) in enumerate(rows):
        offset = min(1.,(1-t)*4)
        ring = []
        for k in range(32):
            a = tau*k/32
            p = knee+axis*(t+.005*sin(2*a+sign*37*t))
            r = (.00045 if i<9 else .00094)*cos(8*a+sin(7*t))
            p += out*(.012*sign*offset+size*(rx+r)*cos(a))
            p += back*(size*(c+(ry+r)*sin(a)))
            ring.append(p)
        loops.append(ring)
        colors.append('knit:'+col)
    m.loft(loops,lambda i,j:colors[i],caps=False)


def shorts(m, joints, main, dark, accent):
    """Sew the two halves together from the waistband to the saddle.

    Below the saddle the pattern wraps each thigh. A short binding turns
    inside the hem. All distances are in metres in the athlete's bind pose.
    """
    from anatomy import smooth
    from math import pi, exp
    number = m.number
    size = {7:1.,11:.938,4:.948,15:1.027,22:.964,32:1.095}[number]
    length = {7:.625,11:.579,4:.556,15:.596,22:.67,32:.651}[number]
    phase = number*.713
    outer, n = 40,56
    join = {}
    trim = '2789B6' if number in (7,11,22) else 'D64D32'

    def stitch(r,j):
        # The outer tape frames a tapering contrast panel at the split.
        k = abs(j+.5-outer/2)
        if r==0:
            return dark
        if r==1:
            return accent
        if r==2:
            return dark
        if r==3:
            return main
        edge = 2 if r<=6 else 3 if r<=12 else 4
        if k<edge-.5:
            return dark
        if k<edge+.5:
            return trim if r<6 else accent
        if k==edge+.5:
            return dark
        return main

    for side,sign in [('R',1),('L',-1)]:
        hip = joints['hip'+side]
        axis = joints['knee'+side]-hip
        right = axis.cross(Y).normalized()
        front = right.cross(axis.normalized())
        thigh = m.parts['thigh'+side]
        waist = m.parts['pelvis']
        m.current = thigh
        season = phase+1.3*sign
        rows = [-.167,-.134,-.109,-.081,-.053,-.028,.002,.033,.075,.105,.132,
                .168,.196,.223,.254,.284,.314,.344,.373,.403,.434,.46,.482,
                length-.064,length-.056,length-.049,length-.034,length-.026,
                length-.011,length-.004,length,length+.003,length-.003,length-.041]
        # Some cuts sit higher on the leg. Leave equal room between rows at
        # the top of the hem, regardless of the length of the shorts.
        rows = [t if t<.314 or i>=23 else .314+(length-.398)*(t-.314)/.168
                for i,t in enumerate(rows)]
        previous = []
        for i,t in enumerate(rows):
            loop = []
            for j in range(n):
                if i<9 and j>outer:
                    break
                edge = j in (0,outer) and i<=9 or j>outer and i==9
                if edge and (i,j) in join:
                    loop.append(join[i,j])
                    continue
                u = j/outer
                v = (j-outer)/(n-outer)
                a = pi*u
                angle = -.497+u*(pi+.994) if j<=outer else pi+.497+v*(pi-.994)
                swing = smooth(.075,.421,t)
                weight = smooth(.067,.395,t)
                # Front and back turn into a short shared inseam at the fork.
                rim = sin(a) if j<=outer else 0
                span = cos(a) if j<=outer else -cos(pi*v)
                seam = sin(v*pi) if j>outer else 0.
                x = (.166+.049*smooth(-.157,.143,t))*rim
                y = (.13+.023*smooth(-.145,.109,t))*span-.01
                z = -.47*t-.056*seam
                wrinkle = smooth(-.111,.034,t)
                offset = wrinkle*(.0042*sin(12*a+2.7*t)+.0026*sin(8*a-7*t))*(rim**2)
                x += rim*offset
                y += span*offset
                if i<=9 and edge:
                    x = 0.
                belt = V((sign*x,y,z))
                # Rounded quads, a shallower inside leg and larger quad volume
                # at the front. Alternate long and short folds at each side.
                q = sin(angle)
                r = cos(angle)
                flare = smooth(.36,.64,t)
                creases = (.0046*sin(7*angle+season+3.1*t)+.0021*cos(13*angle-5.7*t+season)
                           +.0024*sin(5*angle-7*t)+.0016*sin(21*angle+6*t))
                gather = exp(-((t-.302)/.155)**2)
                creases += (.0044*sin(50*t+3.7*angle+season)+.0021*cos(82*t-7*angle))*gather
                creases *= .44+.56*smooth(.018,.19,t)
                split = max(0.,1-abs(j-outer*.5)/4.3)
                lengthen = flare*(.021*cos(3*angle+season)+.012*sin(5*angle+7*t)-.072*split)
                hem = -.0016 if i==24 else .0012 if i in (27,29) else -.01 if i>30 else 0.
                width = ((.112+.001*flare)*size+creases+hem)*(.92 if q<0 else 1.)
                depth = (.122-.004*flare)*size+creases+hem
                cuff = hip+axis*(t+lengthen)
                cuff += right*(sign*(width*q-.014*size))
                cuff += front*(depth*r+.027*size)
                pt = belt.lerp(cuff,swing)
                idx = len(m.vertices)
                if edge:
                    join[i,j] = idx
                loop.append(idx)
                m.vertices.append(pt)
                if weight<1:
                    m.weights[idx] = {waist:1-weight,thigh:weight}
            if previous:
                for j in range(len(previous) if len(previous)==n else outer):
                    k = (j+1)%n
                    face = (previous[j],previous[k],loop[k],loop[j])
                    if sign<0:
                        face = face[::-1]
                    band = {24:dark,25:trim,26:accent,27:dark,28:dark,29:dark,
                            30:trim,31:dark,32:dark,33:dark}
                    color = band.get(i,stitch(i,j))
                    m.face(face,('knit:' if i>23 else 'kit:')+color)
            previous = loop


# Scale, skin, hair, cut, headband, sneakers, tights, sleeves, wrist tape.
LOOKS = {
    7:  (1.,    '9E5637','211B1B','curls',WHITE,'FD641C',True, (BLACK,None),WHITE),
    11: (1.01,  'D59670','1F1A19','bun',None,WHITE,False,(None,None),WHITE),
    22: (1.045, '743B29','1A1515','twists',None,ICE,False,(None,WHITE),None),
    32: (1.09,  '82442E','241A19','beard',None,WHITE,False,(None,BLACK),WHITE),
    15: (1.045, 'BC764F','372524','braids',WHITE,BLACK,True,(None,None),None),
    4:  (.994,  'DF9E7A','633421','crop',None,GOLD,False,(None,None),None),
}


def create_players(roster):
    from anatomy import athlete
    from footwear import shoes
    from jersey import uniform, graphics
    from heads import groom
    SOURCES.clear()
    graphics()
    rig = {'players': {}, 'bind': [None], 'draws': []}
    ball = basketball(Model(rig,0))
    ball.finish('Basketball')
    rig['ball'] = ball.parts['ball']
    for player in roster:
        number = player['id']
        scale, skin, hair, style, band, shoe, tights, sleeves, tape = LOOKS[number]
        if player['team'] == 'offense':
            main, dark, accent = '154BAF', '0F235D', '66D2EC'
        else:
            main, dark, accent = 'BD182D', '660F28', 'F3B749'
        m = Model(rig,number)
        joints = athlete(m,skin,tights,sleeves,tape)
        groom(m,joints,hair,style,band)
        for sign, side in [(-1,'L'),(1,'R')]:
            knee, ankle = joints['knee'+side], joints['ankle'+side]
            shoes(m,ankle,shoe,accent,side)
            m.current = m.parts['calf'+side]
            socks(m,knee,ankle,sign,main,dark)
        shorts(m,joints,main,dark,accent)
        m.current = m.parts['body']
        uniform(m,number,dark,accent)
        m.finish(f'Player {number}')
        rig['players'][number] = {**m.parts,'scale':scale,**m.dimensions}
    return rig
