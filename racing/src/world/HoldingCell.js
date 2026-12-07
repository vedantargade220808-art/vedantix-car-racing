import * as THREE from 'three';

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function concreteTexture(base, mortar) {
  const texture = canvasTexture(256, 256, (ctx, width, height) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    let seed = 127881;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 4200; i++) {
      const value = i % 2 ? '255,255,244' : '30,39,42';
      ctx.fillStyle = `rgba(${value},${random() * 0.14})`;
      ctx.fillRect(random() * width, random() * height, 1 + random() * 8, 1 + random() * 3);
    }
    if (mortar) {
      ctx.strokeStyle = 'rgba(33,43,44,.22)';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      for (let row = 0; row < 4; row++) {
        const y = row * 64 + 0.7;
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        for (let x = row % 2 ? 32 : 0; x <= 256; x += 64) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 64);
        }
      }
      ctx.stroke();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createHoldingCell() {
  const scene = new THREE.Scene();
  scene.name = 'City police holding cell interior';
  scene.background = new THREE.Color(0x171c1c);
  const camera = new THREE.PerspectiveCamera(53, 1, 0.055, 38);
  const cellPosition = new THREE.Vector3(-0.75, 0, -1.72);
  const concrete = concreteTexture('#a4aaa3', true);
  const ground = concreteTexture('#4d5758', false);
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b353b, metalness: 0.46, roughness: 0.56 });
  const steelEdge = new THREE.MeshStandardMaterial({ color: 0x666f72, metalness: 0.55, roughness: 0.37 });
  const bedPaint = new THREE.MeshStandardMaterial({ color: 0x425447, roughness: 0.72, metalness: 0.19 });
  const bedLinen = new THREE.MeshStandardMaterial({ color: 0x6e7b64, roughness: 1 });
  const pillowLinen = new THREE.MeshStandardMaterial({ color: 0xb5b4a0, roughness: 0.96 });
  const tubes = new THREE.MeshStandardMaterial({ color: 0xe2ead8, emissive: 0xecedcb, emissiveIntensity: 1.55 });

  function box(parent, width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function wall(width, height, x, y, z, angle, base, repeatX, repeatY) {
    const map = base.clone();
    map.repeat.set(repeatX, repeatY);
    map.needsUpdate = true;
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.92, side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    panel.position.set(x, y, z);
    panel.rotation.y = angle;
    panel.receiveShadow = true;
    scene.add(panel);
    return panel;
  }

  const floor = wall(7.2, 10.5, 0, 0, 0.8, 0, ground, 5, 6);
  floor.rotation.x = -Math.PI / 2;
  const ceiling = wall(7.2, 10.5, 0, 2.96, 0.8, 0, concrete, 3, 4);
  ceiling.rotation.x = Math.PI / 2;
  wall(7.2, 3, 0, 1.5, -4.2, 0, concrete, 2.6, 1.3);
  wall(7.2, 3, 0, 1.5, 5.5, Math.PI, concrete, 2.6, 1.3);
  for (const side of [-1, 1]) {
    wall(9.7, 3, side * 3.55, 1.5, 0.65, Math.PI / 2, concrete, 3.6, 1.3);
    wall(4.95, 3, side * 2.08, 1.5, -1.72, Math.PI / 2, concrete, 1.8, 1.3);
    const baseboard = box(scene, 0.1, 0.13, 4.94, side * 2.03, 0.065, -1.72, steel);
    baseboard.name = 'Cell wall skirting';
  }

  // Welded steel panels flank a sliding center door.
  const gateZ = 0.71;
  for (const x of [-2.04, -0.61, 0.61, 2.04]) box(scene, 0.105, 2.72, 0.13, x, 1.36, gateZ, steelEdge);
  const barGeometry = new THREE.CylinderGeometry(0.026, 0.026, 2.49, 10);
  function bar(parent, x, z) {
    const mesh = new THREE.Mesh(barGeometry, steel);
    mesh.position.set(x, 1.33, z);
    parent.add(mesh);
  }
  for (const direction of [-1, 1]) {
    for (let i = 0; i < 7; i++) bar(scene, direction * (0.75 + i * 0.195), gateZ);
    for (const y of [0.11, 1.1, 2.58]) box(scene, 1.41, 0.07, 0.086, direction * 1.32, y, gateZ, steel);
  }
  box(scene, 4.24, 0.16, 0.17, 0, 2.69, gateZ + 0.1, steelEdge);
  box(scene, 4.24, 0.07, 0.2, 0, 0.035, gateZ + 0.09, steel);
  const door = new THREE.Group();
  door.name = 'Sliding cell gate';
  scene.add(door);
  for (let i = -2; i <= 2; i++) bar(door, i * 0.185, gateZ + 0.12);
  for (const x of [-0.57, 0.57]) box(door, 0.07, 2.56, 0.08, x, 1.34, gateZ + 0.12, steelEdge);
  for (const y of [0.1, 1.09, 2.58]) box(door, 1.17, 0.075, 0.08, 0, y, gateZ + 0.12, steelEdge);
  box(door, 0.17, 0.23, 0.11, -0.48, 1.09, gateZ + 0.16, steel);
  box(door, 0.04, 0.13, 0.04, -0.48, 1.09, gateZ + 0.22, steelEdge);

  // Cot and folded blanket along the back wall.
  const bedX = 1.43;
  const bedZ = -2.65;
  box(scene, 0.88, 0.09, 2.12, bedX, 0.38, bedZ, bedPaint);
  for (const z of [bedZ - 0.92, bedZ + 0.92]) {
    for (const x of [bedX - 0.35, bedX + 0.35]) box(scene, 0.053, 0.36, 0.053, x, 0.18, z, steel);
    box(scene, 0.79, 0.06, 0.042, bedX, 0.18, z, steel);
  }
  box(scene, 0.82, 0.095, 2.04, bedX, 0.46, bedZ, bedLinen);
  box(scene, 0.72, 0.085, 0.39, bedX, 0.54, bedZ - 0.73, pillowLinen).rotation.y = 0.05;
  box(scene, 0.81, 0.04, 0.57, bedX, 0.53, bedZ + 0.66, bedPaint);

  // Stainless wash basin and pipework along the opposite wall.
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.16, 0.14, 24), steelEdge);
  basin.position.set(-1.65, 0.84, -3.32);
  scene.add(basin);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.012, 24), steel);
  bowl.position.set(-1.65, 0.915, -3.32);
  scene.add(bowl);
  box(scene, 0.055, 0.5, 0.055, -1.65, 0.52, -3.32, steelEdge);
  box(scene, 0.028, 0.14, 0.032, -1.65, 0.97, -3.52, steelEdge);
  box(scene, 0.028, 0.028, 0.11, -1.65, 1.025, -3.49, steelEdge);

  const placard = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.35), new THREE.MeshBasicMaterial({
    map: canvasTexture(640, 140, (ctx, width, height) => {
      ctx.fillStyle = '#273e43';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#9ab0ad';
      ctx.lineWidth = 3;
      ctx.strokeRect(12, 12, width - 24, height - 24);
      ctx.fillStyle = '#e6ece0';
      ctx.font = '700 48px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('HOLDING CELL', width / 2, 68);
      ctx.font = '700 19px Arial';
      ctx.fillText('CITY POLICE', width / 2, 105);
    }),
  }));
  placard.position.set(0.76, 2.2, -4.18);
  scene.add(placard);

  scene.add(new THREE.HemisphereLight(0xd6e6f2, 0x555346, 1.15));
  for (const [x, z, power, color] of [[0, -2.15, 15, 0xe5eddf], [0.72, 2.65, 24, 0xffebc8]]) {
    box(scene, 1.06, 0.1, 0.29, x, 2.87, z, steel);
    box(scene, 0.94, 0.035, 0.21, x, 2.805, z, tubes);
    const light = new THREE.PointLight(color, power, 9, 2);
    light.position.set(x, 2.57, z);
    scene.add(light);
  }
  const glare = new THREE.DirectionalLight(0x9cbfd4, 1.25);
  glare.position.set(2.05, 2.35, 2.4);
  glare.target.position.copy(cellPosition);
  scene.add(glare, glare.target);

  return { scene, camera, door, cellPosition };
}
