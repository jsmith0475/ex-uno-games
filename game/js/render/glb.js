// Zero-dependency Binary glTF 2.0 (.glb) Loader for Ex Uno: The Noah Protocol.
// Allows authored Blender .glb ship/station models in game/assets/models/ to replace or augment
// procedural ships in ships.js while preserving zero external npm runtime dependencies.
import * as THREE from 'three';

const COMP_ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const templates = new Map();

function decodeAccessor(gltf, bin, idx) {
  const acc = gltf.accessors[idx], bv = gltf.bufferViews[acc.bufferView];
  const Ctor = COMP_ARRAYS[acc.componentType], comps = TYPE_COMPS[acc.type];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  return new Ctor(bin.buffer, bin.byteOffset + byteOffset, acc.count * comps);
}

async function loadTex(gltf, bin, info, srgb) {
  if (!info) return null;
  const img = gltf.images[gltf.textures[info.index].source];
  const bv = gltf.bufferViews[img.bufferView];
  const slice = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
  const bmp = await createImageBitmap(new Blob([slice], { type: img.mimeType || 'image/png' }));
  const t = new THREE.Texture(bmp);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = false;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export async function parseGLB(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB header');
  let off = 12, gltf = null, bin = new Uint8Array(0);
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const data = new Uint8Array(buf, off + 8, len);
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(data));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  const mats = await Promise.all((gltf.materials || [{}]).map(async m => {
    const pbr = m.pbrMetallicRoughness || {}, base = pbr.baseColorFactor || [1, 1, 1, 1];
    return new THREE.MeshStandardMaterial({
      name: m.name || '',
      color: new THREE.Color(base[0], base[1], base[2]),
      opacity: base[3],
      transparent: base[3] < 0.99 || m.alphaMode === 'BLEND',
      metalness: pbr.metallicFactor != null ? pbr.metallicFactor : 0.6,
      roughness: pbr.roughnessFactor != null ? pbr.roughnessFactor : 0.5,
      map: await loadTex(gltf, bin, pbr.baseColorTexture, true),
      roughnessMap: await loadTex(gltf, bin, pbr.metallicRoughnessTexture, false),
      metalnessMap: await loadTex(gltf, bin, pbr.metallicRoughnessTexture, false),
      normalMap: await loadTex(gltf, bin, m.normalTexture, false),
      emissiveMap: await loadTex(gltf, bin, m.emissiveTexture, true),
      emissive: m.emissiveFactor ? new THREE.Color(...m.emissiveFactor) : new THREE.Color(0, 0, 0),
      emissiveIntensity: m.emissiveFactor ? 1.8 : 0,
    });
  }));
  const meshes = (gltf.meshes || []).map(m => m.primitives.map(p => {
    const g = new THREE.BufferGeometry();
    if (p.attributes.POSITION != null) g.setAttribute('position', new THREE.BufferAttribute(decodeAccessor(gltf, bin, p.attributes.POSITION), 3));
    if (p.attributes.NORMAL != null) g.setAttribute('normal', new THREE.BufferAttribute(decodeAccessor(gltf, bin, p.attributes.NORMAL), 3));
    if (p.attributes.TEXCOORD_0 != null) g.setAttribute('uv', new THREE.BufferAttribute(decodeAccessor(gltf, bin, p.attributes.TEXCOORD_0), 2));
    if (p.indices != null) g.setIndex(new THREE.BufferAttribute(decodeAccessor(gltf, bin, p.indices), 1));
    if (p.attributes.NORMAL == null) g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mats[p.material != null ? p.material : 0]);
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }));
  const node = idx => {
    const nd = gltf.nodes[idx], grp = new THREE.Group();
    grp.name = nd.name || '';
    if (nd.translation) grp.position.set(...nd.translation);
    if (nd.rotation) grp.quaternion.set(...nd.rotation);
    if (nd.scale) grp.scale.set(...nd.scale);
    if (nd.mesh != null) for (const m of meshes[nd.mesh]) grp.add(m.clone());
    if (nd.children) for (const ch of nd.children) grp.add(node(ch));
    return grp;
  };
  const root = new THREE.Group();
  for (const ni of (gltf.scenes?.[gltf.scene || 0]?.nodes || [0])) root.add(node(ni));
  return root;
}

export async function preloadGLB(kind, url) {
  try {
    const loader = new THREE.FileLoader();
    loader.setResponseType('arraybuffer');
    const buf = await loader.loadAsync(url);
    const tpl = await parseGLB(buf);
    templates.set(kind, tpl);
    return tpl;
  } catch {
    return null;
  }
}

export function getGLB(kind) {
  const tpl = templates.get(kind);
  return tpl ? tpl.clone(true) : null;
}
