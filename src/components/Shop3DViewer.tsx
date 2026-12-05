import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { DashboardAreaBatch, DashboardAreaSummary, NavSection, ShopSettings } from '../types';

export interface RackProductItem {
  productId: number;
  name: string;
  sku: string;
  npkGrade: string;
  unit: string;
  totalQty: number;
  reorderLevel: number;
  areaId: number | null;
  areaName: string;
  areaCode: string;
  isSample: boolean;
  batches: DashboardAreaBatch[];
  status: 'empty' | 'low' | 'medium' | 'full';
  fillRatio: number; // 0 to 1
}

interface Shop3DViewerProps {
  settings: ShopSettings;
  areas: DashboardAreaSummary[];
  racks: RackProductItem[];
  selectedProductId: number | null;
  selectedAreaId: number | null;
  onSelectProduct: (productId: number) => void;
  onSelectArea: (areaId: number | null) => void;
  onNavigate: (section: NavSection) => void;
  reducedMotion: boolean;
  theme?: 'dark' | 'light';
}

function makeSignTexture(shopName: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.5, '#facc15');
  grad.addColorStop(1, '#fde047');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopName.toUpperCase(), canvas.width / 2, 74);

  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRackLabelTexture(name: string, qtyText: string, status: RackProductItem['status']): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(6, 18, 26, 0.92)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const accent =
    status === 'empty'
      ? '#fb7185'
      : status === 'low'
      ? '#fbbf24'
      : status === 'medium'
      ? '#22d3ee'
      : '#a3e635';

  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'center';
  const shortName = name.replace('[SAMPLE] ', '').slice(0, 22);
  ctx.fillText(shortName, canvas.width / 2, 46);

  ctx.fillStyle = accent;
  ctx.font = 'bold 34px monospace';
  const badge = status.toUpperCase();
  ctx.fillText(`${badge} • ${qtyText}`, canvas.width / 2, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const AREA_CAMERA_TARGETS: Record<string, { yaw: number; pitch: number; dist: number; tx: number; tz: number }> = {
  all: { yaw: 0.35, pitch: 0.42, dist: 16.5, tx: 0, tz: 0 },
  shop_floor: { yaw: 0.08, pitch: 0.28, dist: 10.8, tx: -1.8, tz: 1.5 },
  storage_room: { yaw: -0.52, pitch: 0.35, dist: 11.2, tx: 2.2, tz: 1.2 },
  warehouse: { yaw: 0.65, pitch: 0.44, dist: 12.8, tx: 0.4, tz: -3.2 },
  receiving: { yaw: -0.78, pitch: 0.38, dist: 11.5, tx: 5.5, tz: 3.4 },
};

export const Shop3DViewer: React.FC<Shop3DViewerProps> = ({
  settings,
  areas,
  racks,
  selectedProductId,
  selectedAreaId,
  onSelectProduct,
  onSelectArea,
  onNavigate,
  reducedMotion,
  theme = 'dark',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [autoMove, setAutoMove] = useState(!reducedMotion);
  const [webglError, setWebglError] = useState(false);

  // Camera spherical orbit state stored in ref for smooth 60fps animation
  const camStateRef = useRef({
    yaw: 0.32,
    pitch: 0.4,
    dist: 16.2,
    tx: 0,
    tz: 0,
    targetYaw: 0.32,
    targetPitch: 0.4,
    targetDist: 16.2,
    targetTx: 0,
    targetTz: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    movedDist: 0,
  });

  const autoMoveRef = useRef(autoMove);
  useEffect(() => {
    autoMoveRef.current = autoMove && !reducedMotion;
  }, [autoMove, reducedMotion]);

  const onSelectProductRef = useRef(onSelectProduct);
  useEffect(() => {
    onSelectProductRef.current = onSelectProduct;
  }, [onSelectProduct]);

  // Smoothly focus camera when user picks an area tab
  useEffect(() => {
    const area = areas.find((a) => a.id === selectedAreaId);
    const preset = area ? AREA_CAMERA_TARGETS[area.code] || AREA_CAMERA_TARGETS.all : AREA_CAMERA_TARGETS.all;
    camStateRef.current.targetYaw = preset.yaw;
    camStateRef.current.targetPitch = preset.pitch;
    camStateRef.current.targetDist = preset.dist;
    camStateRef.current.targetTx = preset.tx;
    camStateRef.current.targetTz = preset.tz;
  }, [selectedAreaId, areas]);

  // Precompute rack coordinates inside the 3D shop based on area + index
  const rackPlacements = useMemo(() => {
    const byArea = new Map<string, RackProductItem[]>();
    for (const r of racks) {
      const code = r.areaCode || 'warehouse';
      const arr = byArea.get(code) || [];
      arr.push(r);
      byArea.set(code, arr);
    }

    const out: Array<{ rack: RackProductItem; x: number; z: number; rotY: number }> = [];
    for (const [code, list] of byArea.entries()) {
      list.forEach((rack, idx) => {
        if (code === 'shop_floor') {
          // Inside Left Bay behind the billing counter
          out.push({ rack, x: -3.2 + (idx % 3) * 1.9, z: -0.6 - Math.floor(idx / 3) * 1.6, rotY: 0 });
        } else if (code === 'storage_room') {
          // Inside Right Bay
          out.push({ rack, x: 1.5 + (idx % 3) * 1.8, z: -0.4 - Math.floor(idx / 3) * 1.6, rotY: 0 });
        } else if (code === 'receiving') {
          // Front-right roadside unloading pad
          out.push({ rack, x: 5.2 + (idx % 2) * 1.9, z: 2.2 + Math.floor(idx / 2) * 1.6, rotY: -Math.PI / 6 });
        } else {
          // Back Warehouse / Godown
          out.push({ rack, x: -3.4 + (idx % 4) * 2.25, z: -3.6 - Math.floor(idx / 4) * 1.8, rotY: 0 });
        }
      });
    }
    return out;
  }, [racks]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 430;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const isLight = theme === 'light';
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isLight ? '#dff3f7' : '#040c14');
    scene.fog = new THREE.FogExp2(isLight ? '#dff3f7' : '#040c14', isLight ? 0.012 : 0.022);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);

    // Lighting
    const ambient = new THREE.AmbientLight(isLight ? '#ffffff' : '#b8e6f0', isLight ? 1.15 : 0.85);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight('#ffffff', isLight ? 1.45 : 1.25);
    dirLight.position.set(10, 18, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);

    const cyanGlow = new THREE.PointLight('#22d3ee', isLight ? 0.9 : 2.2, 22);
    cyanGlow.position.set(-4, 4.5, 4);
    scene.add(cyanGlow);

    const limeGlow = new THREE.PointLight('#a3e635', isLight ? 0.8 : 1.8, 22);
    limeGlow.position.set(4, 4.2, -3);
    scene.add(limeGlow);

    // Ground & Holographic Grid
    const groundMat = new THREE.MeshStandardMaterial({ color: isLight ? '#cde6e0' : '#0b1822', roughness: 0.9 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(48, 32, isLight ? '#0284c7' : '#22d3ee', isLight ? '#99c5cc' : '#0e3442');
    grid.position.y = 0.01;
    scene.add(grid);

    // Front Jharasangam Village Road
    const roadMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
    const road = new THREE.Mesh(new THREE.BoxGeometry(36, 0.06, 4.4), roadMat);
    road.position.set(0, 0.03, 6.2);
    scene.add(road);

    for (let dx = -14; dx <= 14; dx += 3.2) {
      const dash = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.07, 0.16),
        new THREE.MeshBasicMaterial({ color: '#e2e8f0' })
      );
      dash.position.set(dx, 0.04, 6.2);
      scene.add(dash);
    }

    // Shop Concrete Floor Slab
    const slabMat = new THREE.MeshStandardMaterial({ color: '#1e2c38', roughness: 0.8 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.18, 9.2), slabMat);
    slab.position.set(0, 0.09, -1.2);
    slab.receiveShadow = true;
    scene.add(slab);

    // Glowing holographic perimeter border around shop slab
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(12.25, 0.2, 9.25));
    const borderLine = new THREE.LineSegments(
      borderGeo,
      new THREE.LineBasicMaterial({ color: '#22d3ee' })
    );
    borderLine.position.copy(slab.position);
    scene.add(borderLine);

    // Back & Side Corrugated Metal Walls (open front so user sees directly inside at racks!)
    const wallMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.35, roughness: 0.65 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(11.8, 3.6, 0.16), wallMat);
    backWall.position.set(0, 1.9, -5.6);
    backWall.castShadow = true;
    scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 8.8), wallMat);
    leftWall.position.set(-5.85, 1.9, -1.2);
    leftWall.castShadow = true;
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 8.8), wallMat);
    rightWall.position.set(5.85, 1.9, -1.2);
    rightWall.castShadow = true;
    scene.add(rightWall);

    // Center Steel Pillar between Left Bay & Right Bay (from real shop photo)
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.5, roughness: 0.4 });
    const centerPillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.5, 0.22), pillarMat);
    centerPillar.position.set(-0.2, 1.85, 3.1);
    scene.add(centerPillar);

    // Sloped Corrugated Roof (angled slightly higher in front & translucent-light so interior stays visible)
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.45,
      roughness: 0.5,
      transparent: true,
      opacity: 0.48,
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.12, 9.6), roofMat);
    roof.position.set(0, 4.15, -1.2);
    roof.rotation.x = 0.08;
    scene.add(roof);

    // Blue Fascia Header Beam + Golden-Yellow HARI HARA FERTILIZERS Signboard
    const blueBeam = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 0.38, 0.24),
      new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#0369a1', emissiveIntensity: 0.3 })
    );
    blueBeam.position.set(0, 3.55, 3.35);
    scene.add(blueBeam);

    const signTex = makeSignTexture(settings.shop_name, 'SEEDS • FERTILIZERS • PESTICIDES');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 1.08, 0.14),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: '#facc15',
        emissiveMap: signTex,
        emissiveIntensity: 0.25,
      })
    );
    signBoard.position.set(0, 4.28, 3.42);
    scene.add(signBoard);

    // Left Bay Counter Desk (matching real photo)
    const counterBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.05, 0.85),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 })
    );
    counterBase.position.set(-3.4, 0.7, 2.0);
    counterBase.castShadow = true;
    scene.add(counterBase);

    // Right Bay Customer Bench + Orange Water Cooler (matching real photo)
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.45, 0.55),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1' })
    );
    bench.position.set(4.5, 0.4, 2.0);
    scene.add(bench);

    const cooler = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.55, 16),
      new THREE.MeshStandardMaterial({ color: '#f97316' })
    );
    cooler.position.set(4.8, 0.9, 2.0);
    scene.add(cooler);

    // Receiving Delivery Truck (gently moves/parks at Receiving Apron)
    const truckGroup = new THREE.Group();
    const truckBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 1.2, 1.15),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0' })
    );
    truckBody.position.set(0, 0.85, 0);
    truckBody.castShadow = true;
    truckGroup.add(truckBody);

    const truckCab = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.95, 1.1),
      new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0284c7', emissiveIntensity: 0.2 })
    );
    truckCab.position.set(-1.45, 0.72, 0);
    truckGroup.add(truckCab);
    truckGroup.position.set(7.6, 0, 3.6);
    scene.add(truckGroup);

    // Pulsing GPS Ring under the shop
    const gpsRing = new THREE.Mesh(
      new THREE.RingGeometry(6.8, 7.05, 48),
      new THREE.MeshBasicMaterial({ color: '#a3e635', side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    gpsRing.rotation.x = -Math.PI / 2;
    gpsRing.position.set(0, 0.04, -0.5);
    scene.add(gpsRing);

    // Interactive 3D Inventory Racks!
    const clickableMeshes: THREE.Object3D[] = [];
    const lowPulseMaterials: THREE.MeshStandardMaterial[] = [];

    const frameMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.6, roughness: 0.35 });
    const shelfMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.3, roughness: 0.7 });

    for (const item of rackPlacements) {
      const { rack, x, z, rotY } = item;
      const isSelected = rack.productId === selectedProductId;

      const rackGroup = new THREE.Group();
      rackGroup.position.set(x, 0.18, z);
      rackGroup.rotation.y = rotY;
      rackGroup.userData = { productId: rack.productId };

      // 4 vertical rack posts
      const postGeo = new THREE.BoxGeometry(0.08, 2.35, 0.08);
      for (const px of [-0.72, 0.72]) {
        for (const pz of [-0.42, 0.42]) {
          const post = new THREE.Mesh(postGeo, frameMat);
          post.position.set(px, 1.18, pz);
          rackGroup.add(post);
        }
      }

      // 3 horizontal shelf planks
      const shelfYs = [0.22, 1.0, 1.78];
      for (const sy of shelfYs) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.9), shelfMat);
        plank.position.set(0, sy, 0);
        rackGroup.add(plank);
      }

      // Base status light strip
      const statusColor =
        rack.status === 'empty'
          ? '#fb7185'
          : rack.status === 'low'
          ? '#fbbf24'
          : rack.status === 'medium'
          ? '#22d3ee'
          : '#a3e635';

      const stripMat = new THREE.MeshStandardMaterial({
        color: statusColor,
        emissive: statusColor,
        emissiveIntensity: isSelected ? 1.2 : 0.65,
      });
      if (rack.status === 'empty' || rack.status === 'low') {
        lowPulseMaterials.push(stripMat);
      }
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.96), stripMat);
      strip.position.set(0, 0.04, 0);
      rackGroup.add(strip);

      // Selection highlight frame
      if (isSelected) {
        const selEdges = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 2.5, 1.08)),
          new THREE.LineBasicMaterial({ color: '#a3e635' })
        );
        selEdges.position.set(0, 1.25, 0);
        rackGroup.add(selEdges);
      }

      // Visual Bags / Bottles on Shelves: 12 total slots (3 shelves x 4 slots)
      const filledSlots =
        rack.totalQty <= 0 ? 0 : Math.max(1, Math.min(12, Math.round(rack.fillRatio * 12)));

      const isLiquid = rack.unit.toLowerCase() === 'l' || rack.unit.toLowerCase() === 'ml';
      const bagColor =
        rack.status === 'low'
          ? '#f59e0b'
          : rack.status === 'medium'
          ? '#06b6d4'
          : '#10b981';

      const itemMat = new THREE.MeshStandardMaterial({
        color: bagColor,
        emissive: bagColor,
        emissiveIntensity: 0.16,
        roughness: 0.55,
      });
      const emptyWireMat = new THREE.LineBasicMaterial({
        color: '#fb7185',
        transparent: true,
        opacity: 0.42,
      });

      let slotIndex = 0;
      for (const sy of shelfYs) {
        for (const bx of [-0.48, -0.16, 0.16, 0.48]) {
          if (slotIndex < filledSlots) {
            if (isLiquid) {
              const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.44, 10), itemMat);
              bottle.position.set(bx, sy + 0.25, 0);
              bottle.castShadow = true;
              bottle.userData = { productId: rack.productId };
              rackGroup.add(bottle);
              clickableMeshes.push(bottle);
            } else {
              const bag = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.52), itemMat);
              bag.position.set(bx, sy + 0.21, 0);
              bag.castShadow = true;
              bag.userData = { productId: rack.productId };
              rackGroup.add(bag);
              clickableMeshes.push(bag);
            }
          } else if (rack.status === 'empty' && slotIndex < 4) {
            // Show hollow wireframe slots on bottom shelf when completely empty
            const ghost = new THREE.LineSegments(
              new THREE.EdgesGeometry(new THREE.BoxGeometry(0.25, 0.32, 0.48)),
              emptyWireMat
            );
            ghost.position.set(bx, sy + 0.2, 0);
            rackGroup.add(ghost);
          }
          slotIndex++;
        }
      }

      // Floating Readable Sprite Label above each rack
      const labelTex = makeRackLabelTexture(rack.name, `${rack.totalQty} ${rack.unit}`, rack.status);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
      sprite.position.set(0, 2.95, 0);
      sprite.scale.set(2.15, 0.62, 1);
      sprite.userData = { productId: rack.productId };
      rackGroup.add(sprite);
      clickableMeshes.push(sprite);

      // Invisible hit target box so tapping any rack on phone is super forgiving
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.65, 2.6, 1.05),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(0, 1.3, 0);
      hitBox.userData = { productId: rack.productId };
      rackGroup.add(hitBox);
      clickableMeshes.push(hitBox);

      scene.add(rackGroup);
    }

    // Raycaster for tap / click selection
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const dom = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      camStateRef.current.dragging = true;
      camStateRef.current.lastX = e.clientX;
      camStateRef.current.lastY = e.clientY;
      camStateRef.current.movedDist = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!camStateRef.current.dragging) return;
      const dx = e.clientX - camStateRef.current.lastX;
      const dy = e.clientY - camStateRef.current.lastY;
      camStateRef.current.lastX = e.clientX;
      camStateRef.current.lastY = e.clientY;
      camStateRef.current.movedDist += Math.hypot(dx, dy);

      camStateRef.current.targetYaw -= dx * 0.008;
      camStateRef.current.targetPitch = Math.max(
        0.16,
        Math.min(1.15, camStateRef.current.targetPitch + dy * 0.006)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasClick = camStateRef.current.dragging && camStateRef.current.movedDist < 7;
      camStateRef.current.dragging = false;
      if (!wasClick) return;

      const rect = dom.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData?.productId;
        if (typeof pid === 'number') {
          onSelectProductRef.current(pid);
        }
      }
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 430;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Animation loop (moving 3D!)
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      const t = clock.getElapsedTime();
      const cs = camStateRef.current;

      if (autoMoveRef.current && !cs.dragging) {
        // Gentle scenic 3D motion around the storefront so user clearly sees moving 3D depth
        cs.targetYaw += 0.0022;
      }

      cs.yaw += (cs.targetYaw - cs.yaw) * 0.08;
      cs.pitch += (cs.targetPitch - cs.pitch) * 0.08;
      cs.dist += (cs.targetDist - cs.dist) * 0.08;
      cs.tx += (cs.targetTx - cs.tx) * 0.08;
      cs.tz += (cs.targetTz - cs.tz) * 0.08;

      const cx = cs.tx + cs.dist * Math.sin(cs.yaw) * Math.cos(cs.pitch);
      const cy = Math.max(1.2, cs.dist * Math.sin(cs.pitch) + 1.2);
      const cz = cs.tz + cs.dist * Math.cos(cs.yaw) * Math.cos(cs.pitch);

      camera.position.set(cx, cy, cz);
      camera.lookAt(cs.tx, 1.35, cs.tz);

      if (!reducedMotion) {
        // Subtle life in the shop: pulsing empty/low lights, GPS ring breathe, and receiving truck idle motion
        for (const mat of lowPulseMaterials) {
          mat.emissiveIntensity = 0.55 + Math.sin(t * 4.2) * 0.45;
        }
        gpsRing.scale.setScalar(1 + Math.sin(t * 1.8) * 0.02);
        truckGroup.position.x = 7.5 + Math.sin(t * 0.9) * 0.35;
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [rackPlacements, selectedProductId, settings.shop_name, reducedMotion, theme]);

  const lat = Number.isFinite(Number(settings.latitude)) ? Number(settings.latitude) : 17.763477;
  const lng = Number.isFinite(Number(settings.longitude)) ? Number(settings.longitude) : 77.713225;
  const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

  return (
    <div className="campus-frame">
      {/* Clean Header Bar */}
      <div className="campus-header-bar">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <span className="pill pill-cyan">Live 3D Shop &amp; Racks</span>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pill pill-lime mono"
            style={{ textDecoration: 'none' }}
          >
            GPS: {lat.toFixed(6)}°, {lng.toFixed(6)}° (Map)
          </a>
        </div>

        <div className="toolbar">
          <button
            className={`btn btn-sm ${autoMove ? 'btn-primary' : ''}`}
            type="button"
            onClick={() => setAutoMove((v) => !v)}
          >
            {autoMove ? 'Moving 3D: ON' : 'Moving 3D: PAUSED'}
          </button>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => {
              camStateRef.current.targetDist = Math.max(7.5, camStateRef.current.targetDist - 2);
            }}
          >
            Zoom +
          </button>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => {
              camStateRef.current.targetDist = Math.min(24, camStateRef.current.targetDist + 2);
            }}
          >
            Zoom −
          </button>
          <button className="btn btn-sm" type="button" onClick={() => onNavigate('settings')}>
            Shop GPS
          </button>
        </div>
      </div>

      {/* 3D Canvas Viewport */}
      {webglError ? (
        <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          3D WebGL is unavailable on this browser. Use the visual rack cards below to check Empty/Full stock.
        </div>
      ) : (
        <div
          ref={mountRef}
          className="campus-viewport"
          style={{ height: '430px', touchAction: 'none' }}
          aria-label="Interactive moving 3D fertilizer shop and stock racks"
        />
      )}

      {/* Simple Visual Legend + Area Camera Jump Buttons */}
      <div className="campus-bottom-bar">
        <div className="toolbar" style={{ fontSize: '0.78rem' }}>
          <span className="pill pill-lime">FULL Rack</span>
          <span className="pill pill-cyan">HALF Stock</span>
          <span className="pill pill-amber">LOW Stock</span>
          <span className="pill pill-rose">EMPTY Rack</span>
          <span style={{ color: 'var(--text-muted)' }}>• Drag to spin 360° • Tap any rack</span>
        </div>

        <div className="toolbar" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${selectedAreaId === null ? 'btn-primary' : ''}`}
            onClick={() => onSelectArea(null)}
          >
            All Shop
          </button>
          {areas.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`btn btn-sm ${selectedAreaId === a.id ? 'btn-primary' : ''}`}
              onClick={() => onSelectArea(a.id)}
            >
              {a.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

