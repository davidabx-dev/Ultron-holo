export const shared = /* glsl */ `
uniform float uTime,uScale,uDrift,uCore,uSwell,uPleat,uWave,uWaveGain,uSpark,uComb,uVoice;
uniform float uLife,uBreath,uBeat,uHeart,uNeon,uSpin,uPuff,uTwist;
uniform sampler2D uNoise,uEcho;
varying float front,depth;
const vec3 ice = vec3(.21,.98,1.15);
const vec3 cyan = vec3(.019,.861,1.);
const vec3 blue = vec3(.001,.238,.96);
const vec3 cobalt = vec3(.0007,.056,.435);
const vec3 origin = vec3(.028,-.114,.15);
float sq(float x){return x*x;}
float pulse(float x){return exp(-x*x);}
// Voz de pouco tempo atrás: 0 é agora, no núcleo; 1 é meio segundo atrás, na ponta dos fios.
// Lida pela distância, a luz de cada sílaba sai do núcleo e corre para fora.
float echo(float d){return texture2D(uEcho,vec2(.0078125+.984375*clamp(d,0.,1.),.5)).r;}
`
const motion =
  shared +
  /* glsl */ `
vec3 animate(vec3 p,float distanceToCore,float outside){
  float t=uTime;
  float d=length(p-origin);
  float phase = p.x*11.+p.y*8.-p.z*16.;
  float side = sin(phase*.54+t*.73);
  float rift = cos(13.*p.x-.88*t+side*2.);
  float fold = (.6+.4*sin(p.y*13.+phase*.68))*smoothstep(.02,.44,d);
  front=uWaveGain*pulse((distanceToCore-uWave)/.148);
  // Em repouso, um batimento duplo sai do núcleo e corre até as dobras.
  front=max(front,uHeart*(pulse((distanceToCore-uBeat)/.12)+.6*pulse((distanceToCore-uBeat+.36)/.12)));
  float ripples=sin(phase-5.*t+2.*rift);
  depth=smoothstep(-.75,.42,dot(cameraPosition*.25,p));
  vec3 flutter = vec3(sin(8.*p.y+t*.56+rift),cos(p.z*12.-t*.7+side),side);
  float pressure=uSwell+(uPleat*ripples+.012*front)*fold;
  p+=p*mix(pressure,.18*uSwell,outside);
  p+=mix(.023,.009,outside)*flutter*smoothstep(.02,.5,d);
  p+=mix(.011,.004,outside)*vec3(rift,side,ripples)*fold;
  p.x+=uComb*rift*fold;
  vec3 q=p-origin;
  float around=atan(q.y,q.x);
  // A voz incha algumas áreas: a mesma onda de luz que corre pelos fios empurra o miolo por onde passa,
  // em três lóbulos que giram devagar. Antes da borda a onda some, e a silhueta não cresce.
  float area=smoothstep(.3,.95,.5+.5*sin(3.*around-.35*t+2.*d));
  q*=1.+uPuff*echo(d/.82)*area*smoothstep(.05,.25,d)*(1.-smoothstep(.45,.78,d));
  // Vida em repouso: o conjunto balança devagar, uma ondulação gira em volta do oco e o corpo respira.
  // O balanço gira no plano da tela (eixo da câmera) e a ondulação e a respiração só puxam para dentro.
  // Assim a silhueta não passa da de repouso, e a margem de 12% vale em qualquer vista.
  // Na música, palmas e caixas somam um tranco nesse mesmo giro.
  vec3 axis=normalize(cameraPosition);
  float tilt=uLife*(.05*sin(t*.31)+.022*sin(t*.53+1.7))+uTwist;
  q=q*cos(tilt)+cross(axis,q)*sin(tilt)+axis*dot(axis,q)*(1.-cos(tilt));
  float swim=uLife*mix(.026,.012,outside)*(.5+.5*sin(3.*around-1.15*t+5.*d))*smoothstep(.04,.42,d);
  q*=1.-uBreath*mix(1.,.45,outside)-swim;
  p=origin+q;
  p*=min(1.,1.032/max(.01,length(p)));
  return p;
}
`
export const sheetVS =
  motion +
  /* glsl */ `
attribute vec4 field;
varying vec4 vField;
varying vec3 vNormal,vPosition;
void main(){
  vField=field;
  vPosition=position;
  float d=smoothstep(0.,.33,field.z);
  vec3 p=animate(position,d,0.);
  vNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
export const sheetFS =
  shared +
  /* glsl */ `
varying vec4 vField;
varying vec3 vNormal,vPosition;
void main(){
  float v=vField.z;
  vec3 p=vPosition;
  vec3 n=normalize(vNormal);
  float f=abs(n.z);
  float fringe = pulse(f*8.2)+.26*pulse(f*2.64);
  float t=uTime*.026;
  vec2 st=vec2(p.x+.66*p.z,p.y-.52*p.z)+vField.xy*.09;
  st+=.08*vField.w;
  vec3 r=texture2D(uNoise,.147*st+vec2(t*.19,-t*.24)).rgb-.5;
  vec2 warp=st+.069*r.xy;
  vec3 a=texture2D(uNoise,warp*.50+vec2(.0,t*.13)).rgb-.5;
  #ifdef SIMPLE_VEIL
  vec3 b=vec3(0.);
  vec3 c=a;
  #else
  vec3 b=texture2D(uNoise,warp*1.44+.052*a.zy-t*.09).rgb-.5;
  vec3 c=texture2D(uNoise,warp*3.27+.034*b.xy).rgb-.5;
  #endif
  float field=r.x+.54*a.y+.26*b.x+.118*c.x;
  float web=pulse((field-.035)*42.)+.42*pulse((field+a.x*.4+.084)*70.);
  float ripple=sin(125.*v+15.*r.y+6.*a.x+1.7*b.z+t*6.);
  float fibers=pow(max(0.,ripple),18.);
  float grain=clamp(.73+1.43*field+.62*b.y,.09,1.55);
  float edge=pulse((v-.2857+.008*r.x)*232.);
  float band=pulse((v-.2857)*24.);
  float high=pulse((v-.5714-.012*r.y)*82.);
  float rear=smoothstep(-.2,.81,-cameraPosition.z*.25);
  float seam=pulse((p.y+.42*p.x+.061*sin(18.*p.x)+.092*r.x)*22.)*smoothstep(.48,.7,v);
  float fade=smoothstep(.02,.34,v)*(1.-smoothstep(.74,1.,v));
  float filament=(edge+.36*high)*grain;
  // Cada sílaba sai do núcleo como um pulso: acende as veias e as dobras no caminho e chega às bainhas.
  // Só linhas acendem; a superfície continua escura.
  float wave=echo(clamp(length(p-origin)/.82,0.,1.));
  float hem=echo(.82);
  float luster=(.55+.45*grain)*fringe;
  float shell=(.04+.96*fade)*(.12+.92*depth);
  vec3 radiance=blue*(.002+.014*sq(grain)+fibers*.14)+cobalt*web*.24;
  radiance+=mix(blue,cyan,.8)*(.024*band+.024*seam+.006*grain);
  radiance+=mix(blue,cyan,.77)*luster*(.16+.38*grain+.36*web);
  radiance+=mix(cyan,ice,.42)*luster*luster*(.36+fibers*.8);
  radiance+=mix(cyan,ice,.58)*(filament*(4.45+hem*4.)+.19*web*band);
  radiance+=mix(cyan,ice,.35)*wave*(1.7*web+1.3*luster*luster);
  radiance+=cyan*rear*(seam*(.42+1.23*web)+.38*web)*smoothstep(.45,.73,v);
  radiance+=cyan*front*(.19+1.6*luster+web);
  radiance*=shell*(1.-.7*vField.w)*(.25+.52*grain);
  gl_FragColor=vec4(radiance,0.);
}`
export const ribbonVS =
  motion +
  /* glsl */ `
attribute vec3 along;
attribute vec4 params;
varying vec4 vLine;
void main(){
  vec3 p=animate(position,params.z,params.w);
  vec4 pos=projectionMatrix*modelViewMatrix*vec4(p,1.);
  vec2 a=(normalMatrix*along).xy;
  vec2 ortho=vec2(-a.y,a.x)/max(.001,length(a));
  float w=abs(params.x)*uScale;
  float size=max(.94,w);
  pos.xy+=ortho*(sign(params.x)*size*2./(uScale*1000.));
  vLine=vec4(sign(params.x),params.y*min(1.,w/size),params.z,params.w);
  gl_Position=pos;
}`
export const ribbonFS =
  shared +
  /* glsl */ `
varying vec4 vLine;
void main(){
  float d=vLine.z;
  float brightness=vLine.y*(.24+.82*depth)*pulse(vLine.x*1.7);
  float connected=(1.-vLine.w);
  vec3 tint=mix(blue,cyan,smoothstep(.005,.34,vLine.y));
  tint=mix(tint,ice,smoothstep(.54,2.,vLine.y));
  float kick=front*2.8;
  float voice=echo(d)*(3.2+2.6*(1.-d));
  float glow=1.10+connected*(.7*pulse(d*3.)+voice+kick+.39*uSpark)+.51*vLine.w*uSpark;
  gl_FragColor=vec4(tint*brightness*glow,0.);
}`
export const starsVS =
  motion +
  /* glsl */ `
attribute vec4 params;
uniform sampler2D uTrails;
varying vec3 light;
void main(){
  vec3 p=position;
  float phase=params.z;
  float amp=params.x;
  float size=params.y;
  if(params.w>.5){
    float t=fract(position.x+uDrift*(.026+.043*phase));
    float i=t*95.;
    vec4 a=texture2D(uTrails, vec2((floor(i)+.5)/96.,position.y));
    vec4 b=texture2D(uTrails, vec2((floor(i)+1.5)/96.,position.y));
    vec4 sampleP=mix(a,b,fract(i));
    p=sampleP.xyz;
    p+=vec3(position.z,sin(236.*phase+t*14.),cos(569.*phase-t*12.))*.026*position.z;
    amp*=1.03*max(0.,sampleP.w)*smoothstep(0.,.19,min(t,1.-t));
  }
  p=animate(p,mix(phase,1.,params.w),params.w);
  float twinkle=.72+.28*sin(phase*82.+uTime*(1.2+phase*3.8)+dot(p,vec3(25.,63.,45.)));
  float w=(1.+uSpark*.47)*size*uScale;
  float pixels=max(w,1.6);
  amp*=twinkle*min(1.,w/pixels)*(.73+.42*depth);
  amp*=1.+uSpark*2.8+front*.86+1.4*echo(phase)*(1.-params.w);
  vec3 tint=mix(blue,cyan,smoothstep(.035,.84,amp));
  light=mix(tint,ice,smoothstep(2.,7.,amp))*amp;
  gl_PointSize=pixels;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
export const starsFS = /* glsl */ `
varying vec3 light;
void main(){
  vec2 p=gl_PointCoord-.5;
  float r=dot(p,p);
  gl_FragColor=vec4(light*(1.6*exp(-r*21.)+.12*exp(-r*7.)),0.);
}`
export const coreVS = /* glsl */ `
varying vec2 coord;
void main(){
  coord=uv*2.-1.;
  vec4 p=modelViewMatrix*vec4(.028,-.114,.15,1.);
  p.xy+=.42*coord;
  gl_Position=projectionMatrix*p;
}`
export const coreFS =
  shared +
  /* glsl */ `
varying vec2 coord;
void main(){
  // O núcleo é um ponto de luz pequeno: a voz quase não o acende nem o aumenta (antes ele virava uma
  // bola branca com raios em cruz). Em volta, um anel de neon ciano acende com a voz, e dois trechos
  // mais fortes circulam por ele.
  float D=length(coord);
  float d=D*1.5;
  float core=min(uCore,.62);
  float r=d/(.61+core*.41);
  vec3 glow=mix(vec3(.72,.95,1.),ice,.3)*(6.*pulse(15.*r)+.87*pulse(9.*r));
  glow+=ice*.45*pulse(7.*r)+cyan*.23*pulse(3.7*r)+blue*.099*pulse(2.1*r);
  glow*=core*3.6*(1.-smoothstep(.59,1.,d));
  float a=atan(coord.y,coord.x);
  float ring=.4+.013*sin(3.*a+.9*uTime)+.009*sin(5.*a-1.3*uTime);
  float x=D-ring;
  float lap=fract((uSpin-a)/3.14159265);
  float lit=uNeon*(.25+exp(-3.5*lap));
  glow+=(mix(cyan,ice,.2)*1.5*pulse(x/.019)+mix(blue,cyan,.65)*.42*pulse(x/.075))*lit;
  gl_FragColor=vec4(glow*(.6+.4*smoothstep(-2.,1.,cameraPosition.z))*(1.-smoothstep(.75,1.,D)),0.);
}`

export const quadVS = /* glsl */ `
varying vec2 st;
void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`
export const blurFS = /* glsl */ `
varying vec2 st;
uniform sampler2D source;
uniform vec2 stepSize;
uniform float cutoff;
vec3 readTap(vec2 delta){
  vec3 a=texture2D(source,st+stepSize*delta).rgb;
  return a*smoothstep(cutoff*.12,cutoff+.00001,max(a.b,a.g));
}
void main(){
  vec3 blurred=.16*readTap(vec2(0.));
  blurred+=.14*(readTap(vec2(1,0))+readTap(vec2(-1,0))+readTap(vec2(0,-1))+readTap(vec2(0,1)));
  blurred+=.07*(readTap(vec2(1,1))+readTap(vec2(-1,1))+readTap(vec2(1,-1))+readTap(vec2(-1,-1)));
  gl_FragColor=vec4(blurred,1.);
}`
export const finishFS = /* glsl */ `
varying vec2 st;
uniform sampler2D source, glow, halo;
uniform float bloom;
void main(){
  vec3 c=texture2D(source,st).rgb;
  c+=bloom*(.38*texture2D(glow,st).rgb+.17*texture2D(halo,st).rgb);
  c=pow(max(c*1.34,vec3(0.)),vec3(1.14));
  c=1.-exp(-c);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`
