"""Scalp-fitting haircuts, headwear, eyebrows and facial hair for the roster."""

from math import cos, sin, sqrt, pi, tau
from random import Random
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

from anatomy import clamp, smooth, tint, QUADS
from players import X, Y, Z, WHITE


def lock(m, points, radii, color, sides=5):
    """Sweep a strand along a transported frame so a curl never flips over."""
    axis = (points[1]-points[0]).normalized()
    x = (X if abs(axis.x)<.85 else Y).cross(axis).normalized()
    rings = []
    for i,p in enumerate(points):
        tangent = (points[min(len(points)-1,i+1)]-points[max(0,i-1)]).normalized()
        y = tangent.cross(x).normalized()
        x = y.cross(tangent)
        rings.append([p+radii[i]*(cos(k*tau/sides)*x+sin(k*tau/sides)*y) for k in range(sides)])
    m.loft(rings,color,caps=False)


def groom(m,j,hair,cut,band):
    m.current = m.parts['head']
    random = Random(370+m.number)
    rand, pick = random.uniform, random.choice
    tree = BVHTree.FromPolygons(m.vertices,QUADS)
    eye = j['eyeR']
    m.dimensions['eyeOrigin'] = [round(c,6) for c in eye]
    root = V((0,.026,eye.z+.007))
    def cast(center, axis):
        point = tree.ray_cast(center+axis*.225,-axis,.275)[0]
        if point is None:
            raise ValueError(f'No scalp intersection on #{m.number} for {center}, {axis}')
        return point
    def level(a,z):
        axis = V((-sin(a),cos(a),0))
        return cast(V((0,root.y,z)),axis)
    def face(x,z):
        return cast(V((x,root.y,z)),Y)
    def scalp(a,t):
        # t=0 follows the temple, t=1 is the crown.
        front = smooth(.16,.76,cos(a))
        back = smooth(.03,-.84,cos(a))
        contour = .004+.041*front-.071*back
        if cut in ('curls','braids'):
            contour += .009
        if cut in ('crop','twists','bun'):
            contour += .011
        temple = max(0.,1-abs(cos(a)-.582)*3.42)
        contour += temple**1.3*(.008 if band else .016)
        contour += .0028*sin(5*a+.7)+.0015*sin(11*a+.54)
        if cut=='bun':
            contour -= .006*front*(1-.46*cos(4*a))
        phi = (1-t)*(pi/2-contour*8.6)
        axis = V((-sin(a)*sin(phi),cos(a)*sin(phi),cos(phi)))
        p = cast(root,axis)
        return p,axis
    def shade(k):
        return 'hair:'+tint(hair,(k,k,k))
    shades = [shade(c) for c in (.51,.6,.62,.75,.9,1,1.08)]
    heights = {'curls':.032,'bun':.01,'twists':.023,'crop':.017,'braids':.007,'beard':.004}
    height = heights[cut]
    def band_level(a):
        return eye.z+.03+.013*cos(a)+.002*sin(3*a)
    def flatten(a,p):
        return .057+.943*smooth(.012,.036,p.z-band_level(a)) if band else 1.
    def puff(a,t):
        volume = (.38+.62*smooth(.0,.48,t)) if cut=='curls' else (.13+.87*t)
        if cut=='crop':
            volume += .69*max(cos(a+.24),0)*sin(2.5*t)
        return height*volume
    if cut!='beard':
        rings = []
        curls = cut=='curls'
        rows,cols = (39,112) if curls else (27,112) if cut=='bun' else (21,80)
        for i in range(rows):
            t = (i/(rows-1))**1.15
            ring = []
            for k in range(cols):
                a = tau*k/cols
                p,n = scalp(a,t)
                d = puff(a,t)*smooth(-.005,.22,t)
                # A continuous rippled surface beneath the curls fills the spaces
                # between tufts and keeps their silhouette soft at game distances.
                d += (rand(-.004,.0038) if curls else rand(-.00055,.00055))*smooth(1,.92,t)
                root_depth = .00135*smooth(.12,0,t) if not curls else 0
                ring.append(p+n*(d*flatten(a,p)-root_depth if i else -.0018))
            rings.append(ring)
        m.loft(rings,shade(.53),caps=False)
    if cut=='curls':
        for i in range(650):
            a = i*2.39996323
            t = .058+.92*(1-sqrt(rand(.0,1.)))
            p,n = scalp(a,t)
            if p.z<band_level(a)+.018:
                continue
            side = V((cos(a),sin(a),0))
            up = n.cross(side)
            d = puff(a,t)*smooth(-.005,.22,t)
            radius, phase = rand(.002,.0066),rand(0,tau)
            points = []
            for k in range(6):
                u = k/5
                turn = phase+u*5.7
                lift = d*flatten(a,p)-.002+.008*sin(u*pi)
                points.append(p+n*lift + radius*(side*cos(turn)+up*sin(turn)))
            thickness = rand(.22,1.)
            lock(m,points,[thickness*r for r in (.002,.003,.0034,.0032,.0027,.001)],pick(shades),4)
    if cut=='crop':
        for i in range(340):
            a = rand(0,tau)
            start = rand(.027,.59)**1.17
            end = min(.995,start+rand(.19,.59))
            points = []
            for k in range(6):
                v = k/5
                angle = a-(.44+.27*cos(a))*v
                t = start+(end-start)*v
                p,n = scalp(angle,t)
                points.append(p+n*(puff(angle,t)+.0055*sin(v*pi)-.002)+X*.009*v)
            lock(m,points,[.001,.0035,.0044,.0039,.002,.0003],pick(shades),4)
    if cut=='bun':
        top = cast(root,Z)
        knot = top+V((.003,-.077,.002))
        m.oval(knot,(.049,.043,.043),shade(.68),14,10)
        for i in range(36):
            a = i*2.4
            r = rand(.028,.046)
            points = [knot+V((cos(t)*r,sin(t)*r,cos(a)*.021+sin(t*2+a)*.013))
                      for t in (tau*k/11+a for k in range(12))]
            lock(m,points,[rand(.004,.008)]*12,pick(shades))
        for i in range(225):
            a = i*tau/225+rand(-.014,.014)
            points = []
            offset = rand(-.022,.061)
            for k in range(10):
                u = k/9
                p,n = scalp(a+.24*u,offset+u*.87)
                thickness = (puff(a,u)+.0013)*smooth(-.026,.146,offset+u)
                points.append((p+n*thickness).lerp(knot,u**4))
            lock(m,points,[.00009,.00066,.0012,.0015,.002,.0023,.003,.004,.004,.002],pick(shades),4)
    if cut=='twists':
        # A high tie gathers the locks before they fall behind the ears.
        knot = root + V((0,-.091,.098))
        m.oval(knot,(.037,.034,.03),shade(.65),14,9)
        for i in range(64):
            a = tau*i/64
            start = rand(.012,.43)
            size = rand(.64,1.12)
            points = []
            for k in range(10):
                u = k/9
                p,n = scalp(a,start+(1-start)*u)
                p += n*(puff(a,u)+.004*size+.003*sin(u*13.+i))
                points.append(p.lerp(knot,u**3)+X*(sin(a)*u*.019))
            lock(m,points,[.0065*size]*10,pick(shades),6)
        for i in range(32):
            a = i*2.41
            out = V((sin(a),-.77,cos(a)*.5))
            length = rand(.08,.174)
            radius = rand(.0049,.008)
            points = []
            for k in range(11):
                u = k/10
                points.append(knot+out*(.01+.08*sin(u*1.72))+
                              Z*(.028*sin(u*3.2)-length*u*u)+X*.003*sin(14*u+i))
            lock(m,points,[radius*rand(.88,1.14) for _ in range(10)]+[.003],pick(shades),6)
    if cut=='braids':
        for i in range(-5,6):
            a = i*.208
            points = []
            for k in range(37):
                angle = .417+k*(pi-.12)/36
                n = V((sin(a),cos(a)*cos(angle),cos(a)*sin(angle)))
                p = cast(root,n)
                points.append(p+n*(.0075+.001*sin(18*angle))*flatten(-a,p))
            for d in (-1,1):
                lock(m,[v+X*(d*.003*sin(k*2.8))+Z*(d*.0015*cos(2.8*k)) for k,v in enumerate(points)],
                     [.0046]*len(points),pick(shades))
    if band:
        rows = [(-.017,-.005),(-.017,.003),(-.016,.005),(-.014,.005),
                (-.006,.005),(.008,.005),(.014,.005),(.015,.005),(.016,.004),(.016,-.006)]
        def cloth(a,z,d):
            h = band_level(a)+z
            return level(a,h)+V((-sin(a),cos(a),0))*(d+.0037+.0008*cos(5*a))
        m.loft([[cloth(tau*k/72,z,d)for k in range(72)]for z,d in rows],
               lambda i,j:'knit:'+('C8C5BC' if i in (2,7) else 'E5E2DE'),caps=False)

    # Fine, individual hairs over the soft brow pigment in the skin shader.
    for sign in (-1,1):
        def brow(t,r):
            x = sign*(eye.x-.020+.045*t)
            z = eye.z+.014+.005*sin(2.83*t)-.0032*t**7
            y = r*(.0032*(1-t**3)+.0002)
            return face(x,z+y)+Y*.0007
        for i in range(128):
            t = rand(.01,.91)
            v = rand(-1.04,.74)
            lock(m,[brow(t,v),brow(t+.031,v+.17)+Y*.00026,brow(t+.077,v+.42)+Y*.0005],
                 [.0001,.00023,.00002],shade(rand(.55,1.22)),3)
