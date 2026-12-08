// Draws the mission: the far scene (Earth, Sun, Moon, stars; kilometres) and, over it, the near scene (ships,
// station, shots; metres, centred on the craft you are flying so numbers stay small and exact).
import * as THREE from 'three';
import { EffectComposer } from '../../lib/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../lib/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../lib/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../lib/three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../../lib/three/addons/postprocessing/ShaderPass.js';
import { Space, KM } from './space.js';
import { buildEntityMesh } from './ships.js';
import { glowTexture, flare, rand } from './build.js';
import { earthQuat, R_EARTH } from '../physics/earth.js';
import { elements, orbitPoints } from '../physics/orbit.js';

const TEAL = new THREE.Color(0x35f5d0), ORANGE = new THREE.Color(0xff7a2a);
const CAM = {
  carrier: { back: 400, up: 135, look: [0, 12, -120], follow: 2.2, min: 0.45, max: 3.5, near: 4 },
  interceptor: { back: 30, up: 6.5, look: [0, 2.2, -40], follow: 9, min: 0.6, max: 5, near: 0.4 },
  tug: { back: 78, up: 22, look: [0, 4, -60], follow: 7, min: 0.6, max: 5, near: 0.6 },
  lifter: { back: 330, up: 120, look: [0, 10, -160], follow: 4, min: 0.5, max: 4, near: 2 },
};
// the last touch on every frame: subtle edge chromatic dispersion, darker corners and a trace of film grain
const FINISH = { uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmount: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uAmount; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
    void main(){ vec2 d = vUv - 0.5; float r2 = dot(d, d);
      vec2 ca = d * r2 * 0.0045 * uAmount;
      vec4 c = texture2D(tDiffuse, vUv);
      c.r = texture2D(tDiffuse, vUv + ca).r;
      c.b = texture2D(tDiffuse, vUv - ca).b;
      float v = smoothstep(0.95, 0.25, length(d * vec2(1.0, 0.8)));
      c.rgb *= mix(1.0, 0.72 + 0.28 * v, uAmount); c.rgb += (h(gl_FragCoord.xy) - 0.5) * 0.020 * uAmount; gl_FragColor = c; }` };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();

export class View {
  constructor(canvas, { quality = 'high' } = {}) {
    this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    r.setPixelRatio(quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.autoClear = false;
    r.shadowMap.enabled = quality !== 'low';
    r.shadowMap.type = THREE.PCFShadowMap;
    this.space = new Space(quality);
    const s = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 1, 6e5);
    this.sunLight = new THREE.DirectionalLight(0xfff4e2, 2.6);
    this.sunLight.castShadow = quality !== 'low';
    this.sunLight.shadow.mapSize.set(4096, 4096);
    this.shadowR = 0;
    this.earthLight = new THREE.DirectionalLight(0x86b4ff, 0.7);
    s.add(this.sunLight, this.sunLight.target, this.earthLight, this.earthLight.target, new THREE.AmbientLight(0x8899aa, 0.06));
    // Dynamic local lights: aft ring-drive illumination + pooled flash/explosion lights
    this.driveLight = new THREE.PointLight(0x35f5d0, 0, 500, 1.5);
    s.add(this.driveLight);
    this.fxLights = [];
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xffaa55, 0, 1800, 1.5);
      s.add(pl);
      this.fxLights.push(pl);
    }
    this._environment();
    this.objs = new Map();
    this.markers = new Map();
    this.glow = glowTexture(0, 2.2);
    this._fx();
    this._orbitLines();
    // passes: far scene, then near scene over it with a fresh depth buffer, then glow, then tone mapping
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const comp = this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality === 'low' ? 0 : 4 }));
    const far = new RenderPass(this.space.scene, this.space.camera);
    const near = new RenderPass(this.scene, this.camera);
    near.clear = false; near.clearDepth = true;
    comp.addPass(far); comp.addPass(near);
    if (quality !== 'low') { this.bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.3, 0.5, 1.05); comp.addPass(this.bloom); }
    comp.addPass(new OutputPass());
    if (quality !== 'low') { this.finish = new ShaderPass(FINISH); comp.addPass(this.finish); }
    this.camQ = new THREE.Quaternion();
    this.user = { yaw: 0, pitch: 0, zoom: 1 };
    this.mode = 'chase';
    this.map = { yaw: 0.4, pitch: 1.05, dist: 1.9 };
    this.eye = [0, 0, 0];
    this.focusId = null;
    this.shake = 0;
    this.camCue = null;
    this._fov = 55;
    this.resize();
  }

  _environment() {
    // a painted sky the hull reflects: a bright banded Earth below, cold deep space above, a warm terminator
    // glow at the horizon and one hot defined Sun. Structure here is what gives metal its moving highlights.
    const g = new THREE.SphereGeometry(10, 48, 24), col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const y = g.attributes.position.getY(i) / 10, x = g.attributes.position.getX(i) / 10, z = g.attributes.position.getZ(i) / 10;
      const earth = THREE.MathUtils.smoothstep(-y, -0.1, 0.55);          // how much of the blue planet fills this direction
      const horizon = Math.pow(Math.max(0, 1 - Math.abs(y + 0.08) * 3.2), 2) * 0.9;   // warm band where day meets night
      const band = 0.82 + 0.18 * Math.sin(x * 9 + z * 7);               // faint cloud/ocean banding, so the reflection moves
      const sun = Math.pow(Math.max(0, x * 0.72 + y * 0.52 + z * 0.3), 60) * 46;      // the Sun: small, fierce, white
      const space = 0.012 + Math.max(0, y) * 0.02;                      // deep space is not pure black
      col.set([
        space + earth * 0.42 * band + horizon * 0.9 + sun,
        space + earth * 0.62 * band + horizon * 0.62 + sun,
        space * 1.4 + earth * 1.05 * band + horizon * 0.34 + sun * 0.96,
      ], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(es, 0.015).texture;
    this.scene.environmentIntensity = 1.0;
    pm.dispose();
  }

  _fx() {
    // shots: bright streaks
    const N = 400;
    this.shotMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), N);
    this.shotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shotMesh.setColorAt(0, _c.set(1, 1, 1));
    this.shotMesh.frustumCulled = false;
    this.shotMesh.count = 0;
    this.scene.add(this.shotMesh);
    // sparks
    const P = this.P = 1500;
    this.sp = { n: 0, pos: new Float64Array(P * 3), vel: new Float32Array(P * 3), life: new Float32Array(P), max: new Float32Array(P), col: new Float32Array(P * 3) };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(P * 3), 3));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true, toneMapped: false }));
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);
    // flashes
    this.flashes = [];
    for (let i = 0; i < 24; i++) { const f = flare(this.glow, 0xffffff, 1); f.visible = false; this.scene.add(f); this.flashes.push({ s: f, life: 0, max: 1, size: 1, pos: [0, 0, 0], vel: [0, 0, 0] }); }
    this.rng = rand(5);
    // shock rings: a thin bright circle that races outward from a kill
    const rc = document.createElement('canvas'); rc.width = rc.height = 256;
    const rg = rc.getContext('2d'), gr = rg.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.02)'); gr.addColorStop(0.86, 'rgba(255,255,255,0.12)'); gr.addColorStop(0.94, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    rg.fillStyle = gr; rg.fillRect(0, 0, 256, 256);
    const ringTex = new THREE.CanvasTexture(rc);
    this.rings = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.visible = false; m.frustumCulled = false; this.scene.add(m);
      this.rings.push({ m, life: 0, max: 1, size: 1, pos: [0, 0, 0], vel: [0, 0, 0] });
    }
    // wreckage: glowing plates that tumble away and cool
    const D = this.D = 360;
    this.deb = { n: 0, pos: new Float64Array(D * 3), vel: new Float32Array(D * 3), ax: new Float32Array(D * 3), spin: new Float32Array(D), ang: new Float32Array(D),
      size: new Float32Array(D * 3), life: new Float32Array(D), max: new Float32Array(D), base: new Float32Array(D * 3) };
    this.debMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), D);
    this.debMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debMesh.setColorAt(0, _c.set(1, 1, 1));
    this.debMesh.frustumCulled = false; this.debMesh.count = 0;
    this.scene.add(this.debMesh);
    this.pending = [];                                          // effects that go off a moment later
  }

  _orbitLines() {
    const mk = (colour, opacity) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(361 * 3), 3));
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      l.frustumCulled = false;
      this.space.scene.add(l);
      return l;
    };
    this.orbitMine = mk(new THREE.Color(0x35f5d0).multiplyScalar(1.3), 0.85);
    this.orbitTheirs = mk(new THREE.Color(0xffc98a), 0.45);
    this.orbitT = -1;
  }

  resize() {
    const c = this.renderer.domElement, w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight;
    if (this._shifted) { this.camera.clearViewOffset(); this._shifted = false; }
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.w = w; this.h = h;
  }

  reset() {
    for (const o of this.objs.values()) this.scene.remove(o);
    for (const o of this.markers.values()) this.scene.remove(o);
    this.objs.clear(); this.markers.clear();
    this.sp.n = 0; this.sp.life.fill(0);
    for (const f of this.flashes) { f.life = 0; f.s.visible = false; }
    for (const r of this.rings) { r.life = 0; r.m.visible = false; }
    this.deb.life.fill(0); this.debMesh.count = 0; this.pending.length = 0;
    this.focusId = null; this.orbitT = -1;
    this.shake = 0; this.camCue = null;
    if (this._fov !== 55) { this._fov = 55; this.camera.fov = 55; this.camera.updateProjectionMatrix(); }
    if (this.fxLights) for (const pl of this.fxLights) pl.intensity = 0;
    if (this.shotsMesh) this.shotsMesh.count = 0;
    this.user.yaw = this.user.pitch = 0; this.user.zoom = 1;
  }

  // ---------------------------------------------------------------------------------------- effects
  spark(pos, vel, n, colour, speed, life) {
    const s = this.sp, r = this.rng;
    for (let i = 0; i < n; i++) {
      const k = s.n; s.n = (s.n + 1) % this.P;
      const a = r() * 6.283, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), sp = speed * (0.2 + r());
      s.pos[k * 3] = pos[0]; s.pos[k * 3 + 1] = pos[1]; s.pos[k * 3 + 2] = pos[2];
      s.vel[k * 3] = Math.cos(a) * q * sp; s.vel[k * 3 + 1] = Math.sin(a) * q * sp; s.vel[k * 3 + 2] = z * sp;
      s.max[k] = s.life[k] = life * (0.4 + r() * 0.8);
      s.col[k * 3] = colour.r; s.col[k * 3 + 1] = colour.g; s.col[k * 3 + 2] = colour.b;
      s.base = vel;
    }
  }
  flash(pos, vel, size, life, colour) {
    const f = this.flashes.find(x => x.life <= 0) || this.flashes[0];
    f.life = f.max = life; f.size = size; f.pos = pos.slice(); f.vel = vel.slice();
    f.s.material.color.copy(colour).multiplyScalar(3); f.s.visible = true;
  }
  ring(pos, vel, size, life, colour) {
    const r = this.rings.find(x => x.life <= 0) || this.rings[0];
    r.life = r.max = life; r.size = size; r.pos = pos.slice(); r.vel = vel.slice();
    r.m.material.color.copy(colour); r.m.visible = true;
    // each ring lies in its own plane, so no two kills look the same
    r.m.quaternion.setFromUnitVectors(_v.set(0, 0, 1), _v2.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5).normalize());
  }
  debris(pos, vel, n, speed, size, life) {
    const d = this.deb, r = this.rng;
    for (let i = 0; i < n; i++) {
      const k = d.n; d.n = (d.n + 1) % this.D;
      const a = r() * 6.283, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), sp = speed * (0.15 + r() * r());
      for (let j = 0; j < 3; j++) { d.pos[k * 3 + j] = pos[j]; d.base[k * 3 + j] = vel[j]; }
      d.vel[k * 3] = Math.cos(a) * q * sp; d.vel[k * 3 + 1] = Math.sin(a) * q * sp; d.vel[k * 3 + 2] = z * sp;
      _v.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      d.ax[k * 3] = _v.x; d.ax[k * 3 + 1] = _v.y; d.ax[k * 3 + 2] = _v.z;
      d.spin[k] = (r() - 0.5) * 9; d.ang[k] = r() * 6;
      const sz = size * (0.25 + r() * r() * 1.4);
      d.size[k * 3] = sz * (0.4 + r()); d.size[k * 3 + 1] = sz * (0.1 + r() * 0.3); d.size[k * 3 + 2] = sz * (0.5 + r() * 1.2);
      d.max[k] = d.life[k] = life * (0.5 + r() * 0.7);
    }
  }
  /** A ship comes apart: a white core, a fireball, a ring, wreckage, then smaller blasts as it breaks up. */
  explode(pos, vel, big) {
    const s = big ? 1 : 0.16, hot = new THREE.Color(1, 0.85, 0.6), fire = new THREE.Color(1, 0.45, 0.12), white = new THREE.Color(1.6, 1.6, 1.6);
    this.flash(pos, vel, 1500 * s, 0.22, white);
    this.flash(pos, vel, 900 * s, big ? 1.6 : 0.9, hot);
    this.flash(pos, vel, 520 * s, big ? 3.2 : 1.6, fire);
    this.ring(pos, vel, 2600 * s, big ? 2.2 : 1.1, big ? new THREE.Color(0.5, 1.5, 1.35) : new THREE.Color(1.5, 0.95, 0.5));
    this.spark(pos, vel, big ? 500 : 140, new THREE.Color(1, 0.7, 0.35), big ? 150 : 70, big ? 5 : 2.5);
    this.debris(pos, vel, big ? 120 : 34, big ? 90 : 55, big ? 9 : 2.2, big ? 16 : 9);
    if (big) { this.flash(pos, vel, 400, 3, new THREE.Color(0.3, 1, 0.9)); this.spark(pos, vel, 200, new THREE.Color(0.3, 1, 0.9), 60, 6); }
    const n = big ? 6 : 2, r = this.rng;
    for (let i = 0; i < n; i++) {
      const off = [(r() - 0.5) * 420 * s, (r() - 0.5) * 420 * s, (r() - 0.5) * 420 * s];
      this.pending.push({ t: 0.12 + r() * (big ? 1.5 : 0.6), pos: pos.slice(), vel: vel.slice(), off, size: (140 + r() * 260) * s });
    }
  }
  /** React to what happened in the simulation this frame. */
  events(list, mission) {
    for (const ev of list) {
      if (ev.type === 'hit') {
        const e = mission.world.byId(ev.id);
        const c = ev.by === 'raider' ? ORANGE : TEAL;
        this.spark(ev.pos, e ? e.vel : [0, 0, 0], 10, c, e && e.kind === 'lifter' ? 60 : 30, 0.7);
        this.flash(ev.pos, e ? e.vel : [0, 0, 0], e && e.kind === 'lifter' ? 40 : 14, 0.18, c);
        if (e && e === mission.player) this.shake = 0.5;
      } else if (ev.type === 'destroyed') {
        const e = mission.world.byId(ev.id), v = e ? e.vel : [0, 0, 0], big = ev.kind === 'lifter' || (e && e.spec.radius > 60);
        this.explode(ev.pos, v, big);
        this.shake = big ? 0.85 : 1;
        if (big && this.mode === 'chase') this.camCue = { pos: ev.pos.slice(), t: 1.8 };
      } else if (ev.type === 'missileHit') {
        this.explode(ev.pos, [0, 0, 0], false);
        this.shake = Math.max(this.shake, 0.45);
      } else if (ev.type === 'collision') {
        this.spark(ev.pos, [0, 0, 0], 24, ORANGE, 55, 1.1);
        this.flash(ev.pos, [0, 0, 0], 45, 0.25, ORANGE);
        this.shake = Math.max(this.shake, Math.min(1.0, 0.35 + (ev.speed || 0) / 140));
      } else if (ev.type === 'flare') {
        this.flash(ev.pos, [0, 0, 0], 22, 0.18, new THREE.Color(1, 0.88, 0.4));
      } else if (ev.type === 'bump') {
        const e = mission.world.byId(ev.id), v = e ? e.vel : [0, 0, 0];
        this.spark(ev.pos, v, 16, ORANGE, 46, 0.9); this.flash(ev.pos, v, 54, 0.26, ORANGE);
        if (e && e === mission.player) this.shake = Math.min(1.1, 0.4 + (ev.vc || 0) / 120);
      } else if (ev.type === 'breakoff') {
        const e = mission.world.byId(ev.id);
        if (e) { this.flash(e.pos, e.vel, 90, 0.7, ORANGE); this.spark(e.pos, e.vel, 120, new THREE.Color(1, 0.6, 0.2), 50, 2.5); this.debris(e.pos, e.vel, 8, 30, 1.4, 6); }
      }
    }
  }

  // ---------------------------------------------------------------------------------------- one frame
  /**
   * @param {object} mission the running mission (world, entities, player)
   * @param {number} dt real seconds since the last frame
   * @param {object} [o] { title: true } for the slow title-screen camera
   */
  frame(mission, dt, o = {}) {
    const w = mission.world, focus = mission.player, kind = focus.kind;
    const cam = CAM[kind] || CAM.interceptor;
    const origin = focus.pos;
    // --- entities
    for (const e of w.entities) {
      let obj = this.objs.get(e.id);
      const show = (e.alive || e.kind === 'carrier') && !e.hidden;
      if (!obj) {
        if (!show) continue;
        obj = buildEntityMesh(e.spec.model || e.kind, e); if (e.spec.scale) obj.scale.setScalar(e.spec.scale); this.objs.set(e.id, obj); this.scene.add(obj);
        obj.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial && !o.userData.noShadow) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
        const m = flare(this.glow, e.team === 'raider' ? 0xff7a2a : e.team === 'hazard' ? 0xa890ff : (e.kind === 'lifter' || e.kind === 'pod' ? 0x35f5d0 : 0xbfe8ff), 1);
        m.material.sizeAttenuation = false; m.material.depthTest = true;
        this.markers.set(e.id, m); this.scene.add(m);
      }
      obj.visible = show;
      const mk = this.markers.get(e.id);
      if (!show) { mk.visible = false; continue; }
      obj.position.set(e.pos[0] - origin[0], e.pos[1] - origin[1], e.pos[2] - origin[2]);
      obj.quaternion.set(e.q[0], e.q[1], e.q[2], e.q[3]);
      if (obj.userData.update) obj.userData.update(e, dt, w.time);
      // a point of light for craft too far to see as a shape
      const d = obj.position.length();
      mk.position.copy(obj.position);
      const px = e.spec.radius / Math.max(d, 1) * this.h;        // rough size on screen
      mk.visible = px < 5 && e !== focus;
      if (mk.visible) { const s = 0.012 * (e.kind === 'lifter' ? 1.5 : 1); mk.scale.set(s, s, 1); mk.material.opacity = THREE.MathUtils.clamp(1.3 - px / 5, 0.3, 1); }
      // raiders that are breaking off trail sparks
      if (e.alive && e.spec.hull && e.hull < e.spec.hull * 0.4 && d < 6000 && this.rng() < 0.25 * (1 - e.hull / (e.spec.hull * 0.4)) + 0.04) {
        const R = e.spec.radius * 0.5, r = this.rng;
        this.spark([e.pos[0] + (r() - 0.5) * R, e.pos[1] + (r() - 0.5) * R, e.pos[2] + (r() - 0.5) * R], e.vel, 3, _c.set(1, 0.55, 0.2).clone(), 14, 1.1);
      }
      if (e.kind === 'raider' && e.state === 'flee' && this.rng() < 0.5) this.spark(e.pos, e.vel, 2, _c.set(1, 0.5, 0.15).clone(), 12, 1.2);
    }
    // --- camera
    _q.set(focus.q[0], focus.q[1], focus.q[2], focus.q[3]);
    if (this.focusId !== focus.id) { this.focusId = focus.id; this.camQ.copy(_q); this.user.yaw = this.user.pitch = 0; this.user.zoom = 1; }
    this.camQ.slerp(_q, 1 - Math.exp(-dt * cam.follow));
    const c = this.camera;
    if (this.mode === 'map') {
      // high above whatever the scene circles (or above the yard itself), looking down at the whole of the action
      const B = mission.mapBody(), bp = B.pos, rel = B.local ? bp : [origin[0] - bp[0], origin[1] - bp[1], origin[2] - bp[2]];
      const R = Math.hypot(rel[0], rel[1], rel[2]);
      const up = _v.set(rel[0] / R, rel[1] / R, rel[2] / R);
      const m = this.map;
      const pv = mission.primaryState().vel;
      const east = _v2.set(focus.vel[0] - pv[0], focus.vel[1] - pv[1], focus.vel[2] - pv[2]).normalize();
      const north = new THREE.Vector3().crossVectors(up, east).normalize();
      const dir = new THREE.Vector3().copy(up).multiplyScalar(Math.sin(m.pitch)).addScaledVector(east, -Math.cos(m.pitch) * Math.cos(m.yaw)).addScaledVector(north, Math.cos(m.pitch) * Math.sin(m.yaw));
      const D = B.R * m.dist, k = B.local ? 0 : 0.55;
      this.eye = [bp[0] + dir.x * D, bp[1] + dir.y * D, bp[2] + dir.z * D];
      _m.lookAt(new THREE.Vector3(...this.eye), new THREE.Vector3(bp[0] + (B.local ? 0 : rel[0] * k), bp[1] + (B.local ? 0 : rel[1] * k), bp[2] + (B.local ? 0 : rel[2] * k)), up);
      c.quaternion.setFromRotationMatrix(_m);
      c.position.set(this.eye[0] - origin[0], this.eye[1] - origin[1], this.eye[2] - origin[2]);
    } else {
      const u = this.user;
      if (o.title) { u.yaw += dt * 0.04; u.pitch = -0.12; u.zoom = 1.5; }
      const back = cam.back * u.zoom, upd = cam.up * u.zoom;
      // offset behind the craft, swung round by the player's look-around
      // leaving the bay: watch the craft come out of the lit hangar from ahead of it, then cut to the chase view
      const leaving = !o.title && focus.kind !== 'carrier' && (mission.flags.launching || mission.flags.clearUntil > mission.time);
      const off = leaving ? _v.set(back * 0.9, upd * 2.2, -back * 2.4) : _v.set(0, upd, back);
      off.applyAxisAngle(_v2.set(1, 0, 0), -u.pitch).applyAxisAngle(_v2.set(0, 1, 0), u.yaw);
      off.applyQuaternion(leaving ? _q : this.camQ);
      const look = _v2.set(cam.look[0], cam.look[1], cam.look[2]).multiplyScalar(Math.abs(u.yaw) > 0.5 || o.title || leaving ? 0 : 1).applyQuaternion(this.camQ);
      if (this.camCue && !o.title) {
        this.camCue.t -= dt;
        if (this.camCue.t <= 0) this.camCue = null;
        else {
          const toCue = new THREE.Vector3(this.camCue.pos[0] - origin[0], this.camCue.pos[1] - origin[1], this.camCue.pos[2] - origin[2]);
          if (toCue.lengthSq() > 1) look.lerp(toCue.normalize().multiplyScalar(cam.back * 0.45), Math.min(0.65, this.camCue.t * 0.45));
        }
      }
      const wantFov = !o.title && focus.ctl && focus.ctl.boostOn ? 64 : 55;
      if (Math.abs(this._fov - wantFov) > 0.05) {
        this._fov += (wantFov - this._fov) * (1 - Math.exp(-dt * 8));
        c.fov = this._fov;
        c.updateProjectionMatrix();
      }
      const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camQ);
      if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 2.5); const k = this.shake * cam.back * 0.012; off.x += (this.rng() - 0.5) * k; off.y += (this.rng() - 0.5) * k; }
      // the first moments of a launch are seen from inside the hangar gallery, looking down its length as the
      // craft slides out through the open side
      const L = !o.title && mission.flags.launching, car = mission.carrier;
      if (L && L.t < 1.45 && car && car.spec.hangarMouth) {
        const hm = car.spec.hangarMouth, cq = _q.set(car.q[0], car.q[1], car.q[2], car.q[3]);
        off.set(hm[0] + 14, hm[1] - 6.5, hm[2] + 36 - L.t * 5).applyQuaternion(cq);
        off.x += car.pos[0] - origin[0]; off.y += car.pos[1] - origin[1]; off.z += car.pos[2] - origin[2];
        look.set(0, 0, 0); upv.set(0, 1, 0).applyQuaternion(cq);
      }
      c.position.copy(off);
      _m.lookAt(off, look, upv);
      c.quaternion.setFromRotationMatrix(_m);
      this.eye = [origin[0] + off.x, origin[1] + off.y, origin[2] + off.z];
    }
    const near = this.mode === 'map' ? 1000 : cam.near;
    if (c.near !== near) { c.near = near; c.far = this.mode === 'map' ? 4e7 : 6e5; c.updateProjectionMatrix(); }
    // --- lights follow the real Sun and the Earth below
    const sun = w.sun, sl = Math.hypot(sun[0], sun[1], sun[2]);
    // shadows are fitted round the craft being flown: tight for a fighter, wide for a capital ship
    const SR = this.mode === 'map' ? 0 : (focus.spec.radius < 30 ? 70 : Math.max(420, focus.spec.radius * 1.7));
    this.sunLight.position.set(sun[0] / sl, sun[1] / sl, sun[2] / sl).multiplyScalar(SR * 3 + 100);
    if (SR && SR !== this.shadowR && this.sunLight.castShadow) {
      this.shadowR = SR; const sc = this.sunLight.shadow.camera;
      sc.left = sc.bottom = -SR; sc.right = sc.top = SR; sc.near = 1; sc.far = SR * 6 + 200; sc.updateProjectionMatrix();
      this.sunLight.shadow.normalBias = SR / 4096 * 3; this.sunLight.shadow.bias = -0.0004;
    }
    if (this.finish) this.finish.uniforms.uTime.value = w.time % 10;
    const R = Math.hypot(origin[0], origin[1], origin[2]);
    const down = _v.set(-origin[0] / R, -origin[1] / R, -origin[2] / R);
    const lit = THREE.MathUtils.clamp(-(down.x * sun[0] + down.y * sun[1] + down.z * sun[2]) / sl * 1.5 + 0.35, 0.05, 1);
    this.earthLight.position.copy(down).multiplyScalar(1000);
    this.earthLight.intensity = 0.9 * lit;
    this.scene.environmentIntensity = 0.4 + 0.72 * lit;
    _q.setFromUnitVectors(_v2.set(0, -1, 0), down);
    this.scene.environmentRotation.setFromQuaternion(_q);
    // --- shots
    let n = 0;
    const sm = this.shotMesh;
    for (const s of w.shots) {
      if (n >= 400) break;
      const rel = _v.set(s.pos[0] - origin[0], s.pos[1] - origin[1], s.pos[2] - origin[2]);
      const dir = _v2.set(s.vel[0] - focus.vel[0], s.vel[1] - focus.vel[1], s.vel[2] - focus.vel[2]);
      const sp = dir.length(); dir.multiplyScalar(1 / (sp || 1));
      _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      const dist = rel.distanceTo(c.position), th = Math.max(s.kind === 'raider' ? 0.9 : 0.35, dist * 0.0016);
      _m.compose(rel, _q, new THREE.Vector3(th, th, s.kind === 'raider' ? 46 : 60));
      sm.setMatrixAt(n, _m);
      sm.setColorAt(n, s.pdc ? _c.setRGB(1.8, 3.8, 4.2) : s.kind === 'raider' ? _c.setRGB(4, 1.4, 0.3) : _c.setRGB(0.9, 4, 3.4));
      n++;
    }
    for (const m of w.missiles || []) {
      if (n >= 400) break;
      const rel = _v.set(m.pos[0] - origin[0], m.pos[1] - origin[1], m.pos[2] - origin[2]);
      const dir = _v2.set(m.dir[0], m.dir[1], m.dir[2]).normalize();
      _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      const dist = rel.distanceTo(c.position), th = Math.max(0.8, dist * 0.0028);
      _m.compose(rel, _q, new THREE.Vector3(th, th, 26));
      sm.setMatrixAt(n, _m);
      sm.setColorAt(n, m.team === 'raider' ? _c.setRGB(4.5, 1.2, 0.2) : _c.setRGB(0.6, 4.5, 3.8));
      n++;
      if (this.rng() < 0.7) this.spark(m.pos, m.vel, 1, _c.set(1, 0.75, 0.35).clone(), 16, 0.45);
    }
    for (const fl of w.flares || []) {
      if (this.rng() < 0.85) this.spark(fl.pos, fl.vel, 1, _c.set(1, 0.9, 0.45).clone(), 20, 0.55);
    }
    sm.count = n; sm.instanceMatrix.needsUpdate = true; if (sm.instanceColor) sm.instanceColor.needsUpdate = true;
    // --- sparks and flashes drift with the craft they came from
    const s = this.sp, pa = this.sparks.geometry.attributes.position, ca = this.sparks.geometry.attributes.color;
    const fv = focus.vel;
    for (let k = 0; k < this.P; k++) {
      if (s.life[k] <= 0) { pa.setXYZ(k, 0, 0, 1e9); continue; }
      s.life[k] -= dt;
      // sparks are kept relative to the craft you fly, which is good enough for a few seconds
      s.pos[k * 3] += (s.vel[k * 3]) * dt + (s.base ? (s.base[0] - fv[0]) * dt : 0) + fv[0] * dt;
      s.pos[k * 3 + 1] += (s.vel[k * 3 + 1]) * dt + (s.base ? (s.base[1] - fv[1]) * dt : 0) + fv[1] * dt;
      s.pos[k * 3 + 2] += (s.vel[k * 3 + 2]) * dt + (s.base ? (s.base[2] - fv[2]) * dt : 0) + fv[2] * dt;
      const a = Math.max(0, s.life[k] / s.max[k]);
      pa.setXYZ(k, s.pos[k * 3] - origin[0], s.pos[k * 3 + 1] - origin[1], s.pos[k * 3 + 2] - origin[2]);
      ca.setXYZ(k, s.col[k * 3] * a * 2, s.col[k * 3 + 1] * a * 2, s.col[k * 3 + 2] * a * 2);
    }
    pa.needsUpdate = true; ca.needsUpdate = true;
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      for (let k = 0; k < 3; k++) f.pos[k] += f.vel[k] * dt;
      const a = Math.max(0, f.life / f.max);
      f.s.visible = a > 0;
      f.s.position.set(f.pos[0] - origin[0], f.pos[1] - origin[1], f.pos[2] - origin[2]);
      f.s.scale.setScalar(f.size * (1.4 - a * 0.6));
      f.s.material.opacity = a;
    }
    // Dynamic local lights from focused ship drives + brightest active flashes
    if (this.driveLight) {
      const thr = focus.throttle || 0, boosting = focus.ctl && focus.ctl.boostOn;
      _v.set(0, 0, (focus.spec.radius || 20) * 0.85).applyQuaternion(_q.set(focus.q[0], focus.q[1], focus.q[2], focus.q[3]));
      this.driveLight.position.copy(_v);
      this.driveLight.distance = Math.max(120, (focus.spec.radius || 20) * (boosting ? 6.5 : 4.5));
      this.driveLight.intensity = thr > 0.02 || boosting ? 1.8 + thr * 6.5 + (boosting ? 4.5 : 0) : 0.6;
    }
    if (this.fxLights) {
      const activeFlashes = this.flashes.filter(f => f.life > 0).sort((a, b) => b.size * (b.life / b.max) - a.size * (a.life / a.max));
      for (let i = 0; i < this.fxLights.length; i++) {
        const pl = this.fxLights[i], fl = activeFlashes[i];
        if (fl) {
          const a = Math.max(0, fl.life / fl.max);
          pl.position.copy(fl.s.position);
          pl.color.copy(fl.s.material.color);
          pl.intensity = a * Math.min(18, fl.size * 0.035);
          pl.distance = Math.max(250, fl.size * 2.5);
        } else {
          pl.intensity = 0;
        }
      }
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      for (let k = 0; k < 3; k++) r.pos[k] += r.vel[k] * dt;
      const a = Math.max(0, r.life / r.max), u = 1 - a;
      r.m.visible = a > 0;
      r.m.position.set(r.pos[0] - origin[0], r.pos[1] - origin[1], r.pos[2] - origin[2]);
      r.m.scale.setScalar(r.size * (0.04 + 0.96 * (1 - (1 - u) * (1 - u))));
      r.m.material.opacity = a * a;
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const q = this.pending[i];
      for (let k = 0; k < 3; k++) q.pos[k] += q.vel[k] * dt;
      if ((q.t -= dt) > 0) continue;
      const at = [q.pos[0] + q.off[0], q.pos[1] + q.off[1], q.pos[2] + q.off[2]];
      this.flash(at, q.vel, q.size, 0.5, _c.set(1, 0.8, 0.5).clone());
      this.spark(at, q.vel, 40, _c.set(1, 0.6, 0.25).clone(), 50, 1.6);
      this.pending.splice(i, 1);
    }
    const db = this.deb, dm = this.debMesh; let dn = 0;
    for (let k = 0; k < this.D; k++) {
      if (db.life[k] <= 0) continue;
      db.life[k] -= dt; db.ang[k] += db.spin[k] * dt;
      for (let j = 0; j < 3; j++) db.pos[k * 3 + j] += (db.vel[k * 3 + j] + db.base[k * 3 + j]) * dt;
      const a = Math.max(0, db.life[k] / db.max[k]), heat = Math.max(0, (a - 0.55) / 0.45);
      _q.setFromAxisAngle(_v.set(db.ax[k * 3], db.ax[k * 3 + 1], db.ax[k * 3 + 2]), db.ang[k]);
      const sh = Math.min(1, a * 6);                           // shrink away at the very end rather than pop
      _m.compose(_v2.set(db.pos[k * 3] - origin[0], db.pos[k * 3 + 1] - origin[1], db.pos[k * 3 + 2] - origin[2]), _q, _v.set(db.size[k * 3] * sh, db.size[k * 3 + 1] * sh, db.size[k * 3 + 2] * sh));
      dm.setMatrixAt(dn, _m);
      dm.setColorAt(dn, _c.setRGB(0.07 + heat * heat * 3.2, 0.075 + heat * heat * 1.3, 0.085 + heat * heat * heat * 0.5));
      dn++;
    }
    dm.count = dn; dm.instanceMatrix.needsUpdate = true; if (dm.instanceColor) dm.instanceColor.needsUpdate = true;
    // --- orbit lines, far scene
    if (w.time - this.orbitT > 0.5 || w.time < this.orbitT) {
      this.orbitT = w.time;
      this._orbit(this.orbitMine, focus, mission);
      this._orbit(this.orbitTheirs, mission.station, mission);
    }
    if (o.title || mission.primaryState().far) this.orbitTheirs.visible = this.orbitMine.visible = false;
    else if (this.mode !== 'map' && focus.kind !== 'carrier') this.orbitTheirs.visible = false;
    // on the title the ship sits to the right of the words
    if (o.title && !this._shifted) { c.setViewOffset(this.w, this.h, -this.w * 0.2, -this.h * 0.04, this.w, this.h); this._shifted = true; }
    else if (!o.title && this._shifted) { c.clearViewOffset(); this._shifted = false; }
    // --- adaptive quality governor (keeps 60 fps smooth on integrated GPUs)
    if (dt > 0 && dt < 0.25) {
      this._emaMs = this._emaMs ? this._emaMs * 0.92 + dt * 1000 * 0.08 : dt * 1000;
      this._govCd = (this._govCd || 0) - dt;
      if (this._govCd <= 0 && this.quality !== 'low') {
        const curPr = this.renderer.getPixelRatio();
        if (this._emaMs > 22 && curPr > 1.0) {
          this.renderer.setPixelRatio(Math.max(1.0, curPr * 0.75));
          this.resize();
          this._govCd = 3.0;
        }
      }
    }
    // --- draw
    this.space.update(this.eye, c.quaternion, c.fov, c.aspect, earthQuat(w.t), w.sun, w.moon, w.time);
    this.composer.render();
  }

  _orbit(line, e, mission) {
    const p = mission.primaryState(), c = p.pos;
    const el = elements([e.pos[0] - c[0], e.pos[1] - c[1], e.pos[2] - c[2]], [e.vel[0] - p.vel[0], e.vel[1] - p.vel[1], e.vel[2] - p.vel[2]], p.mu);
    if (!(el.e < 1) || !(el.a > 0)) { line.visible = false; return; }
    line.visible = true;
    const pts = orbitPoints(el, 360), a = line.geometry.attributes.position;
    for (let i = 0; i <= 360; i++) a.setXYZ(i, (pts[i][0] + c[0]) * KM, (pts[i][1] + c[1]) * KM, (pts[i][2] + c[2]) * KM);
    a.needsUpdate = true;
  }

  /** Where a geocentric point lands on screen: { x, y, front } in pixels. */
  project(pos) {
    const o = this.objs.get(this.focusId), c = this.camera;
    _v.set(pos[0] - this._ox, pos[1] - this._oy, pos[2] - this._oz);
    _v.applyMatrix4(c.matrixWorldInverse);
    const front = _v.z < 0;
    _v.applyMatrix4(c.projectionMatrix);
    return { x: (_v.x * 0.5 + 0.5) * this.w, y: (-_v.y * 0.5 + 0.5) * this.h, front };
  }
  /** Call once per frame after frame(): fixes the origin used by project(). */
  setOrigin(p) { this._ox = p[0]; this._oy = p[1]; this._oz = p[2]; this.camera.updateMatrixWorld(); this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert(); }
}
