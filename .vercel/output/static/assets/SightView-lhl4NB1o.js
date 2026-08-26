import{i as e,l as t,s as n}from"./index-vl1IC5Kj.js";import{t as r}from"./textures-IvV95Rsz.js";import{_ as i,a,c as o,d as s,f as c,g as l,i as u,l as d,n as f,o as p,r as m,s as h,u as g}from"./routes-COvXC2iG.js";var _=t(n(),1),v=e();function y(){let e=o(),t=(0,_.useRef)(null),n=e.status===`requesting`;return e.status===`live`?null:(0,v.jsxs)(`div`,{className:`absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-2 bg-bg/70 px-3 py-3`,children:[(0,v.jsx)(`input`,{ref:t,type:`file`,accept:`image/*`,capture:`environment`,className:`sr-only`,onChange:a}),(0,v.jsx)(`p`,{className:`mr-auto min-w-0 text-xs text-muted`,children:e.error??`Optional — photo of what you see, or live camera.`}),(0,v.jsxs)(f,{size:`sm`,disabled:n,onClick:()=>t.current?.click(),children:[(0,v.jsx)(l,{}),`Photo`]}),(0,v.jsxs)(f,{size:`sm`,variant:`secondary`,disabled:n,onClick:()=>void p(),children:[(0,v.jsx)(i,{}),n?`Asking`:`Camera`]})]})}var b=`
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`,x=`
precision highp float;
uniform sampler2D uWorld;
uniform vec2 uRes;
uniform float uTime;
uniform float uAstig;
uniform float uAxis;
uniform float uQ;
uniform float uScatter;
uniform float uTear;
uniform float uFocus;
uniform float uChroma;
uniform float uPupil;
uniform float uKerato;
uniform float uTransmission;
uniform float uCompare;
uniform float uMosaic;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

vec2 rotate(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  p.x *= uRes.x / max(uRes.y, 1.0);
  float r = length(p);
  float split = uCompare > 0.5 && vUv.x < 0.5 ? 1.0 : 0.0;

  vec2 uv = vUv;
  vec3 col;

  if (split > 0.5) {
    col = texture2D(uWorld, uv).rgb;
  } else {
    float k = 1.0 + uQ * r * r * 0.42;
    vec2 mapped = p * k;

    float cone = uKerato * exp(-pow(length(p - vec2(0.0, -0.28)), 2.0) / 0.18);
    mapped *= 1.0 - cone * 0.28;
    mapped += vec2(cone * 0.08, cone * 0.14);

    vec2 rot = rotate(mapped, uAxis);
    rot.x *= 1.0 + uAstig * 0.035;
    mapped = rotate(rot, -uAxis);

    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 q = vec2(mapped.x / aspect, mapped.y);
    uv = q * 0.5 + 0.5;

    float wobble = (1.0 - uTear) * 0.012;
    uv += vec2(
      sin(uTime * 1.7 + vUv.y * 28.0) * wobble,
      cos(uTime * 1.3 + vUv.x * 24.0) * wobble * 0.7
    );

    vec2 uvR = 0.5 + (uv - 0.5) * (1.0 + uChroma * r);
    vec2 uvB = 0.5 + (uv - 0.5) * (1.0 - uChroma * r);

    float blur = clamp(abs(uFocus) * 0.9, 0.0, 7.0);
    vec2 px = blur / uRes;

    vec3 acc = vec3(0.0);
    acc += vec3(texture2D(uWorld, uvR).r, texture2D(uWorld, uv).g, texture2D(uWorld, uvB).b);
    acc += vec3(texture2D(uWorld, uvR + vec2(px.x, 0.0)).r, texture2D(uWorld, uv + vec2(px.x, 0.0)).g, texture2D(uWorld, uvB + vec2(px.x, 0.0)).b);
    acc += vec3(texture2D(uWorld, uvR - vec2(px.x, 0.0)).r, texture2D(uWorld, uv - vec2(px.x, 0.0)).g, texture2D(uWorld, uvB - vec2(px.x, 0.0)).b);
    acc += vec3(texture2D(uWorld, uvR + vec2(0.0, px.y)).r, texture2D(uWorld, uv + vec2(0.0, px.y)).g, texture2D(uWorld, uvB + vec2(0.0, px.y)).b);
    acc += vec3(texture2D(uWorld, uvR - vec2(0.0, px.y)).r, texture2D(uWorld, uv - vec2(0.0, px.y)).g, texture2D(uWorld, uvB - vec2(0.0, px.y)).b);
    acc += vec3(texture2D(uWorld, uvR + px).r, texture2D(uWorld, uv + px).g, texture2D(uWorld, uvB + px).b);
    acc += vec3(texture2D(uWorld, uvR - px).r, texture2D(uWorld, uv - px).g, texture2D(uWorld, uvB - px).b);
    col = acc / 7.0;

    vec3 haze = vec3(0.78, 0.81, 0.8);
    col = mix(col, haze * (0.35 + 0.65 * col), uScatter * 0.72);
    col *= uTransmission * 1.18;
    col += vec3(0.08, 0.1, 0.11) * uTear * smoothstep(0.72, 0.2, r) * 0.18;

    float aperture = smoothstep(uPupil + 0.08, uPupil - 0.02, r / 1.15);
    col *= mix(0.05, 1.0, aperture);
  }

  if (uMosaic > 0.5) {
    float pitch = mix(220.0, 140.0, split);
    vec2 g = floor(vUv * pitch);
    vec2 cell = fract(vUv * pitch);
    float bayer = mod(g.x + g.y, 2.0);
    col *= 0.92 + 0.08 * bayer;
    col *= 0.88 + 0.12 * smoothstep(0.08, 0.22, min(cell.x, cell.y) * min(1.0 - cell.x, 1.0 - cell.y));
  }

  if (uCompare > 0.5) {
    float line = smoothstep(0.003, 0.0, abs(vUv.x - 0.5));
    col = mix(col, vec3(0.77, 0.82, 0.83), line);
  }

  col += (hash(vUv * uRes + uTime) - 0.5) * 0.025;
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.96)), 1.0);
}
`;function S(e,t,n){let r=e.createShader(t);if(!r)throw Error(`shader`);if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS)){let t=e.getShaderInfoLog(r);throw e.deleteShader(r),Error(t||`compile`)}return r}function C(){let e=o(),t=u(e),n=(0,_.useRef)(null);return(0,_.useEffect)(()=>{let e=n.current;if(!e||!t)return;let r=e.getContext(`2d`);if(!r)return;let i=0,a=()=>{try{r.drawImage(t,0,0,e.width,e.height)}catch{}i=requestAnimationFrame(a)};return i=requestAnimationFrame(a),()=>cancelAnimationFrame(i)},[t]),t?(0,v.jsxs)(`div`,{className:`pointer-events-none absolute bottom-3 left-3 overflow-hidden rounded-md shadow-[var(--shadow-border)]`,children:[(0,v.jsx)(`canvas`,{ref:n,width:168,height:96,className:`block h-16 w-28 object-cover sm:h-20 sm:w-36`}),(0,v.jsx)(`span`,{className:`absolute top-1 left-1 font-mono text-[10px] tracking-wide text-fg/80`,children:`INCOMING`})]}):null}function w(){let e=(0,_.useRef)(null),t=(0,_.useRef)(null),n=g(),i=s(),a=d(e=>e.worldId),l=d(e=>e.demoWorld),f=d(e=>e.compare),p=d(e=>e.mosaic),w=d(e=>e.setCameraOn),T=d(e=>e.setDemoWorld),E=o(),D=u(E),O=(0,_.useRef)({params:n,optics:i,compare:f,mosaic:p,live:D,demo:null});O.current={params:n,optics:i,compare:f,mosaic:p,live:D,demo:l?t.current:null},(0,_.useEffect)(()=>{w(E.status===`live`,E.error)},[E.status,E.error,w]),(0,_.useEffect)(()=>{E.status===`live`&&T(!1)},[E.status,T]),(0,_.useEffect)(()=>{if(!l){t.current=null;return}let e=new Image;e.crossOrigin=`anonymous`,e.src=c.find(e=>e.id===a)?.src??c[0].src,e.onload=()=>{t.current=e},e.onerror=()=>{t.current=r()}},[a,l]),(0,_.useEffect)(()=>{let t=e.current;if(!t)return;let n=t.getContext(`webgl`,{premultipliedAlpha:!1,alpha:!1,antialias:!1})||t.getContext(`experimental-webgl`),r=()=>{let e=t.parentElement,n=Math.max(2,e?.clientWidth??640),r=Math.max(2,e?.clientHeight??360),i=Math.min(window.devicePixelRatio||1,1.75),a=Math.floor(n*i),o=Math.floor(r*i);return(t.width!==a||t.height!==o)&&(t.width=a,t.height=o),{tw:a,th:o,w:n,h:r}},i=document.createElement(`canvas`);i.width=4,i.height=4;let a=i.getContext(`2d`);a&&(a.fillStyle=`#09090b`,a.fillRect(0,0,4,4));let o=()=>{let e=O.current;return e.live?e.live:e.demo?e.demo:i};if(!n){let e=t.getContext(`2d`);if(!e)return;let n=0,i=()=>{let{tw:t,th:a}=r(),s=o();e.fillStyle=`#09090b`,e.fillRect(0,0,t,a),e.save(),e.beginPath(),e.arc(t/2,a/2,Math.min(t,a)*.46,0,Math.PI*2),e.clip();try{e.filter=`blur(${Math.min(6,Math.abs(O.current.optics.defocusD))}px)`,e.drawImage(s,0,0,t,a)}catch{}e.restore(),n=requestAnimationFrame(i)};return n=requestAnimationFrame(i),()=>cancelAnimationFrame(n)}let s=S(n,n.VERTEX_SHADER,b),c=S(n,n.FRAGMENT_SHADER,x),l=n.createProgram();if(!l||(n.attachShader(l,s),n.attachShader(l,c),n.bindAttribLocation(l,0,`aPos`),n.linkProgram(l),!n.getProgramParameter(l,n.LINK_STATUS)))return;n.useProgram(l);let u=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,u),n.bufferData(n.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),n.STATIC_DRAW),n.enableVertexAttribArray(0),n.vertexAttribPointer(0,2,n.FLOAT,!1,0,0);let d=n.createTexture();n.bindTexture(n.TEXTURE_2D,d),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,n.LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,n.LINEAR),n.texImage2D(n.TEXTURE_2D,0,n.RGBA,2,2,0,n.RGBA,n.UNSIGNED_BYTE,new Uint8Array([8,8,9,255,8,8,9,255,8,8,9,255,8,8,9,255]));let f=e=>n.getUniformLocation(l,e);n.uniform1i(f(`uWorld`),0);let p=0,m=performance.now(),h=()=>{let{tw:e,th:t}=r();n.viewport(0,0,e,t);let i=O.current,a=o();n.bindTexture(n.TEXTURE_2D,d),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,1);try{n.texImage2D(n.TEXTURE_2D,0,n.RGBA,n.RGBA,n.UNSIGNED_BYTE,a)}catch{}let{params:s,optics:c}=i,l=Math.min(1.35,s.pupilMm/8*1.65);n.uniform2f(f(`uRes`),e,t),n.uniform1f(f(`uTime`),(performance.now()-m)/1e3),n.uniform1f(f(`uAstig`),s.astigmatismD),n.uniform1f(f(`uAxis`),s.axisDeg*Math.PI/180),n.uniform1f(f(`uQ`),s.qAnterior),n.uniform1f(f(`uScatter`),c.scatter),n.uniform1f(f(`uTear`),s.tearFilm),n.uniform1f(f(`uFocus`),c.defocusD),n.uniform1f(f(`uChroma`),.012+Math.abs(s.astigmatismD)*.004+s.keratoconus*.02),n.uniform1f(f(`uPupil`),l),n.uniform1f(f(`uKerato`),s.keratoconus),n.uniform1f(f(`uTransmission`),c.transmission),n.uniform1f(f(`uCompare`),+!!i.compare),n.uniform1f(f(`uMosaic`),+!!i.mosaic),n.drawArrays(n.TRIANGLE_STRIP,0,4),p=requestAnimationFrame(h)};return p=requestAnimationFrame(h),()=>{cancelAnimationFrame(p),n.deleteProgram(l),n.deleteShader(s),n.deleteShader(c),n.deleteBuffer(u),n.deleteTexture(d)}},[]);let k=E.status===`live`?E.kind===`screen`?`YOUR SCREEN THROUGH CORNEA`:E.kind===`file`?`YOUR PHOTO THROUGH CORNEA`:`YOUR SIGHT THROUGH CORNEA`:`SILICON RETINA`;return(0,v.jsxs)(`div`,{className:`relative h-full w-full overflow-hidden bg-bg`,children:[(0,v.jsx)(`canvas`,{ref:e,className:`absolute inset-0 h-full w-full`}),f?(0,v.jsxs)(v.Fragment,{children:[(0,v.jsx)(`span`,{className:`pointer-events-none absolute top-3 left-3 font-mono text-xs tracking-wide text-fg/70`,children:`RAW`}),(0,v.jsx)(`span`,{className:`pointer-events-none absolute top-3 right-3 font-mono text-xs tracking-wide text-fg/70`,children:`THROUGH CORNEA`})]}):(0,v.jsx)(`span`,{className:`pointer-events-none absolute top-3 left-3 font-mono text-xs tracking-wide text-fg/70`,children:k}),f?null:(0,v.jsx)(C,{}),(0,v.jsx)(y,{}),E.status===`live`?(0,v.jsxs)(`div`,{className:`absolute right-3 bottom-3 z-10 flex gap-2`,children:[E.kind===`camera`?(0,v.jsx)(`button`,{type:`button`,className:`h-11 rounded-md px-3 text-sm text-muted shadow-[var(--shadow-border)] hover:text-fg`,onClick:()=>void m(),children:`Flip`}):null,(0,v.jsx)(`button`,{type:`button`,className:`h-11 rounded-md px-3 text-sm text-muted shadow-[var(--shadow-border)] hover:text-fg`,onClick:()=>h(),children:`Change light`})]}):null]})}export{w as SightView};