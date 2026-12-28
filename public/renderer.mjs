import { expression, openingPose } from './animation.mjs';
import { rimResponse } from './dunk.mjs';

// Sunset Park uses Blender axes, metres, and a single palette of linear colours.
// Three passes share the player's joint transforms: depth, reflected court and main.
const mesh = `
layout(location=0) in vec3 position;
layout(location=4) in vec4 bones;
layout(location=5) in vec4 weights;
layout(location=6) in vec2 atlasUV;
layout(location=7) in vec4 morph;
uniform mat4 joints[64];
uniform vec4 face;
uniform vec3 ball;
uniform vec2 hoopMotion;
const vec3 key = normalize(vec3(-.72,.44,.88));
mat4 skin() {
  mat4 base = joints[int(bones.x)];
  if (weights.x>.999) return base;
  mat4 skinning = base*weights.x + joints[int(bones.y)]*weights.y;
  if (weights.z>0.) skinning += joints[int(bones.z)]*weights.z;
  if (weights.w>0.) skinning += joints[int(bones.w)]*weights.w;
  return skinning;
}
vec3 pose(mat4 joint) {
  vec3 bind = position+morph.xyz*((morph.w==1. ? face.x : face.y)/8000.);
  vec3 p = (joint*vec4(bind,1.)).xyz;
  // Use rest coordinates to select the assembly. The net can stretch
  // well past its original bounds while the rim is still springing up.
  vec2 offset = p.xy-vec2(0,-1.66);
  if(bones.x==0. && abs(p.z-2.84)<.238 && dot(offset,offset)<.278*.278) {
    float loose = clamp((3.018-p.z)*2.52,0.,1.);
    float flex = hoopMotion.x*clamp((-1.42-p.y)*2.1,0.,1.);
    if(abs(p.z-2.82)<.22 && dot(offset,offset)<.24*.24) {
      float pull = (3.05-p.z)*smoothstep(.0,.37,.37-distance(ball,p));
      p.z -= .46*pull;
      p.xy += offset*.79*pull;
    }
    p.z -= flex;
    p.y += hoopMotion.y*loose*loose;
  }
  return p;
}
vec3 lightSpace(vec3 p) {
  vec3 r = normalize(cross(key, vec3(0,0,1)));
  vec3 u = cross(r, key);
  p -= vec3(0,-5,2);
  return vec3(dot(p,r)/14., dot(p,u)/12., -dot(p,key)/45.);
}
`;

const camera = `
uniform vec3 eye, right, forward, up;
uniform vec2 span, resolution;
uniform bool mirror;
uniform float focus;
`;
const noise = `
float hash(vec2 p) {
  vec3 a = fract(p.xyx * .1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x), f.y);
}
`;
const quad = `
layout(location=0) in vec2 corner;
out vec2 uv;
void main(){
  uv = corner;
  gl_Position = vec4(uv*2.-1.,1.,1.);
}`;

const sky = camera + noise + `
in vec2 uv;
out vec4 color;
void main() {
  vec2 xy = (uv*2.-1.)*span;
  vec3 ray = normalize(forward+right*xy.x+up*xy.y);
  if(mirror) ray.z = -ray.z;
  float h = max(0.,ray.z);
  vec2 p = ray.xy/(h+.09)*vec2(3.2,6.);
  float cloud = noise(p)*.51 + noise(p*2.35)*.28 + noise(p*5.2)*.14 + noise(p*12.)*.07;
  float band = exp(-7.*h);
  vec3 air = mix(vec3(.24,.23,.46),vec3(.036,.073,.19),smoothstep(.01,.65,h));
  air += vec3(.63,.13,.025)*band;
  air += vec3(.29,.012,.09)*smoothstep(.47,.67,cloud)*exp(-4.*h);
  air = mix(air,vec3(.062,.048,.17),smoothstep(.54,.72,cloud)*.83);
  float stars = pow(hash(floor(ray.xy*640.)),185.)*smoothstep(.23,.74,h);
  float moon = distance(ray, normalize(vec3(-.57,1.,.34)));
  air += vec3(1.,.77,.57)*(1.8*(1.-smoothstep(.031,.033,moon))+.46*exp(-12.*moon));
  // The courtside replay can see the distant shore behind the opposite sideline.
  if(ray.y<-.14 && h<.31) {
    float u = atan(ray.x,-ray.y)*15.;
    float height = .052+.24*pow(hash(vec2(floor(u),20.)),1.54);
    vec2 grid = vec2(u*6.,h*87.);
    float lamps = step(.81,hash(floor(grid)))*step(.25,fract(grid.x))*step(.42,fract(grid.y));
    vec3 coast = vec3(.16,.14,.29)+lamps*vec3(.39,.21,.15);
    air = mix(air,coast,smoothstep(.15,.55,-ray.y)*(1.-smoothstep(height-.006,height,h)));
  }
  color = vec4((air + stars*.38)*.5, 1.);
}`;

const vertex = camera + mesh + `
layout(location=1) in vec3 normal;
layout(location=2) in float occlusion;
layout(location=3) in vec4 paint;
out vec3 world, n, shadow, bindPoint;
out vec4 surface;
out vec2 st;
out float ao;
flat out float actor;
void main() {
  mat4 joint = skin();
  bindPoint = position;
  world = pose(joint);
  n = mat3(joint)*normal;
  surface = vec4(pow(paint.rgb, vec3(2.2)), paint.a*255.);
  ao = occlusion;
  actor = bones.x;
  st = atlasUV;
  shadow = .5+.5*lightSpace(world);
  vec3 p = world*vec3(1.,1.,mirror?-1.:1.)-eye;
  float d = dot(p,forward);
  gl_Position = vec4(vec2(dot(p,right),dot(p,up))/span, d*1.001-.22, d);
}`;

const fragment = camera + noise + `
in vec3 world, n, shadow, bindPoint;
in vec4 surface;
in vec2 st;
uniform sampler2D skinMap;
uniform sampler2D jerseyMap;
uniform vec4 face;
uniform vec4 features;
in float ao;
flat in float actor;
uniform highp sampler2DShadow depthMap;
uniform sampler2D image;
uniform vec2 positions[6];
uniform vec3 soles[12];
uniform vec3 ball;
uniform int handler;
uniform bool goldKit;
uniform bool violetKit;
out vec4 color;
float shadowAt() {
  if (any(greaterThan(abs(shadow-.5),vec3(.499)))) return 1.;
  // Three bilinear depth comparisons per axis touch four texels.
  // Weight them here so a driver that only supports nearest comparisons
  // produces the same soft edge as one with hardware shadow filtering.
  vec2 size = vec2(textureSize(depthMap,0));
  vec2 texel = shadow.xy*size-.5;
  vec2 origin = floor(texel)-.5;
  vec2 f = fract(texel);
  vec4 wx = vec4(1.-f.x,1.,1.,f.x);
  vec4 wy = vec4(1.-f.y,1.,1.,f.y);
  float lit = 0.;
  for(int x=0; x<4; ++x) for(int y=0; y<4; ++y)
    lit += wx[x]*wy[y]*texture(depthMap,vec3((origin+vec2(x,y))/size,shadow.z-.00034));
  return lit/9.;
}
vec3 flood(vec3 light, vec3 lightColor, vec3 N, vec3 V, float gloss) {
  vec3 delta = light-world;
  vec3 L = normalize(delta);
  float spec = pow(max(0.,dot(N,normalize(L+V))),50.);
  return lightColor * (max(dot(L,N),0.)*surface.rgb + gloss*spec)/(1.+.014*dot(delta,delta));
}
// Head UV is unwrapped sideways. The signed distance to the lip, jaw and
// brow lines lets individual follicles break up the edges of each cut.
float facialHair(vec2 uv,vec3 p,float grain) {
  float id = features.w;
  float lateral = abs(p.x)-features.x+.020;
  float t = clamp(lateral/.045,0.,1.);
  float contour = features.z+.014+.005*sin(2.83*t)-.0032*pow(t,7.);
  float brow = (1.-smoothstep(.0022,.0052,abs(p.z-contour)+t*t*t*.0027))
               * smoothstep(-.001,.005,lateral)*(1.-smoothstep(.039,.046,lateral))
               * smoothstep(.081,.109,p.y);
  vec2 q = vec2(abs(uv.y*1440.-718.),fract(uv.x*4.)*720.-534.);
  q += vec2(3.9,5.6)*(grain-.5);
  float x=q.x, y=q.y;
  float lip = 1.-smoothstep(1.,16.,abs(y+23.-.0056*x*x-.38*max(0.,x-45.)));
  float moustache = lip*(.28+.72*smoothstep(1.,17.,x))*(1.-smoothstep(38.,80.,x));
  float goatee = smoothstep(21.,58.,y-.004*x*x)*(1.-smoothstep(22.,59.,x-.24*y))
                *(1.-smoothstep(99.,146.,y));
  float chin = smoothstep(17.,30.,y)*(1.-smoothstep(4.,24.,x));
  float cheek = smoothstep(26.,73.,y+max(0.,x-53.)*.98);
  float side = smoothstep(121.,167.,x)*(1.-smoothstep(183.,232.,x))*smoothstep(-135.,-77.,y);
  float jaw = max(cheek,side)*(1.-smoothstep(83.,164.,y+.12*x))
              *(1.-smoothstep(158.,221.,x))*smoothstep(-168.,-103.,y);
  float whiskers = 0.;
  if (id==7.) whiskers = max(.43*jaw,max(moustache*.75,max(chin*.64,goatee)*.89));
  if (id==32.) whiskers = max(max(.9*moustache,.62*chin),max(jaw,.9*goatee));
  if (id==4.) whiskers = .38*jaw+.21*moustache+.14*goatee;
  if (id==15.) whiskers = max(.76*moustache,.7*max(chin,goatee));
  if (id==22.) whiskers = .33*max(moustache,jaw);
  float strand = noise(vec2(x*.413,y*.16-.057*x));
  whiskers *= .94+.49*(strand-.5)+.57*(grain-.5);
  return clamp(max(brow*(.77+.52*(grain-.5)),whiskers),0.,.99);
}
// Follow the same scalp contour as the Blender groom. Short growth fades
// gradually through the temples and along the nape under the longer strands.
float hairline(vec3 p,float grain) {
  p -= vec3(0.,.026,features.z+.007);
  float a=atan(-p.x,p.y), c=cos(a);
  float front=smoothstep(.16,.76,c), back=1.-smoothstep(-.84,.03,c);
  float angle=atan(length(p.xy),p.z);
  bool band = features.w==7. || features.w==15.;
  float temple=max(0.,1.-abs(c-.582)*3.42);
  float contour=.004+.041*front-.071*back+(band ? .009 : .011);
  contour+=pow(temple,1.3)*(band ? .008 : .016)+.0028*sin(5.*a+.7)+.0015*sin(11.*a+.54);
  if(features.w==11.) contour-=.006*front*(1.-.46*cos(4.*a));
  float t=1.-angle/(1.5708-8.6*contour);
  float shadow=smoothstep(-.181+.073*front,.075,t+.083*(grain-.5));
  float ear=smoothstep(.089,.107,abs(p.x))*(1.-smoothstep(.0,.034,p.z));
  return shadow*(1.-ear)*(features.w==32. ? .22 : .986);
}
void main() {
  bool floorPaint = surface.a>254.;
  if (mirror && (floorPaint || world.z < 0.)) discard;
  vec3 N = normalize(n);
  if (gl_FrontFacing == mirror) N = -N;
  vec3 V = normalize(eye*vec3(1.,1.,mirror?-1.:1.)-world);
  float dist = length(world-eye);
  float shadows = shadowAt();
  float court = 1.-smoothstep(8.,13.,length(world.xy-vec2(0,-5.7)));
  float edge = pow(1.-clamp(dot(N,V),0.,1.),3.);
  vec3 tint = surface.rgb;
  vec3 rgb = tint * mix(vec3(.020,.016,.047),vec3(.067,.093,.23),N.z*.5+.5);
  vec3 cyan = vec3(.58,1.52,2.38), coral = vec3(2.56,.43,.72);
  if (court>0.) {
    float gloss = floorPaint ? .32 : .085;
    vec3 fill = flood(vec3(-7.65,1.5,6.85),cyan,N,V,gloss)*shadows;
    fill += flood(vec3(7.65,1.5,6.85),coral,N,V,gloss);
    fill += flood(vec3(3.,-9.,8.),vec3(.97,.94,1.22),N,V,gloss);
    rgb += fill*court*(.44+.56*shadows);
  }
  if (actor>0.) {
    int matId = int(surface.a+.5);
    bool cloth = matId==1 || matId==7 || matId==12;
    bool skin = matId==2 || matId==3 || matId==13;
    bool hair = matId==4;
    bool eyeSurface = matId==5;
    bool ballSurface = matId==6;
    float micro = 1.-smoothstep(.72,3.8,dist);
    vec2 weave = vec2(bindPoint.x+.54*bindPoint.y,bindPoint.z-.33*bindPoint.y);
    float grain = noise(weave*673.)*.58 + noise(weave.yx*1292.)*.42;
    float stubble = 0.;
    if(matId==3) {
      tint *= 4.*pow(texture(skinMap,st).rgb,vec3(2.2));
      float follicle = noise(st*vec2(4970.,2110.));
      stubble = facialHair(st,bindPoint,follicle);
      tint = mix(tint,vec3(.008,.0058,.005),stubble);
      float fade=hairline(bindPoint,follicle);
      tint=mix(tint,(features.w==4. ? vec3(.088,.028,.011) : vec3(.009,.0075,.007)),fade);
      stubble=max(stubble,fade);
    } else if(matId==13) {
      vec4 ink=texture(jerseyMap,st);
      tint=mix(tint,vec3(.008,.01,.013),ink.a*(.934+.12*grain));
    } else if(eyeSurface) {
      vec2 p = (st-vec2(.5,.501)-face.zw)*5.35;
      float r = length(p);
      float iris = 1.-smoothstep(.95,1.08,r);
      float fiber = noise(vec2(atan(p.y,p.x)*31.,r*3.));
      vec3 irisTone = tint*(.78+.93*fiber-.38*p.y);
      irisTone *= (.19+.81*smoothstep(.33,.41,r))*(1.-.77*smoothstep(.73,.97,r));
      tint = mix(vec3(.51,.46,.421),irisTone,iris)*(.48+.52*smoothstep(.0,.215,.636-st.y));
    } else if (cloth) {
      // Bell wears an alternate in 21. Keep the seams, shadows and
      // original lettering, with navy ink on the lighter cloth.
      bool gold = goldKit && features.w==15.;
      if(gold && tint.r>tint.g*3. && tint.r>tint.b*2.) {
        tint = tint.r<.22 ? vec3(.009,.025,.075) : vec3(1.,.559,.019)*min(1.,tint.r*1.86);
      }
      // In a four-way game Ellis needs a different colour from Cole.
      if(violetKit && features.w==22. && tint.b>tint.r*2. && tint.b>tint.g*1.6) {
        tint = vec3(.56,.069,.94)*min(1.,tint.b*1.35);
      }
      if(matId==12) {
        vec4 logo = texture(jerseyMap,st);
        if(gold) logo.rgb = mix(vec3(1.,.93,.62),vec3(.039,.101,.224),smoothstep(.38,.76,logo.r));
        tint = mix(tint,pow(logo.rgb,vec3(2.2)),logo.a);
      }
      float row = sin(weave.y*1091.);
      float stitch = sin(weave.x*1252.+row*1.35);
      float mesh = smoothstep(.49,.97,row*stitch);
      tint *= .97+.098*(noise(weave*52.)-.5)+(.074*row-.38*mesh+.19*(grain-.5))*micro;
    } else if (ballSurface) {
      tint *= .93+micro*.28*(grain-.5);
    }
    // Warm bounce light, cool skylight and a broad key. The close camera
    // picks up the player perspiring along the forehead and shoulders.
    vec3 L = normalize(vec3(-.58,-.63,.8));
    float ndv = clamp(dot(N,V),0.,1.);
    float halfAngle = max(0.,dot(N,normalize(V+L)));
    float wrap = max(0.,dot(N,L)*.795+.205);
    float gloss = skin ? .078*(1.-.81*stubble) : eyeSurface ? .34 : hair ? .019 : cloth ? .019 : .047;
    float detail = (grain-.5)*micro;
    vec3 ambient = mix(vec3(.16,.102,.107),vec3(.225,.247,.322),N.z*.5+.5);
    vec3 rimLight = mix(cyan,coral,smoothstep(-.4,.4,N.x));
    vec3 keyLight = vec3(.78,.692,.637)*wrap;
    vec3 field = vec3(0.);
    vec3 lights[3] = vec3[3](vec3(-7.65,1.5,6.85),vec3(7.65,1.5,6.85),vec3(3.,-9.,8.));
    vec3 gels[3] = vec3[3](cyan*shadows,coral,vec3(1.,.92,1.01));
    float stage = focus>0. ? 1. : 0.;
    for(int i=0;i<3;i++) {
      vec3 d = lights[i]-world, dir=normalize(d);
      float diffuse = max(0.,dot(dir,N));
      float sheen = pow(max(0.,dot(N,normalize(dir+V))),skin ? 48. : 65.);
      field += gels[i]*(diffuse*tint+gloss*sheen*(.89+detail))/(1.+.014*dot(d,d));
    }
    rgb = tint*(ambient+keyLight) + field*mix(.74,.37,stage)*(.79+.21*shadows);
    if(skin) {
      float subsurface = (1.-wrap)*pow(max(0.,dot(V,-L)),2.);
      float mottling = noise(weave*91.)-.5;
      rgb *= vec3(.95,.969,1.)*(1.+detail*.24+.075*mottling);
      rgb += tint*vec3(.28,.067,.039)*subsurface;
    }
    float fresnel = pow(1.-ndv,4.);
    float highlights = pow(halfAngle,eyeSurface ? 222. : skin ? 38. : 68.);
    rgb += vec3(1.,.845,.735)*gloss*(.88+detail)*highlights*(1.+fresnel);
    if(skin) {
      // Tiny beads of sweat catch the light as the view passes the shoulder.
      float bead = smoothstep(.70,.877,noise(weave*423.))*micro;
      float glisten = (.52+detail+.81*bead)*pow(halfAngle,151.);
      rgb += vec3(.116,.104,.099)*(glisten+.34*bead*highlights)*(1.-stubble);
    }
    if(eyeSurface) {
      float glint = 1.-smoothstep(.011,.026,length(st-vec2(.437,.541)-face.zw));
      glint += .39*(1.-smoothstep(.009,.022,length(st-vec2(.559,.491)-face.zw)));
      rgb += vec3(1.27,1.34,1.45)*glint;
    }
    if(cloth) rgb += vec3(.014,.017,.024)*pow(edge,.45);
    if(hair) rgb *= .85+.46*grain;
    rgb *= skin ? vec3(pow(ao,.92),ao,pow(ao,1.1)) : vec3(ao);
    vec3 kicker = normalize(vec3(.62,.67,.4));
    rgb += vec3(.15,.23,.38)*pow(max(0.,dot(N,kicker)),6.)*stage*ao*(hair ? .27 : 1.);
    rgb += rimLight*edge*(hair ? .044 : .111)*max(.18,N.z+.34)*ao;
    // At portrait distance a soft bounce from the opposite side of the
    // key keeps the shaded eye visible. A narrow edge picks out the hair.
    if (focus>0.) {
      vec3 bounce=normalize(vec3(.58,-.78,.24));
      rgb += (tint*vec3(.27,.29,.34)+vec3(.014,.019,.027))*max(0.,dot(N,bounce))*ao;
      rgb += rimLight*pow(1.-ndv,2.4)*(.072+.064*max(0.,N.z))*ao;
    }
    rgb *= .74+.26*smoothstep(.04,.43,world.z);
  } else if (floorPaint) {
    vec2 p = world.xy;
    float grit = hash(floor(p*191.));
    float seams = min(abs(fract(p.x*.39+.5)-.5),abs(fract(p.y*.35+.5)-.5));
    float patchiness = noise(p*2.)+.5*noise(p*6.);
    float wet = smoothstep(.49,1.2,patchiness);
    float t = noise(p*vec2(17.,34.));
    vec2 warp = vec2(t-.5,noise(p*vec2(6.,16.))-.5)*vec2(.007,.032);
    vec2 q = gl_FragCoord.xy/resolution + warp*(1.22-.72*wet);
    vec3 sheen = textureLod(image,q,1.5-1.32*wet).rgb*2.;
    rgb *= (.7+.18*grit+.18*patchiness)*(.74+.26*smoothstep(.0,.002,seams));
    rgb += sheen*sheen*(.09+.18*wet+edge*.49);
    for(int i=0;i<6;i++) {
      vec2 offset = p-positions[i];
      float r = dot(offset,offset);
      rgb *= 1.-.7*exp(-r*3.1);
      if(i==handler) {
        float a = abs(sqrt(r)-.62);
        float ring = 1.-smoothstep(.018,.018+fwidth(a),a);
        rgb += vec3(.07,.96,.8)*(ring*1.55+.24*exp(-16.*a));
      }
    }
    for (int i=0; i<12; ++i) {
      vec3 delta = vec3(p,0)-soles[i];
      rgb *= 1.-.86*exp(-49.*dot(delta,delta));
    }
    rgb *= 1.-.7*exp(-29.*dot(p-ball.xy,p-ball.xy)-.99*ball.z);
  } else {
    rgb += tint*surface.a/29.;
    rgb += vec3(.062,.013,.081)*max(0.,N.x)*court;
  }
  float haze = 1.-exp(-.009*max(dist-10.,0.));
  rgb = mix(rgb, vec3(.07,.053,.17), min(.79,haze));
  // Focus on a plane through the shooter. The other shoulder and a
  // defender beside him stay sharp as they move to the edge of frame.
  float blur = focus>0. ? smoothstep(.84,4.39,abs(dot(world-eye,forward)-focus)) : smoothstep(11.,33.,dist);
  color = vec4(sqrt(max(rgb,vec3(0.)))*.5, blur);
}`;

// A small glow pyramid gives the lamps soft haloes. Keep players and the net in focus.
const finish = noise + `
in vec2 uv;
uniform sampler2D image;
uniform float focus;
out vec4 color;
void main(){
  vec4 pixel = textureLod(image,uv,0.);
  vec3 rgb = mix(pixel.rgb,textureLod(image,uv,2.).rgb,pixel.a*.86)*2.;
  if (focus>0. && pixel.a>.02) {
    vec2 offset = vec2(0.,1.);
    vec2 radius = 7.*pixel.a/vec2(textureSize(image,0));
    // Keep an out-of-focus light from showing through a moving arm or
    // a defender close to the camera. Narrow the filter near focus.
    float level = mix(.32,2.9,pixel.a);
    vec3 bokeh = pixel.rgb;
    float total = 1.;
    for (int i=0; i<12; ++i) {
      vec4 sampleColor = textureLod(image,uv+radius*offset,level);
      float sameDepth = 1.-smoothstep(.09,.43,abs(sampleColor.a-pixel.a));
      float weight = sameDepth*(1.+dot(sampleColor.rgb,sampleColor.rgb)*4.);
      bokeh += weight*sampleColor.rgb;
      total += weight;
      offset = mat2(.866,.5,-.5,.866)*offset;
    }
    rgb = mix(pixel.rgb,bokeh/total,pixel.a)*2.;
  }
  vec3 near = textureLod(image,uv,2.).rgb*2.;
  vec3 far = textureLod(image,uv,4.7).rgb*2.;
  vec3 bloom = max(near-.46,0.)*.21 + max(far-.28,0.)*.36;
  // Attenuate the wide halo on silhouettes between the camera and a lamp.
  float soft = focus>0. ? smoothstep(.16,.83,pixel.a) : 1.;
  rgb += bloom*mix(.19,1.,soft);
  rgb = rgb*(1.31/(1.+.4*rgb));
  vec2 xy = uv-.5;
  float vignette = 1.-.62*dot(xy,xy);
  rgb = (rgb-.22)*1.07+.22;
  color = vec4(rgb*vignette + (hash(gl_FragCoord.xy)-.5)/135.,1.);
}`;

function program(gl, vertex, fragment) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, '#version 300 es\nprecision highp float;\n' + source);
    gl.compileShader(shader);
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(result).map(shader => gl.getShaderInfoLog(shader));
    throw new Error(logs.join(' ') + gl.getProgramInfoLog(result));
  }
  return result;
}


function target(gl, width, height, shadow = false, samples = 0) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  const levels = shadow ? 1 : Math.min(6,1+Math.floor(Math.log2(Math.max(width,height))));
  gl.texStorage2D(gl.TEXTURE_2D, levels,
    shadow ? gl.DEPTH_COMPONENT24 : gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shadow ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
  if (shadow) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, shadow ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D, texture, 0);
  let depth, multisample, color;
  if (shadow) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  } else {
    // Resolve only the main scene. Thin jersey lettering, fingers and the net
    // need edge coverage, but the distorted reflection uses a cheaper pass.
    if (samples) {
      multisample = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, multisample);
      color = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    }
    depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  }
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Court framebuffer unavailable');
  }
  return {
    width, height, texture,
    bind() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, multisample ?? fbo);
      gl.viewport(0, 0, width, height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
    },
    resolve() {
      if (!multisample) return;
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
      gl.blitFramebuffer(0,0,width,height, 0,0,width,height, gl.COLOR_BUFFER_BIT,gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);
    },
    free() {
      gl.deleteTexture(texture);
      if (depth) gl.deleteRenderbuffer(depth);
      if (color) gl.deleteRenderbuffer(color);
      if (multisample) gl.deleteFramebuffer(multisample);
      gl.deleteFramebuffer(fbo);
    },
  };
}

export function createRenderer(gl,data,positions,rig,heads,transfers) {
  const header = new DataView(data);
  const count = header.getUint32(4,true);
  const total = header.getUint32(8,true);
  if (rig.version!==2 || header.getUint32(0)!==0x4e523032 ||
      header.getUint32(12,true)!==rig.bind.length || data.byteLength!==16+36*count+4*total) {
    throw new Error('Incomplete court mesh');
  }
  for(const draw of rig.draws) {
    if (draw.joints>=64 || draw.base+draw.joints>=rig.bind.length ||
        draw.first+draw.count>total) throw new Error('Mismatched player rig');
  }
  const rest = openingPose(rig);
  const depthPass = program(gl, mesh + `
    void main() { gl_Position = vec4(lightSpace(pose(skin())), 1.); }
  `, 'void main() {}');
  const skyPass = program(gl, quad, sky);
  const scene = program(gl, vertex, fragment);
  const post = program(gl, quad, finish);
  const uniforms = new Map();
  for (const pass of [depthPass, skyPass, scene, post]) {
    const names = ['eye','forward','up','right','span','resolution','mirror','joints[0]',
      'ball','hoopMotion','positions[0]','soles[0]','handler','goldKit','violetKit','depthMap','image','focus','face','skinMap','jerseyMap','features'];
    uniforms.set(pass, Object.fromEntries(names.map(name => [name,gl.getUniformLocation(pass,name)])));
  }
  // A real position attribute on the full-screen triangle keeps desktop
  // OpenGL drivers from emulating a missing vertex array on every pass.
  const triangle = gl.createVertexArray();
  gl.bindVertexArray(triangle);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,2,0,0,2]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindVertexArray(null);
  function fullScreen() {
    gl.bindVertexArray(triangle);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindVertexArray(null);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(data,16,count*36),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(data,16+count*36,total),gl.STATIC_DRAW);
  function attribute(index,size,type,offset,normalize=true) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,size,type,normalize,36,offset);
  }
  attribute(0,3,gl.FLOAT,0,false);
  attribute(1,3,gl.BYTE,12);
  attribute(2,1,gl.UNSIGNED_BYTE,15);
  attribute(3,4,gl.UNSIGNED_BYTE,16);
  attribute(4,4,gl.UNSIGNED_BYTE,20,false);
  attribute(5,4,gl.UNSIGNED_BYTE,24);
  attribute(6,2,gl.UNSIGNED_SHORT,28);
  attribute(7,4,gl.BYTE,32,false);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  for (const [unit,material] of [[gl.TEXTURE2,heads],[gl.TEXTURE3,transfers]]) {
    gl.activeTexture(unit);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,material);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.depthFunc(gl.LEQUAL);
  const shadow = target(gl, 1536, 1536, true);
  const support = type => gl.getInternalformatParameter(gl.RENDERBUFFER, type, gl.SAMPLES);
  const depthSamples = support(gl.DEPTH_COMPONENT24);
  const samples = [...support(gl.RGBA8)].find(n => n<=4 && depthSamples.includes(n)) ?? 0;
  const stillPositions = positions.flat();
  // Invert the uniform-scale bind frames once. The same skinning palette
  // then puts each sole shadow under the shoe as heels lift off the pavement.
  const feet = Object.values(rig.players).flatMap(({shoeL,shoeR}) =>
    [shoeL,shoeR].map(bone => {
      const m = rig.bind[bone];
      const point = [0,1,2].map(i =>
        (-m[3]*m[i]+(.062-m[7])*m[i+4]-(.096+m[11])*m[i+8]));
      return {base:bone*16, point};
    }));
  const soles = new Float32Array(feet.length*3);
  let world, reflection, frozen = false;
  return (lens, game, joints = rest) => {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    // During a resize the browser can temporarily hand back an empty
    // drawing buffer. Retry on the next frame without losing the 3D court.
    if (!w || !h) return;
    gl.activeTexture(gl.TEXTURE0);
    if (world?.width !== w || world?.height !== h) {
      world?.free();
      reflection?.free();
      world = target(gl, w, h, false, samples);
      reflection = target(gl, Math.max(32, w>>1), Math.max(32, h>>1));
    }
    const ball = game ? [game.ball.x,game.ball.y,game.ball.z] : [.9025,-4.5913,.933];
    const actors = game ? new Map(game.players.map(p=>[p.id,expression(p,game.time)])) : null;
    const hoopMotion=rimResponse(game);
    function drawScene(pass) {
      const u = uniforms.get(pass);
      gl.uniform2fv(u.hoopMotion,hoopMotion);
      for (const {first,count,player,base,joints: length} of rig.draws) {
        if (player && actors && !actors.has(player)) continue;
        if (player && u.features) gl.uniform4f(u.features,...rig.players[player].eyeOrigin,player);
        gl.uniform4fv(u.face,actors?.get(player) ?? [0,.08,0,0]);
        gl.uniformMatrix4fv(u['joints[0]'],false,joints,16*base,16*(length+1));
        gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,4*first);
      }
    }
    gl.enable(gl.DEPTH_TEST);
    if (!frozen || game) {
      shadow.bind();
      gl.useProgram(depthPass);
      const u = uniforms.get(depthPass);

      gl.uniform3fv(u.ball, ball);
      drawScene(depthPass);
      frozen = !game;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shadow.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(scene);
    const u = uniforms.get(scene);

    gl.uniform3fv(u.ball, ball);
    const positions = game ? game.players.flatMap(p => [p.x,p.y]) : stillPositions;
    while (positions.length<12) positions.push(100,100);
    gl.uniform2fv(u['positions[0]'], positions);
    feet.forEach(({base,point:[x,y,z]}, i) => {
      for (let j=0; j<3; j++) {
        const k=base+j;
        soles[i*3+j]=x*joints[k]+y*joints[k+4]+z*joints[k+8]+joints[k+12];
      }
    });
    gl.uniform3fv(u['soles[0]'], soles);
    const controlled=game?.match?.human ?? game?.owner;
    gl.uniform1i(u.violetKit,game?.players.some(p=>p.violet) ? 1 : 0);
    gl.uniform1i(u.goldKit,game?.players.some(p=>p.gold) ? 1 : 0);
    gl.uniform1i(u.handler, lens.focus || lens.clean ? -1 : game ? game.players.findIndex(p=>p.id===controlled) : 0);
    gl.uniform1f(u.focus, lens.focus ?? 0);
    gl.uniform1i(u.depthMap, 1);
    gl.uniform1i(u.skinMap,2);
    gl.uniform1i(u.jerseyMap,3);
    gl.uniform2f(u.resolution, w, h);

    for (const pass of [scene, skyPass]) {
      gl.useProgram(pass);
      const loc = uniforms.get(pass);
      for (const key of ['eye', 'right', 'up', 'forward']) gl.uniform3fv(loc[key], lens[key]);
      gl.uniform2fv(loc.span, lens.span);
    }
    for (const buffer of [reflection, world]) {
      buffer.bind();
      for (const pass of [skyPass, scene]) {
        gl.useProgram(pass);
        gl.uniform1i(uniforms.get(pass).mirror, buffer === reflection);
        if (pass === skyPass) fullScreen();
        else drawScene(pass);
      }
      buffer.resolve();
      gl.bindTexture(gl.TEXTURE_2D, buffer.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(post);
    gl.uniform1f(uniforms.get(post).focus, lens.focus ?? 0);
    fullScreen();
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Court rendering unavailable');
  };
}
