"""Small, original arm designs in the unused end of the print sheet."""

from math import sin, cos, pi, tau, atan2
import numpy as np
from mathutils import Vector

# Each 512px square wraps a cylinder around a different arm.
# The longitudinal coordinate stays with the vertices during flexion.
PLACEMENT = {7:('R',0,False), 4:('L',1,True), 15:('L',2,False)}
WIDTH = 512


def arm_color(m,indices,side,joints,skin):
    if m.number not in PLACEMENT or PLACEMENT[m.number][0]!=side:
        return m.face(indices,skin)
    _,panel,lower = PLACEMENT[m.number]
    start,end = ('elbow','wrist') if lower else ('shoulder','elbow')
    a = joints[start+side]
    axis = joints[end+side]-a
    # Outward face, angled slightly toward the front of the arm.
    sign = 1. if side=='R' else -1.
    outer = Vector((sign,.41,.13))
    along = axis.normalized()
    forward = outer.cross(along).normalized()*sign
    outer = along.cross(forward).normalized()*sign
    def uv(index):
        v = m.vertices[index]-a
        x = .5+atan2(v.dot(forward),v.dot(outer))/tau
        return x, 1-v.dot(axis)/axis.length_squared
    coords = [uv(i) for i in indices]
    if min(v for _,v in coords)>1 or max(v for _,v in coords)<0:
        return m.face(indices,skin)
    if max(u for u,_ in coords)-min(u for u,_ in coords)>.5:
        return m.face(indices,skin)
    coords = [((panel+min(.998,max(.002,x)))/3,(6+min(.998,max(.002,y)))/7)
              for x,y in coords]
    return m.face(indices,'tattoo:'+skin.split(':')[1],True,coords)


def printing(pixels):
    """Ink mask in a one-unit square, with a compass, mountain and sun."""
    y,x = np.ogrid[0:WIDTH,0:WIDTH]
    u,v = (x+.5)/WIDTH,(y+.5)/WIDTH

    def stroke(points,r=.003):
        for (a,b),(c,d) in zip(points,points[1:]):
            lo = max(0,int((min(a,c)-r)*WIDTH))
            hi = min(WIDTH,2+int((max(a,c)+r)*WIDTH))
            bottom = max(0,int((min(b,d)-r)*WIDTH))
            top = min(WIDTH,2+int((max(b,d)+r)*WIDTH))
            xx, yy = u[:,lo:hi]-a, v[bottom:top,:]-b
            t = np.clip((xx*(c-a)+yy*(d-b))/((c-a)**2+(d-b)**2),0,1)
            mask[bottom:top,lo:hi] |= ((xx-t*(c-a))**2+(yy-t*(d-b))**2)<r*r

    def ring(x,y,r,width=.003):
        mask[:] |= np.abs(np.hypot(u-x,v-y)-r)<width

    def ray(x,y,angle,r):
        return x+r*cos(angle),y+r*sin(angle)

    for i in range(3):
        mask = np.zeros((WIDTH,WIDTH),dtype=bool)
        if i==0:
            # Nautical compass and a group of contour waves on the guard.
            cx,cy = .49,.654
            ring(cx,cy,.171,.0025)
            ring(cx,cy,.154,.005)
            ring(cx,cy,.031,.004)
            for k in range(32):
                a = k*tau/32+.153
                stroke([ray(cx,cy,a,.165),ray(cx,cy,a,.186 if k%4 else .197)],.002)
                if k%4:
                    continue
                ext = .217 if k%8==0 else .126
                tip = ray(cx,cy,a,ext)
                wing = ray(cx,cy,a-pi/4,.049)
                stroke([wing,tip,ray(cx,cy,a+pi/4,.049)],.003)
                stroke([ray(cx,cy,a,.042),tip],.006)
            for k in range(5):
                stroke([(q,.25+.026*k+.057*sin(q*12.7+1.5*k/7)+.017*sin(28*q+1))
                        for q in np.linspace(.148+k*.021,.882-k*.016,69)],.005 if k!=1 else .012)
            for k in range(5):
                ring(.5,.086+.022*k,.004,.002)
        elif i==1:
            # Fine-line mountain skyline and a broken circular frame.
            ring(.515,.589,.182,.003)
            ring(.571,.641,.045,.008)
            ridge = [(.219,.434),(.398,.606),(.433,.556),(.497,.718),(.591,.518),
                     (.624,.538),(.725,.426)]
            stroke(ridge,.006)
            for k in range(6):
                stroke([(.5+.008*k,.70-.026*k),(.483+.009*k,.553-.018*k),
                        (.465+.009*k,.531-.017*k)],.003)
            stroke([(.172,.415),(.804,.415)],.004)
            stroke([(.374,.373),(.668,.373)],.009)
        else:
            # Sunburst and a stepped double-chevron on the wing.
            ring(.507,.637,.086,.013)
            ring(.507,.637,.062,.003)
            for k in range(22):
                a = tau*k/22
                stroke([ray(.507,.637,a,.114),ray(.507,.637,a,.15 if k%2 else .21)],.006)
            for z in (.275,.214):
                stroke([(.121,z+.052),(.324,z+.076),(.507,z),(.69,z+.076),(.89,z+.052)],.011)
        panel = pixels[:,i*WIDTH:(i+1)*WIDTH]
        panel[mask]=[.038,.052,.059,.61 if i!=1 else .49]
