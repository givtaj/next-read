"""Next Read's outdoor court. Blender units are meters, Z is up, the hoop is at +Y."""
from math import cos, sin, pi
import bpy
from mathutils import Vector


def paint(name, hex_color, glow=0):
    mat = bpy.data.materials.new(name)
    color = tuple((int(hex_color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))
    mat.diffuse_color = (*color, 1)
    mat['glow'] = glow
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    if glow:
        shader.inputs['Emission Color'].default_value = (*color, 1)
        shader.inputs['Emission Strength'].default_value = glow
    return mat


def box(pos, size, mat, angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.dimensions = size
    obj.rotation_euler.z = angle
    obj.data.materials.append(mat)
    return obj


def faces(name, verts, polygons, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], polygons)
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def pipes(paths, radius, mat, smooth=0):
    curve = bpy.data.curves.new(mat.name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = smooth
    curve.use_fill_caps = True
    curve.materials.append(mat)
    for path in paths:
        spline = curve.splines.new('POLY')
        spline.points.add(len(path) - 1)
        for point, co in zip(spline.points, path):
            point.co = (*co, 1)
    obj = bpy.data.objects.new(mat.name, curve)
    bpy.context.collection.objects.link(obj)
    return obj


def arc(x, y, radius, a=0, b=2*pi, steps=96):
    return [(x+radius*cos(a+(b-a)*i/steps), y+radius*sin(a+(b-a)*i/steps))
            for i in range(steps+1)]


def damp_surface(mat):
    """Wet grit in Cycles. The browser uses its own shader for tagged paint."""
    mat['pavement'] = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    shader = nodes.get('Principled BSDF')
    world = nodes.new('ShaderNodeNewGeometry')
    world.location = (-1050, 0)
    for scale, y in ((2, 170), (82, -170)):
        grain = nodes.new('ShaderNodeTexNoise')
        grain.location = (-810, y)
        grain.inputs['Scale'].default_value = scale
        grain.inputs['Detail'].default_value = 3
        link(world.outputs['Position'], grain.inputs['Vector'])
        if scale == 2:
            rough = nodes.new('ShaderNodeValToRGB')
            rough.location = (-570, y)
            lo, hi = rough.color_ramp.elements
            lo.position, lo.color = .31, (.14, .14, .14, 1)
            hi.position, hi.color = .64, (.38, .38, .38, 1)
            link(grain.outputs['Fac'], rough.inputs[0])
            link(rough.outputs[0], shader.inputs['Roughness'])
        else:
            bump = nodes.new('ShaderNodeBump')
            bump.location = (-570, y)
            bump.inputs['Strength'].default_value = .25
            bump.inputs['Distance'].default_value = .003
            link(grain.outputs['Fac'], bump.inputs['Height'])
            link(bump.outputs['Normal'], shader.inputs['Normal'])


def court():
    asphalt = paint('Deep water', '101b2c')
    court = paint('Lagoon', '1b3544')
    inside = paint('Petroleum', '25515b')
    key = paint('Sienna', '914537')
    white = paint('Chalk', 'fff2d6')
    ochre = paint('Ochre', 'e59e61')
    # Mark the painted surfaces so they share the same grit and gloss in the viewer.
    for mat in [asphalt, court, inside, key, white, ochre]:
        damp_surface(mat)

    def fill(shape, z, mat):
        obj = faces('Paint', [(x, y, z) for x, y in shape], [list(range(len(shape)))], mat)
        obj.visible_shadow = False

    def stripe(path, width=.055, mat=white):
        for (x, y), (a, b) in zip(path, path[1:]):
            dx, dy = Vector((y-b, a-x)).normalized() * (width/2)
            fill([(x+dx, y+dy), (x-dx, y-dy), (a-dx, b-dy), (a+dx, b+dy)], .008, mat)

    box((0, -11, -.09), (19.8, 26.4, .18), asphalt)
    fill([(-7.56, 0), (7.56, 0), (7.56, -12.2), (-7.56, -12.2)], .001, court)
    three = [(-6.44, 0), *arc(0, -1.66, 6.96, pi+.388, 2*pi-.388), (6.44, 0)]
    fill(three, .002, inside)
    lane = [(-2.4, 0), (-2.4, -5.78), (2.4, -5.78), (2.4, 0)]
    fill(lane, .004, key)
    stripe([(-7.56, 0), (-7.56, -12.2), (7.56, -12.2), (7.56, 0), (-7.56, 0)], .085)
    stripe(three, .08)
    stripe(lane)
    stripe(arc(0, -5.78, 1.8, pi, 2*pi))
    for i in range(12):
        stripe(arc(0, -5.78, 1.8, pi*i/12, pi*(i+.58)/12, 4))
    stripe([(-1.22, -1.14), *arc(0, -1.66, 1.22, pi, 2*pi), (1.22, -1.14)])
    for side in (-1, 1):
        for y in (-2.07, -2.96, -3.86, -4.76):
            stripe([(side*2.4, y), (side*2.65, y)])
        stripe([(side*7.56, -8.51), (side*7.16, -8.51)])
        stripe([(side*7.84, 0), (side*7.84, -12.2)], .084, ochre)
        # Two-tone apron with oblique stencils at the substitution areas.
        stripe([(side*7.96, 0), (side*7.96, -12.2)], .022, white)
        for i in range(24):
            y = -.38 - i*.48
            width = .18 if 5 <= i <= 18 else .36
            fill([(side*x, y+dy) for x, dy in
                  [(8.07, 0), (8.07+width, width*.6), (8.07+width, .13+width*.6),
                   (8.07, .13)]], .006, inside)
        for i in range(5):
            x = side * (6.9 - .31*i)
            fill([(x, .36), (x+.18, .36), (x+.51, .93), (x+.33, .93)], .009, ochre)
    fill(arc(0, -12.2, 1.8), .003, asphalt)
    stripe(arc(0, -12.2, 1.8))
    # Sunset Park center seal with the original double forward mark.
    stripe(arc(0, -12.2, 1.64), .025, ochre)
    for i in range(6):
        y = -12.34 - i*.18
        x = (1.43**2 - (y+12.2)**2)**.5
        stripe([(-x, y), (x, y)], .12 - .012*i, key)
    for offset in (-.68, .03):
        fill([(x+offset, y-11.54) for x, y in
              [(0, .48), (.41, .48), (.75, 0), (.41, -.48), (0, -.48), (.34, 0)]], .006, ochre)
    for x, word in [(-3.85, 'SUNSET'), (3.85, 'PARK')]:
        bpy.ops.object.text_add(location=(x, .68, .008))
        lettering = bpy.context.object.data
        lettering.body = word
        lettering.align_x = 'CENTER'
        lettering.align_y = 'CENTER'
        lettering.size = .71
        lettering.space_character = 1.28
        lettering.shear = .19
        lettering.offset = .008
        lettering.materials.append(white)


def basket(steel, edge, linen):
    rubber = paint('Padding', '101e32')
    orange = paint('Safety orange', 'ff480a', .8)
    back = paint('Smoked glass', '314a5c')
    trim = paint('Reflective tape', 'e5f7fa', .44)
    halo = paint('Rim markers', 'ff883f', 1.8)
    box((0, .98, 1.8), (.23, .23, 3.6), steel)
    box((0, .98, 1.03), (.44, .44, 2.06), rubber)
    box((0, .75, .89), (.31, .024, 1.66), steel)
    for s in (-1, 1):
        box((s*.19, .75, 1.03), (.019, .025, 1.94), edge)
        box((s*.185, .724, 1.87), (.024, .012, .29), halo)
    for h in (.18, .24, 1.73, 1.79):
        box((0, .742, h), (.447, .022, .019), orange)
    for h in (.58, .77, .96):
        pipes([[(s*.106, .718, h), (0, .718, h+.082)] for s in (-1, 1)], .019, trim)
    box((0, -.09, 3.46), (.16, 2.23, .16), steel)
    pipes([[(0, 1, 2.37), (0, -.72, 3.46)],
           *[[(0, .76, 3.45), (.72*s, -1.17, 3.87)] for s in (-1, 1)]], .045, edge, 2)
    box((0, -1.15, 3.46), (1.88, .082, 1.2), steel)
    box((0, -1.2, 3.46), (1.79, .036, 1.11), back)
    box((0, -1.23, 2.89), (1.92, .13, .095), rubber)
    for s in (-1, 1):
        box((s*.857, -1.228, 3.46), (.037, .016, 1.062), trim)
        box((0, -1.228, 3.46+s*.512), (1.746, .016, .037), trim)
        box((s*.917, -1.231, 3.037), (.084, .14, .25), rubber)
        box((s*.71, -1.3, 2.89), (.29, .016, .021), halo)
        for z in (3.085, 3.85):
            box((s*.765, -1.232, z), (.04, .025, .04), edge)
        # Welded side brackets under the breakaway rim.
        pipes([[(s*.058, -1.276, 2.931), (s*.152, -1.479, 3.046)]], .016, orange, 1)
        box((s*.058, -1.258, 3.015), (.039, .107, .188), orange)
    for z in (3.075, 3.514):
        box((0, -1.225, z), (.627, .015, .048), trim)
    for x in (-.29, .29):
        box((x, -1.225, 3.3), (.048, .015, .45), trim)
    box((0, -1.325, 3.027), (.16, .24, .066), orange)
    pipes([[(x, y, 3.05) for x, y in arc(0, -1.66, .233, steps=48)]], .018, orange, 2)['basket'] = 'Rim'
    net = []
    for i in range(12):
        for turn in (-1, 1):
            path = []
            for j, r in enumerate([.228, .212, .187, .151, .136, .132, .144]):
                a = 2*pi*(i+turn*j*.5)/12
                path.append((r*cos(a), -1.66+r*sin(a), 3.047-j*.071))
            net.append(path)
    pipes(net, .006, linen)['basket'] = 'Net'


def perimeter(steel, edge, linen):
    concrete = paint('Concrete', '354656')
    cedar = paint('Cedar', '85513b')
    mesh = paint('Fencing', '232f3c')
    lamp = paint('Court lights', 'fff9dc', 7.5)
    guide = paint('Step lights', 'ffc17d', 2.5)
    accent = paint('Bench lights', '3bdeec', 1.5)
    # Continuous diamond wire, cropped at the rails.
    def fence(start, direction, length, bays, h):
        def pt(t, z):
            return start[0]+t*direction[0], start[1]+t*direction[1], z
        posts = [[pt(i*length/bays, 0), pt(i*length/bays, h+.085)] for i in range(bays+1)]
        pipes(posts + [[pt(0, z), pt(length, z)] for z in (.16, h)], .038, steel, 1)
        paths = []
        for i in range(-int(h/.19), int(length/.19)+1):
            x = .19*i
            for z0, sign in ((0, 1), (h, -1)):
                lo, hi = max(0, -x), min(h, length-x)
                paths.append([pt(x+lo, z0+sign*lo), pt(x+hi, z0+sign*hi)])
        pipes(paths, .005, mesh)

    fence((-9.7, 2), (1, 0), 19.4, 8, 2.53)
    box((0, 2.03, .098), (19.6, .22, .196), concrete)
    for s in (-1, 1):
        for i in range(4):
            x = s*(1.21 + 2.425*i)
            box((x, 1.914, .09), (1.89, .026, .085), steel)
            box((x, 1.898, .089), (1.73, .008, .028), guide)
        fence((s*9.7, 2), (0, -1), 23, 10, 2.53)
        box((s*9.7, -9.5, .098), (.22, 23, .196), concrete)
        for y in (-4.2, -10.6):
            box((s*8.74, y, .437), (.19, 2.85, .042), steel)
            box((s*8.639, y, .427), (.021, 2.75, .032), accent)
            for i in range(3):
                box((s*(8.66+i*.157), y, .49), (.146, 3, .075), cedar)
            for i in range(2):
                box((s*9.08, y, .72+i*.158), (.064, 3, .147), cedar)
            for dy in (-1.18, 1.18):
                pipes([[(s*8.7, y+dy, 0), (s*8.7, y+dy, .44),
                        (s*9.15, y+dy, .44), (s*9.15, y+dy, .94)],
                       [(s*9.15, y+dy, 0), (s*9.15, y+dy, .44)]], .036, steel)
        for y in (1.54, -13.1):
            x = 7.67*s if y > 0 else 9.4*s
            box((x, y, .14), (.36, .34, .28), concrete)
            box((x, y, .75), (.238, .21, .94), steel)
            box((x, y, 1.16), (.242, .214, .03), guide)
            pipes([[(x, y, 0), (x, y, 6.57)]], .076, steel, 2)
            pipes([[(x, y, 6.03), (x+.61*i, y, 6.6)] for i in (-1, 1)], .028, edge)
            box((x, y, 6.6), (1.41, .145, .11), edge)
            for offset in (-.46, 0, .46):
                turn = 1 if y > 0 else -1
                head = box((x+offset, y, 6.85), (.443, .18, .43), steel)
                head.rotation_euler.x = .55*turn
                for dy in (-.09, .09):
                    lens = box((x+offset, y-turn*(.09+dy*.523), 6.795+dy*.853),
                               (.373, .021, .147), lamp)
                    lens.rotation_euler.x = .55*turn


def create_court():
    steel = paint('Gunmetal', '192638')
    edge = paint('Hardware', '4f6473')
    linen = paint('Net', 'fffae7', .36)
    court()
    basket(steel, edge, linen)
    perimeter(steel, edge, linen)
