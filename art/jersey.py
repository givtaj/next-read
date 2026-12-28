"""Tailored mesh uniforms and original, chamfered athletic lettering."""

from math import cos, sin, sqrt, pi, exp
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import closest_point_on_tri, barycentric_transform
from mathutils.bvhtree import BVHTree
from anatomy import QUADS, smooth, clamp
from ink import printing, WIDTH

# Digit outlines in a 10 x 16 em box, starting at the bottom left.
DIGITS = {
    '1': [(1,0),(9,0),(9,2.4),(6.7,2.4),(6.7,16),(4.1,16),(.9,13.8),(.9,11.1),
          (3.4,12.5),(3.4,2.4),(1,2.4)],
    '2': [(0,0),(10,0),(10,4.2),(7.3,4.2),(7.3,2.6),(3,2.6),(3,4.8),(10,9.3),
          (10,14.4),(8.4,16),(1.6,16),(0,14.4),(0,11.1),(3,11.1),(3,13.4),
          (7,13.4),(7,10.7),(0,6.2)],
    '3': [(0,1.6),(1.6,0),(8.4,0),(10,1.6),(10,7),(8.7,8.2),(10,9.4),
          (10,14.4),(8.4,16),(1.6,16),(0,14.4),(0,11.5),(3,11.5),(3,13.4),
          (7,13.4),(7,9.5),(3.5,9.5),(3.5,6.9),(7,6.9),(7,2.6),(3,2.6),
          (3,5),(0,5)],
    '4': [(5.6,0),(8.6,0),(8.6,3.8),(10,3.8),(10,6.4),(8.6,6.4),(8.6,11.3),
          (5.6,11.3),(5.6,6.4),(3,6.4),(5,16),(2,16),(0,6.3),(0,3.8),(5.6,3.8)],
    '5': [(0,1.6),(1.6,0),(8.4,0),(10,1.6),(10,8.3),(8.4,9.9),(3,9.9),(3,13.4),
          (9.7,13.4),(9.7,16),(0,16),(0,7.3),(7,7.3),(7,2.6),(3,2.6),(3,5),(0,5)],
    '7': [(1.6,0),(5,0),(5,2.7),(10,13.6),(10,16),(0,16),(0,11.5),(2.8,11.5),
          (2.8,13.2),(6.5,13.2),(1.6,3)],
}

# Condensed capitals. A slash separates counters from the outer contour.
LETTERS = {
    'A':'00 29 49 60 40 42 22 20 / 23 43 36',
    'B':'00 09 59 68 65 54 63 61 50 / 22 42 44 24 / 25 45 47 27',
    'C':'01 08 19 59 68 66 46 47 27 22 42 43 63 61 50 10',
    'D':'00 09 49 67 62 40 / 22 42 47 27',
    'E':'00 09 69 67 27 25 55 54 24 22 62 60',
    'F':'00 09 69 67 27 25 55 53 23 20',
    'I':'00 02 22 27 07 09 69 67 47 42 62 60',
    'L':'00 09 29 22 62 60',
    'N':'00 09 29 44 49 69 60 40 25 20',
    'O':'01 08 19 59 68 61 50 10 / 22 42 47 27',
    'R':'00 09 59 68 64 53 60 40 33 23 20 / 25 45 47 27',
    'S':'01 03 23 22 42 44 14 05 08 19 59 68 66 46 47 27 25 55 64 61 50 10',
    'T':'07 09 69 67 47 40 20 27',
    'V':'09 29 33 49 69 40 20',
    'W':'09 19 24 37 44 59 69 50 40 33 20 10',
    'Y':'09 29 36 49 69 44 40 20 24',
}


ROSTER = {7:'COLE',11:'LIN',22:'ELLIS',4:'WYNN',15:'BELL',32:'VALE'}
W, H = 512,768


def outline(points, distance):
    """Expand a counterclockwise contour, intersecting its adjacent edge normals."""
    normals = []
    for a,b in zip(points[-1:] + points, points):
        edge = b-a
        normals.append(Vector((edge.y,-edge.x)).normalized())
    return [point + (a+b)*distance/max(.35,1+a.dot(b))
            for point,a,b in zip(points,normals,normals[1:]+normals[:1])]


def graphics():
    """Print the original crests, wordmarks and numerals in garment UV space."""
    texture = np.zeros((4*H+WIDTH,3*W,4),dtype=np.float32)
    printing(texture[4*H:])

    def paint(points,color):
        poly = np.array(points)*[W/.40,H/.60]+[W/2,-.04*H/.60]
        a,b = np.maximum(0,np.floor(poly.min(0)).astype(int))
        c,d = np.minimum([W,H],np.ceil(poly.max(0)).astype(int))
        y,x = np.ogrid[b:d,a:c]
        filled = np.zeros((d-b,c-a),dtype=bool)
        for (u,v),(s,t) in zip(poly,np.roll(poly,1,axis=0)):
            if v!=t:
                filled ^= ((v>y)!=(t>y)) & (x < (s-u)*(y-v)/(t-v)+u)
        pixels[b:d,a:c,:][filled] = [*(int(color[i:i+2],16)/255 for i in (0,2,4)),1] if color else 0

    def bar(x,y,w,h,color):
        paint([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],color)

    for index,(number,name) in enumerate(ROSTER.items()):
        blue = index<3
        ink = '06142E' if blue else '420C19'
        accent = '5ED9F3' if blue else 'FFBF4D'
        white = 'F7F1DE'
        for front in (0,1):
            row,col = divmod(index,3)
            row += 2*front
            pixels = texture[H*row:H*(row+1),W*col:W*(col+1)]
            crest = ([(-8,-3),(-4,2),(0,5),(5,5),(8,3),(4,3),(2,1),(3,-1),(7,-1),
                      (4,-3),(0,-3),(-2,-1),(-4,-3)] if blue else
                     [(-6,-1),(-5,4),(-3,1),(0,7),(2,2),(5,4),(5,-1),(2,-5),(0,0),(-2,-5)])
            cx,cz = (.095,.526) if front else (0.,.577)
            paint([(cx+.0025*x,cz+.0025*y) for x,y in crest],accent)
            if front:
                # The small park chevrons, a woven jock tag and size markings.
                for dy in (0,.008):
                    paint([(-.112,.531-dy),(-.097,.525-dy),(-.082,.531-dy),
                           (-.091,.531-dy),(-.097,.529-dy),(-.103,.531-dy)],white)
                bar(.062,.156,.066,.032,ink)
                bar(.064,.158,.062,.028,white)
                bar(.066,.16,.036,.024,ink)
                for k in range(7):
                    bar(.105+k*.0026,.168,.0016,.015-(k%2)*.003,ink)
                for k in range(3):
                    bar(.071,.164+k*.007,.025-k*.003,.002,accent if k==2 else white)
            text = ('TIDE' if blue else 'FLARE') if front else name
            width = min(.254,len(text)*(.059 if front else .044))
            for idx,letter in enumerate(text):
                def glyph(x,y):
                    u = width*((idx+.09+x*.82/6)/len(text)-.5)
                    top = (.505 if front else .548) - (.024 if front else .018)*(2*u/width)**2
                    return Vector((u+(y-4.5)*(.0009 if front else 0),top-(9-y)*(.006 if front else .005)))
                loops = [[glyph(int(p[0]),int(p[1]))for p in path.split()]
                         for path in LETTERS[letter].split('/')]
                if front:
                    paint([v+Vector((.002,-.003)) for v in loops[0]],ink)
                    for counter in loops[1:]:
                        paint([v+Vector((.002,-.003)) for v in counter],None)
                paint(loops[0],white if not front else accent)
                for counter in loops[1:]:
                    paint(counter,None)
            digits = str(number)
            width = (.128 if len(digits)==1 else .091) * (1 if front else 1.075)
            for i,digit in enumerate(digits):
                offset = (i-(len(digits)-1)/2)*(width+.022)
                points = [Vector((offset+(x/10-.5)*width,(.236 if front else .209)+y*(.0107 if front else .0156)))
                          for x,y in DIGITS[digit]]
                for distance,tint in [(.008,ink),(.0055,accent),(.0037,ink),(0,white)]:
                    paint(outline(points,distance),tint)
    image = bpy.data.images.new('Uniform transfers',W*3,H*4+WIDTH,alpha=True)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(texture.ravel())
    image.filepath_raw = str(Path(__file__).resolve().parents[1]/'public/lettering.png')
    image.file_format = 'PNG'
    image.save()


def uniform(m, number, dark, accent):
    """Two panels fitted over the chest, with a bound neck and open armholes."""
    idx = list(ROSTER).index(number)
    row,col = divmod(idx,3)
    blue = idx<3
    ink = '071832' if blue else '480F22'
    main = '154BAF' if blue else 'BD182D'
    shoulder = '113B86' if blue else '9A1428'
    trim = '32ACD0' if blue else 'E76832'
    tree = BVHTree.FromPolygons(m.vertices,QUADS)
    def skin_weights(point):
        # Match the underlying triangle exactly where the fabric hugs the
        # collarbone. An independent shoulder blend lets the skin pass through
        # the strap during an overhead reach or when crossing the body.
        _, _, index, _ = tree.find_nearest(point)
        a,b,c,d = QUADS[index]
        def distance(face):
            return (point-closest_point_on_tri(point,*(m.vertices[i] for i in face))).length
        face = min(((a,b,c),(a,c,d)),key=distance)
        tri = [m.vertices[i] for i in face]
        uvw = barycentric_transform(closest_point_on_tri(point,*tri),*tri,
                                    Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1)))
        result = {}
        for i,k in zip(face,uvw):
            for joint,w in m.weights[i].items():
                result[joint] = result.get(joint,0.)+max(0,k)*w
        return result
    # Front and back share exact positions at the waist, sides and shoulder seam.
    n = 56
    z_values = [.061,.072,.077,.081,.099,.107,.116,.127,.135,.145,.154,.166,.178,.192,
                .203,.216,.233,.248,.264,.284,.306,.329,.352,.372,.38,.394,.409,.426,.445,
                .461,.477,.494,.508,.524,.536,.547,.556,.565,.574,.588,.599,.607,.614,.62]
    sections = [
        # level, rib width, depth, offset, angular extent, fold amplitude
        (.06,.176,.136,-.009,1.571,.000),
        (.106,.174,.133,-.008,1.571,.001),
        (.123,.185,.139,-.010,1.571,.006),
        (.149,.188,.136,-.008,1.571,.009),
        (.177,.186,.134,-.008,1.571,.008),
        (.218,.181,.13,-.006,1.571,.006),
        (.267,.181,.132,-.003,1.571,.005),
        (.32,.191,.135,-.001,1.571,.005),
        (.38,.208,.141, .004,1.571,.004),
        (.409,.216,.143,.005,1.14,.003),
        (.461,.224,.141,.003,.86,.002),
        (.494,.215,.132,0,.79,.002),
        (.536,.201,.119,-.006,.81,.002),
        (.56,.184,.104,-.01,.91,.002),
        (.588,.163,.090,-.009,1.16,.001),
        (.62,.155,.078,-.01,1.571,.001)]
    def shape(z):
        for a,b in zip(sections,sections[1:]):
            if z<=b[0]:
                t = (z-a[0])/(b[0]-a[0])
                return [u+t*(v-u) for u,v in zip(a[1:],b[1:])]

    def panel(u,z,side):
        w,d,y0,span,r = shape(z)
        a = span*u
        x = w*sin(a)
        y = y0+side*d*max(0.,cos(a))**.81
        # The last few rows span the collarbone and meet at the shoulder.
        f = smooth(.493,.62,z)
        pu = abs(u)
        outer = smooth(.46,.59,pu)
        x += (.152*u-x)*f
        hollow = max(0.,1-(pu/.54)**2)
        y += (side*.076*sqrt(hollow)-.006-y)*f
        neck = .076*(1-min(1,pu/.54))**.7 if side>0 else .014*hollow
        level = z-f*neck-(.018*outer*pu if z>.493 else 0)*f
        # Shallow stress folds radiate from the underarms. Deeper compression
        # folds bunch asymmetrically above the elastic waistband.
        angle = pi/2-a if side>0 else a-pi/2
        phase = number*.696
        bunch = exp(-((level-.154)/.061)**2)
        crease = (.67*cos(9*angle+z*16+phase)+.61*sin(14*angle-z*22)+.39*sin(23*angle+z*19))
        fold = r*(crease*(.42+.54*pu) + .64*sin(134*z-5*angle+phase)*bunch)
        fold += .0048*sin(z*80+pu*8+phase)*pu**1.7*exp(-((level-.326)/.092)**2)
        fold += .0017*sin(57*z-6*a+phase)*(1-f)
        level += .007*sin(4*angle+z*28+phase)*bunch
        point = Vector((x+fold*sin(a),y+side*fold*cos(a),level))
        # Shoulder vertices follow the sculpted clavicle instead of capping it.
        blend = smooth(.389,.531,z)
        if blend:
            straight = smooth(.095,.046,abs(point.x))
            ray = (point-Vector((x*.69,-.009,.356))).normalized()
            ray = ray.lerp(Vector((0,side,0)),straight).normalized()
            near, normal, _, _ = tree.ray_cast(point+ray*.116,-ray,.232)
            if near is not None and (near-point).length<.087:
                # Leave some room over the chest. Let the straps wrap the
                # shoulders and meet at the same seam from front and back.
                clear = .0077+.0022*(1-f)+.0016*outer
                fitted = near+ray*clear/max(.51,abs(normal.dot(ray)))
                if f>.11 or (fitted-point).dot(ray)>0:
                    point = point.lerp(fitted,blend)
        return point

    def colour(i,j):
        k = min(j,n-1-j)
        if i<=4:
            return 'knit:'+(accent if i==2 else dark)
        if i>=40:
            return 'knit:'+(ink,accent,dark,ink)[i-40]
        if k<2 and i>=24:
            return 'knit:'+(ink if k==0 else accent)
        if k==2 and i>=24:
            return 'knit:'+dark
        if k<5 and i<24:
            return 'kit:'+(dark if k in (0,1,2) else accent if k==3 else trim)
        return 'jersey:'+(shoulder if k<6 else main)

    def coord(p):
        return ((col+clamp(.5-p.x*side/.40,.012,.988))/3,
                (row+(2 if side>0 else 0)+clamp((p.z-.04)/.60,.012,.988))*H/(H*4+WIDTH))
    for side in (-1,1):
        for i,z in enumerate(z_values):
            for k in range(n+1):
                u = k*2/n-1
                p = panel(u,z,side)
                a = len(m.vertices)
                m.vertices.append(p)
                hip = 1-smooth(.10,.29,z)
                collar = smooth(.355,.483,z)
                weights = {m.parts['pelvis']:hip, m.parts['body']:1-hip-collar}
                if collar:
                    for joint,value in skin_weights(p).items():
                        weights[joint] = weights.get(joint,0.)+collar*value
                m.weights[a] = {joint:v for joint,v in weights.items() if v>.0001}
                if i and k:
                    face = (a-n-2,a-n-1,a,a-1)[::-side]
                    m.face(face,colour(i,k-1),True,[coord(m.vertices[j]) for j in face])
