"""Game sneakers. All dimensions below are in millimetres in the ankle frame."""
from math import cos, sin, tau
from mathutils import Vector

from players import BLACK, WHITE

# The rocker profiles match ankleHeight() in public/animation.mjs. The foot
# pivots on the ball of the foot before rolling onto the toe during push-off.
# Each station gives length, half-width, sole lift, foam rim and instep.
STATIONS = [
    (-87,  9,11,-52, 23), (-84,27, 8,-51, 36), (-75,43, 4,-52, 41),
    (-63, 53, 2,-53, 42), (-48,59, 0,-55, 39), (-34,61, 0,-56, 32),
    (-16, 62, 0,-58, 24), (  3,61, 1,-60, 19), ( 21,59, 3,-63, 23),
    ( 40, 57, 8,-64, 34), ( 56,57,10,-61, 31), ( 70,58, 7,-62, 21),
    ( 85, 60, 4,-65, 12), (100,64, 1,-67,  5), (116,68, 0,-69, -2),
    (132, 70, 0,-70,-10), (148,70, 0,-70,-16), (164,69, 2,-71,-22),
    (179, 65, 3,-70,-26), (193,58, 6,-67,-30), (205,46, 9,-62,-35),
    (214, 32,14,-56,-38), (218,13,17,-52,-41),
]

# Midsole, shank and stitched insignia. A different collar height lets the
# guards wear a low cut and the bigs play in padded mid tops.
DETAILS = {
    7:  ('FFF0D7','71253A','FDEBA7', 0),
    11: ('F1F4F6','1F315F','254BBC', 5),
    22: ('F4F1DA','134065','163C64',11),
    4:  ('FFF1CF','401825','401825', 0),
    15: ('262538','CD3632','FFDA78', 7),
    32: ('E1DFDD','AC1726','20202A',17),
}


def shoes(m, ankle, color, accent, side):
    from heads import lock
    m.part('shoe'+side,ankle)
    outside = 1 if side=='R' else -1
    foam, shank, logo, collar = DETAILS[m.number]
    inside = '24202B' if color!=BLACK else '650D1D'
    def at(x,y,z):
        return ankle+Vector((x,y,z))*.001
    def station(y):
        for a,b in zip(STATIONS,STATIONS[1:]):
            if y<=b[0]:
                t=(y-a[0])/(b[0]-a[0])
                return [u+(v-u)*t for u,v in zip(a,b)]
        return STATIONS[-1]
    def offset(y):
        # The toe box curves toward the big toe.
        return -outside*max(0.,(y-115)/103)**2*11
    def profile(y):
        _,w,lift,rim,top = station(y)
        bottom = -100+lift
        top += collar*max(0.,min(1.,(65-y)/37))
        rise = top-rim
        # The line between the mesh and the foam climbs the heel and tip.
        wall = .91 if y<68 else .882
        return [(0,bottom),(.71*w,bottom),(.86*w,bottom+.4),
                (.968*w,bottom+3),(w,bottom+7),(w*.99,bottom+9),
                (w*1.018,bottom+12), (w*1.014,rim-10),(.993*w,rim-7),
                (w,rim-4),(w*.984,rim),(.944*w,rim+2),
                (w*wall,rim+.21*rise),(w*(wall+.005),rim+.51*rise),
                (w*(wall-.049),rim+.74*rise),(.732*w,rim+.898*rise),
                (.55*w,top-3),(.33*w,top-.46),(0,top)]
    def shape(y):
        half = profile(y)
        return [at(x+offset(y),y,z) for x,z in half+[(-x,z) for x,z in half[-2:0:-1]]]
    def palette(i,j):
        n = min(j,35-j)
        y = STATIONS[-1-i][0]
        if n<4:
            if 12<y<88 or y<-62 or y>191:
                return 'rubber:'+shank
            return 'rubber:'+('27242A' if m.number!=7 else 'D84018')
        if n==4:
            return 'rubber:'+inside
        if n<=9:
            if 33<=y<=85 and n<7:
                return 'trim:'+shank
            if n==8 and y<-28:
                return 'trim:'+accent
            return 'rubber:'+foam
        if n==10:
            return 'rubber:'+shank
        if y>=179 or y<-62 or n==11:
            return 'trim:'+color
        if y<60 and n>=16:
            return 'knit:'+inside
        return 'knit:'+color
    m.loft([shape(r[0]) for r in reversed(STATIONS)],palette)

    def edge(y,z,sign,pad=1.):
        # Sample the sidewall so the panels follow the last, including the arch.
        loop = profile(y)
        for (x0,z0),(x1,z1) in zip(loop[10:],loop[11:]):
            if z<=z1:
                return at(offset(y)+sign*(x0+(x1-x0)*(z-z0)/(z1-z0)+pad),y,z)
        return at(offset(y)+sign*loop[-2][0],y,z)
    def strip(points,sign,mat,depth=1.):
        start = len(m.vertices)
        for y,lo,hi in points:
            m.vertices.extend((edge(y,lo,sign,depth),edge(y,hi,sign,depth)))
        for j in range(len(points)-1):
            k = start+2*j
            quad = (k,k+2,k+3,k+1)
            m.face(quad if sign>0 else quad[::-1],mat)
    for sign in (-1,1):
        # Moulded heel support, overlaid heel seam and toe reinforcement.
        heel = [(-83,-47,22),(-75,-49,17),(-63,-50,13),(-48,-53,6),
                (-34,-54,-4),(-16,-56,-23),(3,-58,-36),(26,-60,-56)]
        strip(heel,sign,'trim:'+shank,2.)
        strip([(y,hi-3,hi) for y,_,hi in heel],sign,'trim:'+accent,2.4)
        toe = [(123,-66,-63),(148,-68,-59),(164,-68,-56),(179,-68,-49),
               (193,-64,-45),(205,-61,-43),(214,-55,-43)]
        strip(toe,sign,'trim:'+color,1.35)
        strip([(y,hi-1.6,hi) for y,_,hi in toe],sign,'trim:'+logo,1.55)
        # Repeated angular mark from the team's jersey patch.
        slash = [(-23,-35,-33),(-5,-41,-27),(13,-46,-22),(29,-47,-16),
                 (55,-34,-10),(76,-23,-7),(94,-12,-10)]
        strip(slash,sign,'trim:'+logo,2.7)
        strip([(1,-22,-20),(13,-19,-10),(31,-13,-5),(48,-7,-5)],sign,'trim:'+accent,2.7)
        strip([(12,-55,-53),(31,-59,-49),(55,-52,-38),(77,-34,-28),(93,-19,-18)],
              sign,'trim:'+shank,1.8)
        # Small flex channels on the edge of the outsole and ventilated vamp.
        for y in (-57,-44,-31,101,115,129,143,157,171):
            _,w,l,_,_=station(y)
            m.line(at(sign*w+offset(y),y,-94+l),at(sign*w*.79+offset(y),y-3,-99+l),
                   .00082,'rubber:'+inside,4)
        for j in range(5):
            y=98+j*7.2
            for z in (-33,-42,-51):
                m.oval(edge(y,z+j*1.9,sign,.66),(.00105,.00166,.00166),'kit:'+shank,5,3)

    # Padded ankle opening. Outside, rolled cord, then the darker inner lining.
    collarLoops = []
    for z,rx,ry in [(-38,49,60),(-16,55,66),(-5,56,66),(0,54,64),
                    (2,50,59),(1,44,55),(-4,39,50),(-13,36,49)]:
        ring=[]
        for i in range(32):
            a=tau*i/32
            crest=24+collar+21*sin(a)**2-7*sin(a)+5*cos(3*a)
            ring.append(at(rx*cos(a),ry*sin(a)-6,crest+z))
        collarLoops.append(ring)
    m.loft(collarLoops,lambda i,j:('trim:'+color if i<3 else 'knit:'+(shank if i==3 else inside)),caps=False)

    # Instep with a separate tongue, eye stays and flat, crossed laces.
    def tongue(y):
        return station(y)[4]+max(0.,(74-y)/23)*(15+collar)+4
    def surface(x,y,extra=0.):
        return at(x,y,tongue(y)-x*x*.0087+extra)
    def band(rows,p,mat):
        first=len(m.vertices)
        for row in rows:
            m.vertices.extend(row)
        for i in range(len(rows)-1):
            for j in range(p-1):
                k=first+i*p+j
                m.face((k,k+1,k+p+1,k+p),mat)
    band([[surface(x,y) for x in (-34,-26,-13,0,13,26,34)]
          for y in (41,43,49,55,62,70,83,98,116,132,142)],7,'knit:'+shank)
    band([[surface(x,y,1.3) for x in (-15,0,15)] for y in (46,50,55)],3,'trim:'+accent)
    levels = (60,74,89,104,119,134)
    lace = 'F7F1DC' if color!=WHITE else 'DEDBCF'
    for sign in (-1,1):
        band([[surface(sign*x,y,2.) for x in ([24,34,41] if sign>0 else [41,34,24])]
              for y in (52,*levels,141)],3,'trim:'+color)
        for y in levels:
            m.oval(surface(31*sign,y,2.),(.0044,.0046,.0038),'trim:'+inside,6,4)
        for y,y1 in zip(levels,levels[1:]):
            path=[surface(30*sign*(1-2*u),y+(y1-y)*u,4.7+(2.6+1.26*sign)*sin(u*tau*.5))
                  for u in (0,.23,.5,.77,1)]
            lock(m,path,[2.65e-3]*5,'knit:'+lace)
        # Loose lace loops tied at the top of the tongue.
        path=[surface(sign*x,y,h) for x,y,h in ((30,60,4),(1,64,14),(27,66,21),(43,72,17),
                                              (40,77,12),(21,73,9),(0,63,12),(24,75,14),(43,94,5))]
        lock(m,path,[2.46e-3]*len(path),'knit:'+lace)
        m.line(path[-1],surface(sign*46,100,2),.0025,'trim:'+logo)
    # Pull loop against the heel with a contrast bar tack.
    for i,mat in enumerate((shank,accent,shank)):
        (y,z),(b,h)=[(-85,0),(-88,34+collar),(-86,43+collar),(-76,54+collar)][i:i+2]
        band([[at(x,v,t) for x in (-11,0,11)] for v,t in ((y,z),(b,h))],3,'knit:'+mat)
    band([[at(x,y,z) for x in (-11,0,11)] for y,z in ((-76,54+collar),(-65,27+collar))],
         3,'knit:'+shank)
