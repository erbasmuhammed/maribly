import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

// Water in ship-local coordinates. Only the time uniform crosses from the CPU each frame.
// The bow pressure wave, hull streaks and stern wash stay aligned as the view rotates.
const vertex = `
  uniform float seconds;
  varying vec2 sea;
  varying float swell;
  void main() {
    vec3 p = position;
    sea = p.xz;
    float t = seconds;
    swell = .055 * sin(p.x*.35+t*.9) + .038 * sin(p.z*.5-t*.7) + .023 * sin((p.x+p.z)*.9+t*1.6);
    p.y += swell;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }`;
const fragment = `
  varying vec2 sea;
  varying float swell;
  uniform float seconds;
  uniform vec3 deep, lightSea, glint;
  void main() {
    float x=sea.x, z=sea.y, side=abs(z), t=seconds;
    float crest=sin(5.*z+2.*x+t*1.7+sin(1.7*x-.9*z+t*.8)+.4*sin(2.1*z+t));
    float ripple=sin(18.*z-4.1*x-t*2.+1.8*crest)+sin(10.*z+3.2*x+t*2.7+.9*cos(x*2.-t));
    float reflection=exp(-.038*(x-1.6)*(x-1.6)-.012*(z+5.)*(z+5.));
    float flecks=smoothstep(.75,2.,ripple+.35*crest);
    float shine=.18+.35*reflection+.083*crest+.052*ripple+.7*swell;
    vec3 color=mix(deep,lightSea,clamp(shine,0.,1.));
    color+=glint*flecks*(.017+.056*reflection);
    float aft=6.9-x;
    float hull=1.24*sqrt(max(0.,1.-pow(max(0.,1.-aft/5.6),2.)));
    float fade=smoothstep(-.2,.35,aft)*(1.-smoothstep(12.,16.,aft));
    float seam=(1.-smoothstep(.0,.21,abs(side-hull-.05)))*fade;
    float foam=0.;
    if (aft>0.) {
      float wash=side-.54*sqrt(aft)-.097*aft;
      float waves=sin(17.*wash+crest-.8*t);
      foam+=exp(-abs(wash)*3.)*(.44+.27*waves+.15*ripple)*exp(-.13*aft);
    }
    float trail=max(0.,-x-6.65);
    float stern=exp(-side*side/(.37+.26*trail))*exp(-.23*trail)*smoothstep(0.,1.,trail);
    float turbulent=.57+.13*ripple+.13*crest+.15*sin(22.*z+2.*x+t*3.);
    foam+=turbulent*(stern+.52*seam);
    color=mix(color,glint,clamp(foam,0.,.70));
    float distanceFade=smoothstep(8.,29.,length(sea*vec2(.85,.75)));
    gl_FragColor=vec4(mix(color,deep,distanceFade),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function PreviewSea({ dark }: { dark: boolean }) {
  const mesh = useRef<THREE.ShaderMaterial>(null);
  const surface = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(100, 100, 88, 88);
    geometry.rotateX(-Math.PI/2);
    return geometry;
  }, []);
  const uniforms = useMemo(() => ({
    seconds: { value: 0 },
    deep: { value: new THREE.Color(dark ? "#061a2b" : "#255f7b") },
    lightSea: { value: new THREE.Color(dark ? "#17445c" : "#438aa1") },
    glint: { value: new THREE.Color(dark ? "#67aab9" : "#b9e7ea") },
  }), [dark]);
  useFrame((_, dt) => {
    const clock = mesh.current?.uniforms["seconds"];
    if (clock) clock.value += Math.min(dt, .05);
  });
  return <mesh geometry={surface}>
    <shaderMaterial ref={mesh} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}/>
  </mesh>;
}
