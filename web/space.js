// Everything around the satellite: Earth, its air, the stars and the sun.
import * as THREE from 'three';

export const EARTH_DIR = new THREE.Vector3(-.17, -.87, -.46).normalize();
export const EARTH_ANGLE = 40 * Math.PI / 180;      // how big Earth looks: half its width
const R = 400, CENTRE = EARTH_DIR.clone().multiplyScalar(R / Math.sin(EARTH_ANGLE));
const TEX = 'https://cdn.jsdelivr.net/npm/three-globe@2.45.7/example/';
// Solar System Scope, CC BY 4.0, from NASA imagery
const DAY_8K = 'https://upload.wikimedia.org/wikipedia/commons/0/04/Solarsystemscope_texture_8k_earth_daymap.jpg';

const NOISE = `
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.13+7.1;a*=.5;}return s;}`;

export function makeSpace(scene, manager, renderer, small) {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const loader = new THREE.TextureLoader(manager), later = new THREE.TextureLoader();
  const prep = (t, srgb) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = maxAniso; return t; };
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  const u = {
    day: { value: prep(loader.load(TEX + 'img/earth-day.jpg'), true) },
    night: { value: prep(loader.load(TEX + 'img/earth-night.jpg'), true) },
    clouds: { value: blank }, cloudy: { value: 0 }, drift: { value: 0 },
    sun: { value: new THREE.Vector3(0, 0, 1) }, centre: { value: CENTRE }, radius: { value: R },
  };
  // The big pictures arrive after the first view: sharper ground, then clouds that fade in
  later.setCrossOrigin('anonymous');
  later.load(small ? TEX + 'img/earth-blue-marble.jpg' : DAY_8K, t => { renderer.initTexture(prep(t, true)); u.day.value = t; });
  later.load(TEX + 'clouds/clouds.png', t => { renderer.initTexture(prep(t)); u.clouds.value = t; u.cloudy.target = 1; });

  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 192, 96), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec2 vUv;varying vec3 vN,vP,vO;void main(){vUv=uv;vO=normalize(position);vN=normalize(mat3(modelMatrix)*normal);
      vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform sampler2D day,night,clouds;uniform vec3 sun;uniform float cloudy,drift;varying vec2 vUv;varying vec3 vN,vP,vO;${NOISE}
      float cloud(vec2 q,float n){float c=texture2D(clouds,q).a;return cloudy*clamp(c*(.55+.9*n)+(c>.02?(n-.5)*.35:0.),0.,1.);}
      void main(){
        vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float nl=dot(N,sun),nv=max(dot(N,V),0.);
        float fine=fbm(vO*150.),n=fbm(vO*60.+fbm(vO*22.)*2.);
        vec3 g=texture2D(day,vUv).rgb;
        float sea=smoothstep(.0,.03,g.b-g.r*1.15);
        vec2 px=vec2(1./8192.,1./4096.);float l0=dot(g,vec3(.4)),lx=dot(texture2D(day,vUv+vec2(px.x,0.)).rgb,vec3(.4))-l0,ly=dot(texture2D(day,vUv+vec2(0.,px.y)).rgb,vec3(.4))-l0;
        g=mix(g*1.25*(.62+.76*fine),g*vec3(.42,.5,.6)+vec3(0.,.003,.009),sea);
        vec2 q=vUv+vec2(drift,0.);
        float c=cloud(q,n);
        vec3 T=normalize(cross(vec3(0,1,0),N)+1e-4),B=cross(N,T);
        float shade=cloud(q-vec2(dot(sun,T),-dot(sun,B))*.0018,n);
        float d=max(nl+clamp((lx*dot(sun,T)-ly*dot(sun,B))*2.2,-.25,.25)*(1.-sea)*step(0.,nl),0.);
        vec3 light=mix(vec3(1.,.42,.16),vec3(1.,.97,.93),smoothstep(0.,.32,nl))*smoothstep(-.06,.12,nl);
        float sp=pow(max(dot(N,normalize(sun+V)),0.),90.)*.9+pow(max(dot(N,normalize(sun+V)),0.),14.)*.07;
        vec3 col=g*light*(d*2.3+.03)*(1.-.55*shade);
        col+=light*sp*sea*(1.-c)*(.6+.8*fine);
        float dusk=1.-smoothstep(-.14,.04,nl);
        vec3 lamps=texture2D(night,vUv).rgb;                          // keep only the warm city lights from the map
        float city=smoothstep(.015,.26,lamps.r-.2*lamps.b);
        col+=(vec3(1.,.62,.28)*city*1.5+vec3(1.,.85,.6)*city*city*2.2)*dusk*(1.-.8*c);
        col+=(g*vec3(.5,.7,1.)*.05+vec3(.0006,.0012,.003))*dusk;            // moonlight
        col=mix(col,light*(d*2.1+.05)*(.72+.42*n)+vec3(.010,.014,.023)*(.5+n)*dusk,c*.94);
        float air=pow(1.-nv,3.4);
        col=mix(col,vec3(.16,.42,1.)*light*(1.1*smoothstep(-.1,.5,nl)+.12),clamp(air*.8+.025,0.,.85));
        gl_FragColor=vec4(col,1.);}`,
  }));
  earth.position.copy(CENTRE);
  scene.add(earth);

  // Air: brightness falls away with how high each line of sight passes over the ground
  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 128, 64), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 sun,centre;uniform float radius;varying vec3 vP;void main(){
      vec3 d=normalize(vP-cameraPosition),p=cameraPosition+d*dot(centre-cameraPosition,d)-centre;
      float h=max(length(p)/radius-1.,0.),nl=dot(normalize(p),sun),back=pow(max(dot(d,sun),0.),24.);
      vec3 c=mix(vec3(1.,.36,.12),vec3(.2,.5,1.),smoothstep(-.12,.22,nl));
      float a=exp(-h/.0055)*.75+exp(-h/.0016)*.6,dark=1.-smoothstep(-.3,.05,nl);
      vec3 glow=(vec3(.034,.052,.024)*exp(-pow((h-.0125)/.0022,2.))+vec3(.014,.020,.024)*exp(-h/.009))*dark;
      gl_FragColor=vec4(c*a*(smoothstep(-.22,.25,nl)+back*2.5)*(1.-smoothstep(.055,.07,h))+glow,1.);}`,
  }));
  air.position.copy(CENTRE);
  scene.add(air);

  // Stars: many faint, few bright, thicker along one band
  const N = 7000, pos = new Float32Array(N * 3), info = new Float32Array(N * 2), v = new THREE.Vector3(), band = new THREE.Vector3(.5, .6, .62).normalize();
  for (let i = 0; i < N; i++) {
    v.randomDirection();
    if (i < N * .5) v.addScaledVector(band, -v.dot(band) * (1 - Math.random() * .3)).normalize();
    v.multiplyScalar(3000).toArray(pos, i * 3);
    info[i * 2] = .1 + 1.6 * Math.random() ** 9 + (i < N * .5 ? 0 : .08); info[i * 2 + 1] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('info', new THREE.BufferAttribute(info, 2));
  const starU = { px: { value: 1 }, dim: { value: 1 } };
  const stars = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: starU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec2 info;uniform float px;varying vec3 c;void main(){c=mix(vec3(.72,.83,1.),vec3(1.,.86,.7),info.y)*info.x;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=px*(1.15+min(info.x,1.)*1.7);}`,
    fragmentShader: `uniform float dim;varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*dim*smoothstep(.5,.1,d)*1.5,1.);}`,
  }));
  stars.frustumCulled = false;
  scene.add(stars);

  // The sun: a tiny very bright disc, a glare that fades smoothly to nothing, and rays from the lens's iris
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*(viewMatrix*vec4(modelMatrix[3].xyz,1.)+vec4(position.xy*900.,0.,0.));}`,
    fragmentShader: `varying vec2 q;void main(){float r=length(q),a=atan(q.y,q.x),edge=pow(max(1.-r,0.),2.);
      float rays=pow(abs(cos(a*7.)),90.)*(.6+.4*sin(a*3.+1.))+pow(abs(cos(a*3.5+.4)),260.)*.7;
      float l=smoothstep(.03,.022,r)*40.+edge*(.0042/(r*r+.0012)+.05)+rays*edge*edge*.05/(r+.05);
      gl_FragColor=vec4(vec3(1.,.96,.9)*l,1.);}`,
  }));
  glare.frustumCulled = false;
  scene.add(glare);

  // Milky Way: painted once into a cube, then used as the sky
  const sky = new THREE.WebGLCubeRenderTarget(small ? 512 : 1024, { type: THREE.HalfFloatType }), skyScene = new THREE.Scene();
  skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { band: { value: band } },
    vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 band;varying vec3 d;${NOISE}void main(){vec3 n=normalize(d);float w=fbm(n*3.),b=dot(n,band)+(w-.5)*.16;
      float core=.45+.55*smoothstep(-.6,1.,dot(n,normalize(cross(band,vec3(.3,1.,.2)))));
      float haze=exp(-b*b*26.)*core,lane=smoothstep(.34,.62,fbm(n*7.+w*2.)+exp(-b*b*300.)*.22);
      float grit=.75*fbm(n*22.+w)+.35*fbm(n*70.);
      vec3 c=mix(vec3(.30,.36,.52),vec3(.72,.56,.42),exp(-b*b*70.)*core);
      gl_FragColor=vec4(c*haze*(1.-.82*lane)*(.1+grit)*.075,1.);}`,
  })));
  new THREE.CubeCamera(.1, 100, sky).update(renderer, skyScene);
  scene.background = sky.texture;
  const skyTurn = new THREE.Quaternion();

  const X = new THREE.Vector3(1, 0, 0), spin = new THREE.Quaternion(), base = new THREE.Quaternion().setFromEuler(new THREE.Euler(.35, 2.55, .2));
  return {
    // orbit: how far round Earth we are, in radians. sun: direction. light: 0 in Earth's shadow, 1 in sunlight.
    update(orbit, sun, light, dt, px) {
      spin.setFromAxisAngle(X, -orbit);
      earth.quaternion.copy(spin).multiply(base);
      stars.quaternion.copy(spin);
      u.sun.value.copy(sun);
      u.drift.value += dt * .00006;
      if (u.cloudy.target) u.cloudy.value = Math.min(1, u.cloudy.value + dt * .5);
      starU.px.value = px; starU.dim.value = 1 - .35 * light;
      scene.backgroundIntensity = 1.15 - .7 * light;
      scene.backgroundRotation.setFromQuaternion(skyTurn.copy(spin));
      glare.position.copy(sun).multiplyScalar(2600);
    },
  };
}

// What shiny parts reflect: black sky with a big lit Earth below
export function makeReflections(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { e: { value: EARTH_DIR } },
    vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 e;varying vec3 d;${NOISE}void main(){vec3 n=normalize(d);float a=acos(dot(n,e));
      float cl=smoothstep(.42,.62,fbm(n*7.));vec3 c=mix(vec3(.10,.24,.5),vec3(.95,1.,1.05),cl)*1.25;
      c=mix(c,vec3(.35,.6,1.)*1.6,smoothstep(.5,.69,a));
      gl_FragColor=vec4(mix(c,vec3(.045,.047,.054),smoothstep(.68,.74,a)),1.);}`,
  })));
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.01).texture;
  p.dispose();
  return t;
}
