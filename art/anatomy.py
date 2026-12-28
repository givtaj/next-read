"""Fit the six CC0-derived sculpts to an athletic skeleton, in metres."""

from base64 import b64decode
from collections import defaultdict
import gzip
import json
from math import cos, sin, tau, atan2
from pathlib import Path

import numpy as np
from mathutils import Vector as V, Matrix

from players import X, Y, Z, BLACK
from ink import arm_color

DIGITS = ('thumb','index','middle','ring','pinky')
TILES = ((85,55,40),(217,171,140),(239,184,147),(100,63,44))
# Upper arm, forearm and breadth multiplier. Height is applied in the game.
BUILD = {7:(.332,.306,1.), 11:(.329,.30,.965), 22:(.348,.313,.97),
         4:(.323,.30,.99), 15:(.334,.306,1.015), 32:(.351,.317,1.052)}

with gzip.open(Path(__file__).with_name('anatomy.json.gz'),'rt') as stream:
    DATA = json.load(stream)


def unpack(key, fmt, n):
    return np.frombuffer(b64decode(key),dtype=fmt).reshape((-1,n))


QUADS = unpack(DATA['faces'],'<u2',4).tolist()
UV = (unpack(DATA['uv'],'<u2',8).reshape((-1,4,2))/65535).tolist()
WEIGHTS = {k:unpack(v,'<u2',2).tolist() for k,v in DATA['weights'].items()}


def clamp(value, lo=0., hi=1.):
    return max(lo,min(value,hi))


def smooth(lo,hi,value):
    a = clamp((value-lo)/(hi-lo))
    return a*a*(3-2*a)


def vec(v):
    return [round(c,6) for c in v]


def tint(color, factors):
    return ''.join(f'{round(clamp(int(color[i:i+2],16)*f,0,255)):02X}'
                   for i,f in zip((0,2,4),factors))


def fit(m,raw):
    """Match landmarks, preserving cross sections instead of stretching a whole person."""
    upper, lower, breadth = BUILD[m.number]
    pos = {k:V(p)*.00001 for k,p in raw['centers'].items()}
    zero = V()
    j = {}
    m.part('pelvis',zero)
    m.part('body',zero)
    # Shoulder height and jaw-to-collar fit stay consistent under a jersey.
    shoulder = pos['l-shoulder']
    neck = pos['neck']
    head = pos['head']
    zshift = .524-shoulder.z
    skull = {7:1.04,11:1.061,4:1.021,22:1.018,15:1.027,32:1.01}[m.number]
    body_width = .207*breadth / shoulder.x
    body_depth = .99+(breadth-1)*.75
    def trunk(p):
        torso = V((p.x*body_width, (p.y-shoulder.y)*body_depth, p.z+zshift))
        face = V((0,.026,.723))+(p-head)*skull
        return torso.lerp(face,smooth(neck.z-.044,head.z-.041,p.z))
    j['head'], j['neck'] = map(trunk,(head,neck))
    m.part('neck',j['neck'])
    m.part('head',j['head'])
    m.dimensions.update(shoulder=round(.207*breadth,6), neckRoot=vec(j['neck']),
                        skull=vec(j['head']), armLength=[upper,lower], legLength=[.477,.462])
    profiles = {}

    for sign, side, prefix in ((-1,'L','r-'),(1,'R','l-')):
        def origin(label):
            return pos[prefix+label]
        hip, knee, ankle = map(origin,('upper-leg','knee','ankle'))
        thigh = knee-hip
        shin = ankle-knee
        hip_bind = j['hip'+side] = X*(.107*sign)
        knee_bind = j['knee'+side] = hip_bind+thigh.normalized()*.477
        ankle_bind = j['ankle'+side] = knee_bind+shin.normalized()*.462
        m.segment('thigh'+side,hip_bind,knee_bind)
        m.segment('calf'+side,knee_bind,ankle_bind)
        s,e,w = map(origin,('shoulder','elbow','hand'))
        a,b = e-s,w-e
        S = j['shoulder'+side] = trunk(s)
        E = j['elbow'+side] = S + a.normalized()*upper
        W = j['wrist'+side] = E + b.normalized()*lower
        j['eye'+side] = trunk(origin('eye'))
        hinge = a.cross(b).normalized()
        m.part('clavicle'+side,trunk(origin('clavicle')))
        for label, root, axis in [('arm',S,E-S),('forearm',E,W-E),('twist',E,W-E)]:
            m.part(label+side,root,Matrix((hinge,axis.cross(hinge).normalized(),axis)).transposed())
        sizes = (.109/(origin('finger-3-1')-w).length)
        def finger(d,k):
            return (origin(f'finger-{d}-{k}')-w)*sizes
        # The palm normal is inferred from the knuckle row, not the wrist twist.
        forward = (finger(2,1)+finger(3,1)+finger(4,1)+finger(5,1)).normalized()
        dorsal = ((finger(5,1)-finger(2,1))*sign).cross(forward).normalized()
        palm = Matrix((forward.cross(dorsal),forward,dorsal))
        m.dimensions['restRoll'+side] = round(atan2(palm[0].dot(b.cross(hinge).normalized()),
                                                    palm[0].dot(hinge)),6)
        m.part('hand'+side,W,palm.transposed())
        digits = []
        for f,name in enumerate(DIGITS,1):
            points = [finger(f,k) for k in range(1,5)]
            for k,delta in enumerate(points[:3]):
                m.part(name+str(k)+side,W+delta,palm.transposed())
            digits.append([vec(palm@p) for p in points])
        m.dimensions['digits'+side] = digits
        profiles[sign] = (hip,knee,thigh,shin,hip_bind,knee_bind,s,e,w,a,b,S,E,W,sizes)

    def convert(p):
        sign = 1 if p.x>=0 else -1
        hip,knee,thigh,shin,H,K,s,e,w,a,b,S,E,W,size = profiles[sign]
        if p.z<-.086 and abs(p.x)<.29:
            h = max(0,(p-hip).dot(thigh)/thigh.length_squared)
            k = (p-knee).dot(shin)/shin.length_squared
            u = H + thigh.normalized()*(h*.477) + (p-hip-h*thigh)*breadth
            v = K + shin.normalized()*(k*.462) + (p-knee-k*shin)*breadth
            return u.lerp(v,smooth(.88,1.12,h))
        if abs(p.x)<.115:
            return trunk(p)
        t = (p-s).dot(a)/a.length_squared
        f = (p-e).dot(b)/b.length_squared
        flex = smooth(.05,.46,t)*(1-smooth(.53,.97,t))
        bulk = {7:.094,11:.043,4:.065,15:.057,22:.082,32:.09}[m.number]
        u = S + a.normalized()*(upper*t)+(p-s-t*a)*breadth*(1+bulk*flex)
        v = E + b.normalized()*(lower*f)+(p-e-f*b)*breadth*(1+.046*(1-smooth(.36,.86,f)))
        hand = W + (p-w)*size
        # Spatial blends across the pits, elbows and wrists keep shared edge loops intact.
        elbow = smooth(.81,1.16,t)*smooth(.255,.36,abs(p.x))
        wrist = smooth(.835,1.035,f)
        arm = u.lerp(v,elbow).lerp(hand,wrist)
        return trunk(p).lerp(arm,smooth(.139,.246,abs(p.x)))
    return j, convert, skull


def bind(m,j):
    """Retarget axial arm roll separately so a pronated dribble retains wrist volume."""
    aliases = {'head':'head','neck_01':'neck','pelvis':'pelvis','spine_01':'body',
               'spine_02':'body','spine_03':'body'}
    for su,side in (('l','R'),('r','L')):
        for raw,key in [('thigh','thigh'),('calf','calf'),('clavicle','clavicle'),
                        ('hand','hand'),('upperarm','arm'),('lowerarm','forearm')]:
            aliases[raw+'_'+su] = key+side
        for digit in DIGITS:
            for k in range(3):
                aliases[f'{digit}_0{k+1}_{su}'] = digit+str(k)+side
    skin = defaultdict(lambda:defaultdict(float))
    for raw,items in WEIGHTS.items():
        name = aliases.get(raw)
        if not name:
            continue
        bone = m.parts[name]
        for i,packed in items:
            weight = packed/65535
            if name.startswith('forearm'):
                side = name[-1]
                axis = j['wrist'+side]-j['elbow'+side]
                t = (m.vertices[i]-j['elbow'+side]).dot(axis)/axis.length_squared
                roll = smooth(.18,.92,t)
                skin[i][m.parts['twist'+side]] += weight*roll
                weight *= 1-roll
            skin[i][bone] += weight
    for i,co in enumerate(m.vertices):
        weights = skin[i]
        if not weights:
            raise ValueError(f'No joint for {co}')
        m.weights[i] = {k:v for k,v in weights.items() if v>.001}


def eyes(m,j):
    """Parametric cornea and sclera, with the iris shaded in local eye space."""
    m.current = m.parts['head']
    shade = {7:'4F2A16',11:'392117',22:'311914',32:'402016',15:'684028',4:'526661'}
    for sign,side in ((-1,'L'),(1,'R')):
        center = j['eye'+side]
        # Ivory around the exposed aperture. Keep the rear globe inside the socket.
        start = len(m.vertices)
        n = 32
        uv = []
        for row in range(16):
            angle = .015+row*2.35/15
            depth = .0150*cos(angle)+.00065*max(0.,1-angle/.46)**2
            radius = .0157*sin(angle)
            for k in range(n):
                turn = tau*k/n
                x,z = radius*cos(turn),radius*sin(turn)*.937
                m.vertices.append(center+V((x,depth,z)))
                uv.append((.5+x/.033,.5+z/.033))
            if row:
                for k in range(n):
                    a = (row-1)*n+k
                    b = (row-1)*n+(k+1)%n
                    loop = (a,b,b+n,a+n)
                    m.face(tuple(start+i for i in loop),'eye:'+shade[m.number],True,[uv[i] for i in loop])
        m.face(tuple(start+i for i in range(n-1,-1,-1)),'ink:120E10')


def dress_arm(m,face,side,j,skin,sleeve,tape,edges):
    """Split the surface at the actual cuff and tape planes. Adjacent polygons
    reuse the cut vertices, including identical interpolated skin weights."""
    s,e,w = (j[key+side] for key in ('shoulder','elbow','wrist'))
    def level(p):
        u = (p-s).dot(e-s)/(e-s).length_squared
        t = (p-e).dot(w-e)/(w-e).length_squared
        return u if u<.8 else 1+t

    rows = []
    if sleeve:
        edge = 'C6C9CF' if sleeve=='FFF8E9' else '212639'
        seam = 'E5E2DE' if sleeve=='FFF8E9' else '373B4B'
        rows += [(.285,skin),(.309,edge),(.317,seam),(.329,edge),
                 (1.839,sleeve),(1.857,edge),(1.864,seam),(1.909,edge)]
    if tape:
        rows = [r for r in rows if r[0]<1.725]
        rows += [(1.722,sleeve or skin),(1.762,'D4D3D0'),(1.812,tape),
                 (1.818,'C3C4C8'),(1.878,tape),(1.889,'D4D3D0')]
        if sleeve:
            rows.append((1.921,sleeve))
    poly = [(i,level(m.vertices[i])) for i in face]
    def emit(loop,color):
        if len(loop)>2:
            indices = tuple(i for i,_ in loop)
            if color==skin:
                arm_color(m,indices,side,j,skin)
            else:
                m.face(indices,'knit:'+color)
    for border,code in rows:
        if all(v>=border for _,v in poly):
            continue
        if all(v<=border for _,v in poly):
            return emit(poly,code)
        lower,upper = [],[]
        for (a,va),(b,vb) in zip(poly[-1:]+poly,poly):
            if (va-border)*(vb-border)<0:
                key = (min(a,b),max(a,b),border)
                if key not in edges:
                    t = (border-va)/(vb-va)
                    idx = edges[key] = len(m.vertices)
                    m.vertices.append(m.vertices[a].lerp(m.vertices[b],t))
                    x,y = m.weights[a],m.weights[b]
                    m.weights[idx] = {k:x.get(k,0)*(1-t)+y.get(k,0)*t for k in x.keys()|y.keys()}
                lower.append((edges[key],border))
                upper.append((edges[key],border))
            if vb<=border:
                lower.append((b,vb))
            if vb>=border:
                upper.append((b,vb))
        emit(lower,code)
        poly = upper
    emit(poly,skin)


def athlete(m,skin,tights,sleeves,tape):
    raw = DATA['players'][str(m.number)]
    j, convert, skull = fit(m,raw)
    m.current = m.parts['head']
    m.vertices.extend(convert(V(p)*.00001) for p in unpack(raw['position'],'<i4',3).tolist())
    bind(m,j)
    for name,kind,extent in [('blink',1,1.),('jaw',2,.27)]:
        for i,p in enumerate(unpack(raw[name],'<i2',3).tolist()):
            if any(p):
                m.morph[i] = (V(p)*(.00001*skull*extent),kind)
    tile = raw['tile']
    head = 'head:'+tint(skin,[255*.25**(1/2.2)/v for v in TILES[tile]])
    base = 'skin:'+skin
    edges = {}
    for face,uv in zip(QUADS,UV):
        center = sum((m.vertices[i] for i in face),V())*.25
        side = 'R' if center.x>0 else 'L'
        color = base
        coords = None
        if center.z>.594 and all(u>.64844 and .13282<v<.83593 for u,v in uv):
            color = head
            coords = [((720*tile+2048*u-1328)/2880,(2048*v-272)/1440) for u,v in uv]
        elif center.z>.678:
            color = 'lip:451B19' if center.y>.08 else base
        elif center.z<-.09:
            knee, ankle = j['knee'+side],j['ankle'+side]
            axis = ankle-knee
            hip = j['hip'+side]
            thigh = knee-hip
            if max((m.vertices[i]-hip).dot(thigh)/thigh.length_squared for i in face)<.47:
                continue
            # The sock encloses the shin below the ribbed cuff.
            if (center-knee).dot(axis)/axis.length_squared>.643:
                continue
            if tights:
                color = 'knit:'+BLACK
        elif abs(center.x)>.19 and center.z<.57:
            dress_arm(m,face,side,j,base,sleeves[side=='R'],tape,edges)
            continue
        m.face(tuple(face),color,True,coords)
    eyes(m,j)
    return j
