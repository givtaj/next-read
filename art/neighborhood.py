"""Original coastal street and bay skyline for the Next Read court."""
from math import cos, sin, tau
from random import Random

import bpy
from mathutils import Vector


def create_neighborhood():
    """Build the static scenery as a single mesh with a shared palette."""
    rng = Random(32)
    verts, faces, indices, palette = [], [], [], {}

    def paint(name, rgb, glow=0, roughness=.64):
        def linear(c):
            v = c / 255
            return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4

        rgba = tuple(linear(c) for c in bytes.fromhex(rgb)) + (1,)
        mat = bpy.data.materials.new("Bay / " + name)
        mat.diffuse_color = rgba
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = rgba
        shader.inputs['Roughness'].default_value = roughness
        if glow:
            shader.inputs['Emission Color'].default_value = rgba
            shader.inputs['Emission Strength'].default_value = glow
            mat['glow'] = glow
        palette[mat] = len(palette)
        return palette[mat]

    def face(color, *pts):
        faces.append(tuple(range(len(verts), len(verts) + len(pts))))
        verts.extend(pts)
        indices.append(color)

    def connect(color, a, b):
        """Join matching rings, ordered counterclockwise looking down from b."""
        for i in range(len(a)):
            face(color, a[i - 1], a[i], b[i], b[i - 1])

    def box(color, x, y, z, w, d, h):
        # x and y locate the center of the base. z is its elevation.
        start = len(verts)
        for level in (z, z + h):
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                verts.append((x + w * i / 2, y + d * j / 2, level))
        for quad in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5),
                     (2, 3, 7, 6), (3, 0, 4, 7)):
            faces.append(tuple(start + i for i in quad))
            indices.append(color)

    def rod(color, p, q, radius, sides=6):
        p, q = Vector(p), Vector(q)
        axis = (q - p).normalized()
        u = axis.orthogonal().normalized() * radius
        v = axis.cross(u)
        ring = [u * cos(tau * i / sides) + v * sin(tau * i / sides) for i in range(sides)]
        a, b = [p + e for e in ring], [q + e for e in ring]
        connect(color, a, b)
        face(color, *reversed(a))
        face(color, *b)

    cream = paint("Stucco", "C4ABAD")
    salmon = paint("Terracotta", "A45865")
    turquoise = paint("Seafoam", "267E89")
    white = paint("Ivory", "BFD4E7")
    pink = paint("Hibiscus", "8A174F")
    gold = paint("Marigold", "E79834")
    metal = paint("Powder coat", "171F32")
    silver = paint("Chrome", "8399A9", roughness=.22)
    glass = paint("Tinted glass", "0F1D35", roughness=.18)
    neon = paint("Azalea neon", "FF1777", 4.7)
    ice = paint("Blue neon", "20E5FF", 3.9)
    violet = paint("Lavender neon", "9965FF", 3)
    lights = paint("Bulbs", "FFC388", 4.5)
    pearl = paint("Lettering", "FF9FD3", 5.2)
    window = paint("Apartment lights", "FFB170", 1.65)
    lobby = paint("Lobby", "FF9970", .48)
    pavement = paint("Concrete", "48435C")
    asphalt = paint("Asphalt", "1D2436", roughness=.32)
    water = paint("Bay", "132C47", roughness=.17)
    reflections = [paint("Harbor pink", "FD347F", .89), paint("Harbor blue", "1DCEFA", .8),
                   paint("Harbor gold", "FFB972", .69), paint("Harbor violet", "AA78F3", .64)]
    # Broken strips of reflected light on the bay.
    box(water, 0, 64, -.87, 390, 105, .1)
    for i in range(-27, 21):
        color = rng.choice(reflections)
        x = i * 1.65
        for _ in range(22):
            y = rng.uniform(15, 54)
            u = x * (y+12)/66 + rng.gauss(0, .51)
            w = rng.uniform(.03, .4)
            face(color, (u-w,y,-.747), (u+w,y,-.747), (u+w,y+.17,-.747), (u-w,y+.17,-.747))
    box(asphalt, 0, 7.7, -.42, 170, 8.6, .3)
    box(asphalt, 0, -9, -.81, 170, 46, .22)
    box(pavement, 0, 3.53, -.44, 170, 1.64, .44)
    box(pavement, 0, 13.35, -.8, 170, 4.2, .8)
    for y in (4.28, 11.32):
        box(cream, 0, y, -.12, 168, .17, .14)
    for i in range(-13, 14):
        box(cream, i * 4, 7.8, -.119, 2.2, .11, .006)
    for s in (-1, 1):
        box(asphalt, s * 15, -12, -.42, 7.5, 33, .3)
        box(pavement, s * 11.44, -12, -.44, 1.45, 33, .44)
        box(pavement, s * 19.5, -12, -.44, 2.95, 33, .44)
        for i in range(6):
            box(cream, s * 15, 2 - i * 4, -.119, .11, 2.2, .006)
            box(white, s * (12.7 + .9 * i), 2, -.119, .38, 2.8, .006)
    box(cream, -9, 15, 0, 31, .45, .4)
    for x in range(-24, 7, 2):
        box(metal, x, 15, .4, .06, .06, .58)
        box(lights, x, 15, .99, .12, .12, .09)
    box(metal, -9, 15, .96, 31, .06, .065)

    # A sweeping causeway across the bay. The cables fan from a split pylon.
    box(metal, -25, 30, 2.48, 62, 3.2, .54)
    box(ice, -25, 28.36, 2.77, 62, .05, .052)
    for x in range(-55, 6, 6):
        box(metal, x, 30, -.8, .83, 2.3, 3.33)
        box(window, x, 28.29, 3.14, .21, .19, .12)
    for x in (-37, -14):
        for s in (-1, 1):
            a, b = (x, 30+1.6*s, 2.97), (x, 30+.21*s, 11)
            rod(silver, a, b, .2)
            rod(violet, (x-.17, a[1], 3), (x-.17, b[1], 11), .053)
            for i in range(7):
                rod(white, (x, 29.72, 10.77-i*.54),
                    (x+s*(10.3-i*1.35), 28.5, 2.97), .028, 4)
        box(neon, x, 30, 11, .26, .26, .25)

    # Glass curtain walls. Geometry is limited to panes facing the court.
    # Lit suites vary in color and occupancy from floor to floor.
    towers = [paint("Violet", "27213B"), paint("Blue", "132B45"),
              paint("Haze", "25334B"), paint("Dusk", "302032")]
    skyline_glass = paint("Skyline glass", "0A1528")
    office = paint("Office", "B1D7FF", 1.5)
    night_shift = paint("Shaded office", "4D80BF", .46)
    peach = paint("Reflected sky", "F27387", .45)
    residents = (window, office, office, night_shift, lobby, peach)
    outline = (ice, neon, violet, window)

    def tower(x, y, width, floors, style):
        height, depth = floors * 2.45, width * .88
        wall = rng.choice(towers)
        box(wall, x, y, -1, width, depth, height + 1)
        front = y - depth * .5
        hi = outline[style]
        # Distinct stepped crowns, fins, light wells and radio beacons.
        box(wall, x, y, height, width * .68, depth * .72, 1.65)
        if style == 0:
            for i in range(3):
                w = width * (.72 - i*.18)
                box(wall, x, y, height + 1.6*i, w, w*.85, 1.69)
                box(hi, x, y, height + 1.6*i + 1.44, w+.05, w*.85+.05, .14)
            box(silver, x, y, height + 4, .14, .14, 5)
            box(neon, x, y, height + 9, .19, .19, .31)
        elif style == 1:
            for i in range(3):
                box(wall, x + width*(.33 + .07*i), y, height, .41, depth, 5-i)
                box(hi, x + width*(.33 + .07*i), front-.11, 0, .1, .1, height+5-i)
        elif style == 2:
            for i in (-1, 1):
                box(metal, x+i*width*.47, y, 0, .6, depth+.66, height+2.25)
                box(hi, x+i*width*.47, front-.35, height*.58, .12, .09, height*.42+2.25)
            box(hi, x, y, height+.82, width, depth, .13)
        for floor in range(floors):
            z = floor * 2.45 + .46
            if style == 3 and floor % 6 == 5:
                box(hi, x, y, z-.29, width+.12, depth+.12, .09)
            occupancy = rng.uniform(.13, .57)
            for side in (False, True):
                direction = -1 if x > 0 else 1
                def stripe(color, u, v, w, h):
                    if not side:
                        face(color, *((x + a, front - v, b)
                                      for a, b in ((u, z), (u + w, z), (u + w, z + h), (u, z + h))))
                    else:
                        face(color, *((x + direction * (width * .5 + v), y + direction * a, b)
                                      for a, b in ((u, z), (u + w, z), (u + w, z + h), (u, z + h))))
                span = (depth if side else width) * .9
                stripe(skyline_glass, -span / 2, .035, span, 1.8)
                columns = int(span * 1.32)
                pitch = span / columns
                tint = rng.choice(residents)
                for col in range(columns):
                    if rng.random() < occupancy:
                        light = tint if rng.random() < .72 else rng.choice(residents)
                        u = col*pitch - span*.5
                        stripe(light, u, .082, pitch*.73, rng.uniform(.55, 1.5))
                        if floor < 10:
                            stripe(skyline_glass, u - .033, .096, .095, 1.8)

    for i in range(-13, 14):
        tower(i*12.7, rng.uniform(97, 113), rng.uniform(9, 15),
              rng.randint(8, 24) if abs(i) >= 2 else rng.randint(4, 8), i%4)
    box(towers[1], 0, 73, -.85, 250, 32, 1.1)
    for i in range(-19, 20):
        x = i * 4.5
        h = 2.4 + (i * 13 % 4) * .54
        box(towers[(i * 7) % 4], x, 60, .25, 4.4, 3.8, h)
        box(ice if i % 3 == 0 else peach, x, 58, h, 4.5, .28, .09)
        for j in range(3):
            box(window if (i * 6 + j) % 7 < 2 else skyline_glass, x + (j - 1) * 1.36,
                58.04, .82, 1.11, .13, 1.36)
    for data in [(-77, 67, 14, 11, 0), (-51, 74, 11, 19, 1), (-37, 69, 13, 7, 3),
                 (-25, 69, 8, 13, 2), (-15, 74, 7, 5, 3), (8, 65, 8, 6, 1),
                 (16, 68, 9, 15, 0), (27, 74, 10, 12, 2), (36, 63, 8, 9, 1),
                 (49, 64, 15, 7, 2), (67, 57, 14, 17, 1), (85, 67, 16, 9, 0)]:
        tower(*data)

    # Motel frontage with deep eaves, ribbed penthouse, blade sign and balconies.
    def hotel(x, y, n, accent):
        h = n * 3.05 + .25
        box(accent, x, y + 5, -.8, 12.2, 10, h + .8)
        box(cream, x, y + 4, h, 5, 6, 1.2)
        for i in range(3):
            box(cream, x, y + 4, h + .28 * i, 12.6, 9, .14)
        for floor in range(n):
            z = floor * 3.05
            box(white, x, y + 3.9, z, 12.56, 10.1, .19)
            for i in range(5):
                cx = x + (i - 2) * 2.38
                box(metal, cx, y, z + .3, 2.1, .18, 2.38)
                interior = rng.choice([lobby, glass, glass, night_shift, lobby, glass]) if floor else lobby
                box(interior, cx, y - .1, z + .42, 1.88, .04, 2.15)
                box(metal, cx, y - .15, z + 2.1, 1.93, .073, .08)
                for i in range(3 if floor else 1):
                    box(cream, cx, y-.158, z+2.18+.115*i, 1.92, .112, .039)
                box(lights, cx, y - .59, z + 2.95, .38, .36, .053)
                for sign in (-1, 1):
                    box(cream, cx+sign*.82, y-.135, z+.44, .23, .046, 2.09)
                    box(silver, cx+sign*.68, y-.17, z+.44, .042, .08, 2.08)
                if floor == 0:
                    box(ice, cx-1.19, y-1, .18, .046, .05, 2.58)
                box(cream, cx, y - .14, z + .42, .07, .08, 2.15)
                if floor == 0:
                    box(white, cx - 1.19, y - .48, .1, .22, 1, 3)
            if floor:
                for i in range(-10, 11):
                    box(white, x + i * .6, y - 1, z + .15, .035, .045, 1)
                box(white, x, y - 1, z + 1.1, 12.04, .08, .08)
            for s in (-1, 1):
                box(glass, x + s * 6.11, y + 5, z + .65, .04, 8.5, 1.67)
                for i in range(5):
                    box(cream, x + s * 6.12, y + 1.6 + i * 1.7, z + .65, .1, .19, 1.7)
            box(ice if floor == 1 else neon, x, y - 1.16, z + .04, 12.5, .04, .064)
            for sign in (-1, 1):
                box(ice, x + sign*6.28, y + 3.9, z + .04, .046, 10, .064)
        # Three horizontal light strips above the top balcony.
        for i in range(3):
            box(neon, x, y - .55, h + .29 * i, 12.6, .14, .055)
        # A long porte-cochère shelters the recessed doors and the taxi stand.
        box(metal, x, y-1.6, 2.72, 6.1, 2.72, .28)
        box(ice, x, y-2.968, 2.91, 6.12, .05, .035)
        for s in (-1, 1):
            box(silver, x+s*2.83, y-2.8, 0, .13, .13, 2.74)
            box(neon, x+s*2.83, y-2.873, .16, .046, .025, 2.41)
        for i in range(-5, 6):
            box(lights, x+i*.53, y-2.84, 2.66, .089, .089, .089)

    hotel(11.9, 15.9, 3, turquoise)
    hotel(25.3, 16.4, 5, salmon)
    hotel(-39, 16, 3, pink)
    hotel(-52.1, 16, 4, turquoise)
    for s in (-1, 1):
        for i in range(3):
            tower(s * rng.uniform(29, 34), 5 - 14 * i, 13, rng.randint(3, 8), i)
    # Original single-stroke neon lettering on the hotel marquee.
    box(pink, 7.25, 14.28, 2.7, 1.51, .84, 6.72)
    for x in (6.59, 7.91):
        box(neon, x, 13.82, 2.74, .065, .065, 6.64)
    letters = [
        [[(0, 1), (.5, 0), (1, 1)]],
        [[(.1, 1), (.9, 1)], [(.5, 1), (.5, 0)], [(.1, 0), (.9, 0)]],
        [[(1, .98), (.14, .98), (0, .82), (0, .64), (.17, .5),
          (.82, .5), (1, .35), (1, .14), (.84, 0), (.02, 0)]],
        [[(0, 1), (1, 1)], [(.5, 1), (.5, 0)]],
        [[(0, 0), (.5, 1), (1, 0)], [(.18, .35), (.82, .35)]],
    ]
    for row, lines in enumerate(letters):
        for line in lines:
            pts = [(6.84 + x * .82, 13.79, 8.09 - row * 1.22 + z * .92) for x, z in line]
            for a, b in zip(pts, pts[1:]):
                rod(pearl, a, b, .046)

    # Two-tone coupes with chamfered bodywork, inset windows and whitewalls.
    tire = paint("Tires", "201D2A")
    def coupe(x, y, color, direction):
        def part(mat, dx, dy, z, w, d, h):
            box(mat, x + dx * direction, y + dy, z, w, d, h)

        def ring(z, front, rear, w):
            pts = [(rear + .12, -w), (front - .12, -w), (front, -w + .14),
                   (front, w - .14), (front - .12, w), (rear + .12, w),
                   (rear, w - .14), (rear, -w + .14)]
            return [(x + a * direction, y + b * direction, z) for a, b in pts]

        rings = [ring(.08, 2.26, -2.29, .84), ring(.5, 2.43, -2.36, .96),
                 ring(.72, 2.32, -2.28, .9), ring(.74, 1.22, -1.78, .82),
                 ring(1.23, .42, -1.09, .69), ring(1.28, .4, -1.08, .68)]
        for a, b, mat in zip(rings, rings[1:], [color, color, color, glass, cream]):
            connect(mat, a, b)
        face(cream, *rings[-1])
        part(metal, 2.42, 0, .36, .04, 1.61, .24)
        part(metal, 0, 0, -.111, 4.5, 1.76, .025)
        part(white, -2.37, 0, .465, .034, .5, .15)
        for s in (-1, 1):
            part(silver, 2.343 * s, 0, .19, .23, 1.85, .105)
            part(silver, 0, s * .948, .43, 4.56, .05, .038)
            part(ice, 2.446, s * .585, .421, .048, .36, .144)
            part(neon, -2.356, s * .585, .41, .05, .38, .146)
            part(color, .84, s * .963, .761, .146, .17, .094)
            part(silver, -.37, s*.928, .613, .21, .044, .044)
            part(metal, .04, s*.95, .47, .024, .044, .49)
            part(reflections[0 if direction < 0 else 1], 0, s*.905, .116, 2.33, .054, .031)
            for dx, top in ((1.205, .42), (-1.79, -1.08)):
                rod(color, (x+dx*direction, y+s*.72, .74),
                    (x+top*direction, y+s*.59, 1.24), .051)
            rod(silver, (x, y + s * .825, .74), (x, y + s * .696, 1.24), .035)
            for dx in (-1.52, 1.5):
                for mat, r, depth in ((tire, .363, .998), (cream, .231, 1.01),
                                      (metal, .19, 1.025), (silver, .127, 1.038)):
                    rod(mat, (x + dx, y + s * .84, .242), (x + dx, y + s * depth, .242), r, 12)
                for spoke in range(5):
                    angle = tau*spoke/5
                    rod(silver, (x+dx, y+s*1.04, .242),
                        (x+dx+.205*cos(angle), y+s*1.04, .242+.205*sin(angle)), .022, 4)

    coupe(-5.4, 5.57, turquoise, 1)
    coupe(5.36, 9.95, pink, -1)
    coupe(18.9, 6.1, gold, -1)
    coupe(-22.8, 9.95, salmon, 1)

    for x in (-17.7, -4.7, 14.3, 24.7):
        y = 11.82
        rod(metal, (x, y, 0), (x, y, 5.49), .087)
        rod(metal, (x, y, 4.9), (x, y - 1.1, 5.78), .05)
        rod(metal, (x, y, 5.43), (x, y - 1.4, 5.81), .065)
        box(metal, x, y - 1.49, 5.76, .46, .96, .14)
        box(lights, x, y - 1.49, 5.69, .41, .91, .08)

    # The fronds follow curved spines. Notches and downturned leaflets give
    # each crown a distinct silhouette even when backlit.
    bark = [paint("Bark", "573B3E"), paint("Bark tips", "856052")]
    leaves = [paint("Pine", "1A4544"), paint("Jade", "387260"),
              paint("Palm", "62814F"), paint("Shade", "203A45")]

    def palm(x, y, height, lean, detailed):
        rings = 23 if detailed else 12
        last = None
        for j in range(rings + 1):
            t = j / rings
            center = Vector((x + lean * t * t, y + .42 * t, t * height))
            radius = .123 + .18 * (1 - t) ** 6 + .062 * t ** 13
            ring = [center + Vector((cos(i * tau / 7), sin(i * tau / 7), 0)) * radius for i in range(7)]
            if last:
                connect(bark[1 if j % 4 == 1 else 0], last, ring)
            last = ring
        for k in range(15 if detailed else 11):
            angle = 2.4 * k + x + rng.uniform(-.14, .14)
            forward = Vector((cos(angle), sin(angle), 0))
            across = Vector((-sin(angle), cos(angle), 0))
            up = Vector((0, 0, 1))
            length = rng.uniform(2.24, 3.44) * (.79 if k < 4 else 1)
            lift = rng.uniform(2.4, 3.4) - k * .295
            droop = rng.uniform(1.2, 1.72)
            tint = rng.choice(leaves)
            segments = 14 if detailed else 6
            def stem(t):
                return center + forward * length * t + up * (lift * t - droop * t * t)

            for i in range(segments):
                a, b = i / segments, (i + 1) / segments
                for sign in (-1, 1):
                    width = .04 + rng.uniform(.32, .53) * sin(tau * .5 * a) ** .65
                    tip = stem(b) + (across * sign - .78 * up + .65 * forward) * width
                    fold = stem(a) + (across * sign - .21 * up + .35 * forward) * width * .7
                    blade = [stem(a), stem(b), tip, fold]
                    face(tint, *(blade if sign > 0 else blade[::-1]))

    for p in [(-6.07, 3.49, 7.32, .49), (8.98, 3.63, 8.13, -.09),
              (-10.87, 12.41, 9.76, -.87), (4.76, 12.18, 6.78, -.71),
              (-17.36, 13.13, 6.68, -.88), (18.7, 12.62, 10.57, .81)]:
        palm(*p, True)
    for x in (-35, -27, -22, -13.1, 11.8, 22.1, 28.7, 35.2):
        palm(x, 12.58, rng.uniform(6, 12), rng.uniform(-1.3, 1.3), False)
    for s in (-1, 1):
        for i in range(3):
            palm(19.2 * s, 2.4 - i * 8, rng.uniform(6.7, 11.6), -.78 * s, False)

    # Planting strips run between the concrete fence footings and the sidewalks.
    box(leaves[0], 0, 2.44, -.29, 21.6, .6, .25)
    for s in (-1, 1):
        box(leaves[0], s * 10.29, -11, -.29, .95, 26.4, .25)
    for i in range(144):
        if i < 48:
            p = Vector((i * .43 - 10.2, 2.46, -.05))
        else:
            p = Vector((10.3 if i % 2 else -10.3, 2.27 - (i - 48) // 2 * .51, -.05))
        for j in range(11):
            angle = j * 2.4
            side = Vector((-sin(angle), cos(angle), 0)) * .066
            v = Vector((cos(angle), sin(angle), 0)) * rng.uniform(.12, .36)
            tip = p + v + Vector((0, 0, rng.uniform(.31, .68)))
            middle = p.lerp(tip, .47) - v * .18
            face(rng.choice(leaves), p, middle + side, tip, middle - side)

    mesh = bpy.data.meshes.new("Vista Beach")
    mesh.from_pydata(verts, [], faces)
    for mat in palette:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set('material_index', indices)
    mesh.update()
    scenery = bpy.data.objects.new("Vista Beach", mesh)
    bpy.context.collection.objects.link(scenery)
    return scenery
