import React, { useRef, useState } from 'react';
import type { DashboardAreaSummary, NavSection, ShopSettings } from '../types';

interface ShopCampus3DProps {
  settings: ShopSettings;
  areas: DashboardAreaSummary[];
  selectedAreaId: number | null;
  onSelectArea: (areaId: number) => void;
  viewMode: 'campus' | 'list';
  onChangeViewMode: (mode: 'campus' | 'list') => void;
  onNavigate: (section: NavSection) => void;
}

interface BuildingSlot {
  cx: number;
  cy: number;
  labelLeftPct: number;
  labelTopPct: number;
  kind: 'showroom' | 'storage' | 'warehouse' | 'receiving';
}

const SLOT_BY_TYPE: Record<string, BuildingSlot> = {
  storage: {
    cx: 265,
    cy: 270,
    labelLeftPct: 16,
    labelTopPct: 18,
    kind: 'storage',
  },
  showroom: {
    cx: 415,
    cy: 395,
    labelLeftPct: 38,
    labelTopPct: 48,
    kind: 'showroom',
  },
  warehouse: {
    cx: 605,
    cy: 255,
    labelLeftPct: 60,
    labelTopPct: 13,
    kind: 'warehouse',
  },
  receiving: {
    cx: 715,
    cy: 410,
    labelLeftPct: 77,
    labelTopPct: 54,
    kind: 'receiving',
  },
};

function statusColors(status: DashboardAreaSummary['health_status']) {
  if (status === 'critical') {
    return {
      stroke: '#fb7185',
      glow: 'rgba(251, 113, 133, 0.55)',
      badgeBg: 'rgba(251, 113, 133, 0.18)',
      text: '#fecdd3',
      label: 'Low / Expired',
    };
  }
  if (status === 'warning') {
    return {
      stroke: '#fbbf24',
      glow: 'rgba(251, 191, 36, 0.5)',
      badgeBg: 'rgba(251, 191, 36, 0.18)',
      text: '#fde68a',
      label: 'Expiring Soon',
    };
  }
  return {
    stroke: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.45)',
    badgeBg: 'rgba(163, 230, 53, 0.16)',
    text: '#a3e635',
    label: 'Normal Stock',
  };
}

function isoPoint(ox: number, oy: number, x: number, y: number, z: number): [number, number] {
  return [ox + (x - y) * 0.88, oy + (x + y) * 0.46 - z];
}

function pts(coords: Array<[number, number]>): string {
  return coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

interface IsoBoxProps {
  ox: number;
  oy: number;
  w: number;
  d: number;
  h: number;
  topFill: string;
  leftFill: string;
  rightFill: string;
  stroke: string;
  strokeWidth?: number;
}

const IsoBox: React.FC<IsoBoxProps> = ({
  ox,
  oy,
  w,
  d,
  h,
  topFill,
  leftFill,
  rightFill,
  stroke,
  strokeWidth = 1,
}) => {
  const pW00 = isoPoint(ox, oy, w, 0, 0);
  const pWD0 = isoPoint(ox, oy, w, d, 0);
  const p0D0 = isoPoint(ox, oy, 0, d, 0);

  const p00H = isoPoint(ox, oy, 0, 0, h);
  const pW0H = isoPoint(ox, oy, w, 0, h);
  const pWDH = isoPoint(ox, oy, w, d, h);
  const p0DH = isoPoint(ox, oy, 0, d, h);

  return (
    <g>
      <polygon points={pts([p0D0, pWD0, pWDH, p0DH])} fill={leftFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon points={pts([pWD0, pW00, pW0H, pWDH])} fill={rightFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon points={pts([p00H, pW0H, pWDH, p0DH])} fill={topFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polyline points={pts([p0D0, pWD0, pW00])} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="2" />
    </g>
  );
};

export const ShopCampus3D: React.FC<ShopCampus3DProps> = ({
  settings,
  areas,
  selectedAreaId,
  onSelectArea,
  viewMode,
  onChangeViewMode,
  onNavigate,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({
      x: Math.max(-240, Math.min(240, dragRef.current.origX + dx)),
      y: Math.max(-150, Math.min(150, dragRef.current.origY + dy)),
    });
  };

  const onPointerUp = () => {
    dragRef.current.active = false;
  };

  const orderedAreas = areas.map((area, idx) => {
    const slot =
      SLOT_BY_TYPE[area.building_type] ||
      Object.values(SLOT_BY_TYPE)[idx % Object.values(SLOT_BY_TYPE).length];
    return { area, slot };
  });

  const lat = Number.isFinite(Number(settings.latitude)) ? Number(settings.latitude) : 17.763477;
  const lng = Number.isFinite(Number(settings.longitude)) ? Number(settings.longitude) : 77.713225;
  const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

  return (
    <div className="campus-frame">
      {/* Top holographic header crown with live GPS Locator */}
      <div className="campus-header-bar">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <span className="pill pill-cyan">Holographic 3D Shop Twin</span>
          <span className="pill pill-lime mono">
            GPS: {lat.toFixed(6)}° N, {lng.toFixed(6)}° E
          </span>
          {settings.plus_code && <span className="pill pill-amber mono">{settings.plus_code}</span>}
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {settings.country_region}
          </span>
        </div>
        <div className="toolbar">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm btn-primary"
            style={{ textDecoration: 'none' }}
          >
            Locate on Map
          </a>
          <button className="btn btn-sm" type="button" onClick={() => onNavigate('settings')}>
            Edit GPS
          </button>
          <button className="btn btn-sm" type="button" onClick={() => setZoom((z) => Math.max(0.85, +(z - 0.15).toFixed(2)))}>
            −
          </button>
          <button className="btn btn-sm" type="button" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}>
            +
          </button>
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Isometric 3D Architectural Diorama Viewport */}
      <div
        className="campus-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="campus-stage"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <svg
            viewBox="0 0 1000 560"
            className="campus-svg"
            role="img"
            aria-label={`Interactive 3D architectural model of ${settings.shop_name} at latitude ${lat}, longitude ${lng}`}
          >
            <defs>
              <linearGradient id="campusSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#050914" />
                <stop offset="65%" stopColor="#071724" />
                <stop offset="100%" stopColor="#0a1f24" />
              </linearGradient>
              <linearGradient id="compoundGround" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#2f3a47" />
                <stop offset="100%" stopColor="#1e2936" />
              </linearGradient>
              <linearGradient id="roadSurface" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#263241" />
                <stop offset="100%" stopColor="#324152" />
              </linearGradient>
              <linearGradient id="yellowBoard" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="50%" stopColor="#facc15" />
                <stop offset="100%" stopColor="#eab308" />
              </linearGradient>
              <filter id="holoGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Cosmic Navy Horizon */}
            <rect x="0" y="0" width="1000" height="560" fill="url(#campusSky)" />

            {/* Perspective Horizon Grid */}
            <g stroke="rgba(34,211,238,0.08)" strokeWidth="1">
              {Array.from({ length: 14 }, (_, i) => (
                <line key={`hg-${i}`} x1={0} y1={140 + i * 32} x2={1000} y2={140 + i * 32} />
              ))}
              {Array.from({ length: 18 }, (_, i) => (
                <line key={`vg-${i}`} x1={-120 + i * 74} y1={560} x2={480 + (i - 8) * 38} y2={140} />
              ))}
            </g>

            {/* Surrounding Jharasangam Village Context Buildings */}
            <g opacity="0.52">
              <IsoBox ox={145} oy={140} w={70} d={50} h={42} topFill="#5d6f82" leftFill="#435263" rightFill="#313e4d" stroke="#64748b" />
              <IsoBox ox={240} oy={108} w={85} d={45} h={34} topFill="#56687b" leftFill="#3e4c5c" rightFill="#2d3947" stroke="#64748b" />
              <IsoBox ox={365} oy={96} w={62} d={48} h={46} topFill="#64778b" leftFill="#465668" rightFill="#334150" stroke="#64748b" />
              <IsoBox ox={760} oy={140} w={95} d={60} h={38} topFill="#556679" leftFill="#3d4b5b" rightFill="#2b3744" stroke="#64748b" />
              <IsoBox ox={875} oy={205} w={80} d={65} h={52} topFill="#5d6f82" leftFill="#435263" rightFill="#313e4d" stroke="#64748b" />
              <IsoBox ox={105} oy={255} w={60} d={65} h={30} topFill="#4e5e70" leftFill="#384654" rightFill="#28333f" stroke="#64748b" />
            </g>

            {/* Main Village Roads + Intersection */}
            <polygon points="0,248 845,42 935,76 0,305" fill="url(#roadSurface)" stroke="rgba(34,211,238,0.22)" strokeWidth="1" />
            <polygon points="480,560 970,300 1000,330 580,560" fill="url(#roadSurface)" stroke="rgba(34,211,238,0.28)" strokeWidth="1" />
            <polygon points="620,100 995,280 940,320 555,130" fill="#2c3948" stroke="rgba(34,211,238,0.18)" />

            <line x1="25" y1="270" x2="875" y2="62" stroke="rgba(226,232,240,0.45)" strokeWidth="2" strokeDasharray="12 10" />
            <line x1="535" y1="556" x2="985" y2="316" stroke="rgba(226,232,240,0.48)" strokeWidth="2" strokeDasharray="12 10" />
            <line x1="600" y1="120" x2="965" y2="298" stroke="rgba(226,232,240,0.35)" strokeWidth="1.5" strokeDasharray="8 8" />

            {/* Crosswalk */}
            <g stroke="rgba(241,245,249,0.55)" strokeWidth="2.5">
              <line x1="585" y1="138" x2="606" y2="128" />
              <line x1="595" y1="143" x2="616" y2="133" />
              <line x1="605" y1="148" x2="626" y2="138" />
              <line x1="615" y1="153" x2="636" y2="143" />
            </g>

            {/* Main Shop Compound Platform */}
            <polygon
              points="490,145 865,335 510,520 125,320"
              fill="url(#compoundGround)"
              stroke="rgba(34,211,238,0.42)"
              strokeWidth="1.6"
            />

            {/* Neighboring Pale-Green Wall Building on the Right (from real photo) */}
            <g opacity="0.82">
              <IsoBox ox={575} oy={365} w={52} d={42} h={28} topFill="#a7c4b5" leftFill="#86a897" rightFill="#5f7d6e" stroke="#22d3ee" strokeWidth={0.7} />
            </g>

            {/* Courtyard Crop / Soil Test Grid */}
            <g>
              <polygon points="470,292 545,330 480,365 405,326" fill="rgba(16, 185, 129, 0.18)" stroke="rgba(163, 230, 53, 0.55)" strokeWidth="1.2" />
              <line x1="430" y1="312" x2="505" y2="350" stroke="rgba(163,230,53,0.4)" strokeWidth="1" />
              <line x1="450" y1="302" x2="525" y2="340" stroke="rgba(163,230,53,0.4)" strokeWidth="1" />
              <line x1="425" y1="336" x2="490" y2="302" stroke="rgba(163,230,53,0.35)" strokeWidth="1" />
              <line x1="450" y1="349" x2="515" y2="315" stroke="rgba(163,230,53,0.35)" strokeWidth="1" />
            </g>

            {/* Perimeter Security Fence */}
            <g stroke="rgba(34,211,238,0.42)" strokeWidth="1.2" fill="none">
              <polyline points="125,314 490,139 865,329" />
              <polyline points="125,320 510,520 645,450" />
              <polyline points="745,397 865,335" />
            </g>

            {/* Isometric Delivery Truck at Receiving Gate */}
            <g>
              <IsoBox ox={685} oy={430} w={34} d={16} h={16} topFill="#e2e8f0" leftFill="#cbd5e1" rightFill="#94a3b8" stroke="#22d3ee" strokeWidth={0.8} />
              <IsoBox ox={664} oy={441} w={13} d={14} h={13} topFill="#38bdf8" leftFill="#0284c7" rightFill="#0369a1" stroke="#bae6fd" strokeWidth={0.8} />
            </g>

            {/* Glowing GPS Beacon Pin anchored right on HARI HARA FERTILIZERS */}
            <g filter="url(#holoGlow)">
              <circle cx="445" cy="395" r="24" fill="none" stroke="rgba(163,230,53,0.45)" strokeWidth="1.2" strokeDasharray="4 3" />
            </g>

            {/* 4 Interactive Architectural Buildings */}
            {orderedAreas.map(({ area, slot }) => {
              const colors = statusColors(area.health_status);
              const isSelected = area.id === selectedAreaId;
              const strokeCol = isSelected ? '#a3e635' : colors.stroke;
              const auraWidth = isSelected ? 3 : 1.6;

              if (slot.kind === 'warehouse') {
                // Back-right long fertilizer godown / warehouse
                const ox = 560;
                const oy = 225;
                return (
                  <g
                    key={area.id}
                    className="campus-building"
                    onClick={() => onSelectArea(area.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <polygon
                      points={pts([
                        isoPoint(ox, oy, -10, -8, 0),
                        isoPoint(ox, oy, 200, -8, 0),
                        isoPoint(ox, oy, 200, 68, 0),
                        isoPoint(ox, oy, -10, 68, 0),
                      ])}
                      fill={colors.glow}
                      fillOpacity={isSelected ? 0.35 : 0.18}
                      stroke={strokeCol}
                      strokeWidth={auraWidth}
                      filter="url(#holoGlow)"
                    />
                    <IsoBox
                      ox={ox}
                      oy={oy}
                      w={190}
                      d={58}
                      h={42}
                      topFill="#dbe6f0"
                      leftFill="#c4d3e3"
                      rightFill="#8da2b8"
                      stroke={strokeCol}
                      strokeWidth={isSelected ? 1.8 : 1}
                    />
                    <IsoBox ox={ox + 28} oy={oy + 10} w={52} d={24} h={5} topFill="#1e3a5f" leftFill="#0e7490" rightFill="#155e75" stroke="#22d3ee" strokeWidth={0.7} />
                    <IsoBox ox={ox + 95} oy={oy + 45} w={52} d={24} h={5} topFill="#1e3a5f" leftFill="#0e7490" rightFill="#155e75" stroke="#22d3ee" strokeWidth={0.7} />
                    {[24, 68, 112, 152].map((bx, i) => {
                      const b1 = isoPoint(ox, oy, bx, 58, 0);
                      const b2 = isoPoint(ox, oy, bx + 20, 58, 0);
                      const b3 = isoPoint(ox, oy, bx + 20, 58, 22);
                      const b4 = isoPoint(ox, oy, bx, 58, 22);
                      return (
                        <polygon key={i} points={pts([b1, b2, b3, b4])} fill="#0f293a" stroke="#22d3ee" strokeWidth="0.9" />
                      );
                    })}
                  </g>
                );
              }

              if (slot.kind === 'storage') {
                // Left storage bay (Seeds, Micronutrients & Liquids)
                const ox = 275;
                const oy = 250;
                return (
                  <g
                    key={area.id}
                    className="campus-building"
                    onClick={() => onSelectArea(area.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <polygon
                      points={pts([
                        isoPoint(ox, oy, -10, -8, 0),
                        isoPoint(ox, oy, 74, -8, 0),
                        isoPoint(ox, oy, 74, 150, 0),
                        isoPoint(ox, oy, -10, 150, 0),
                      ])}
                      fill={colors.glow}
                      fillOpacity={isSelected ? 0.35 : 0.18}
                      stroke={strokeCol}
                      strokeWidth={auraWidth}
                      filter="url(#holoGlow)"
                    />
                    <IsoBox
                      ox={ox}
                      oy={oy}
                      w={62}
                      d={140}
                      h={46}
                      topFill="#e2ecf5"
                      leftFill="#c9d7e6"
                      rightFill="#91a6bc"
                      stroke={strokeCol}
                      strokeWidth={isSelected ? 1.8 : 1}
                    />
                    {[18, 48, 78, 108].map((wy, i) => {
                      const w1 = isoPoint(ox, oy, 62, wy, 14);
                      const w2 = isoPoint(ox, oy, 62, wy + 18, 14);
                      const w3 = isoPoint(ox, oy, 62, wy + 18, 34);
                      const w4 = isoPoint(ox, oy, 62, wy, 34);
                      return (
                        <polygon key={i} points={pts([w1, w2, w3, w4])} fill="#0e3b52" stroke="#38bdf8" strokeWidth="0.9" />
                      );
                    })}
                  </g>
                );
              }

              if (slot.kind === 'receiving') {
                // Front-right receiving gate & roadside unloading bay
                const ox = 670;
                const oy = 375;
                return (
                  <g
                    key={area.id}
                    className="campus-building"
                    onClick={() => onSelectArea(area.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <polygon
                      points={pts([
                        isoPoint(ox, oy, -10, -8, 0),
                        isoPoint(ox, oy, 82, -8, 0),
                        isoPoint(ox, oy, 82, 58, 0),
                        isoPoint(ox, oy, -10, 58, 0),
                      ])}
                      fill={colors.glow}
                      fillOpacity={isSelected ? 0.35 : 0.18}
                      stroke={strokeCol}
                      strokeWidth={auraWidth}
                      filter="url(#holoGlow)"
                    />
                    <IsoBox
                      ox={ox}
                      oy={oy}
                      w={72}
                      d={46}
                      h={26}
                      topFill="#d6e4f0"
                      leftFill="#b8cadb"
                      rightFill="#8198b0"
                      stroke={strokeCol}
                      strokeWidth={isSelected ? 1.8 : 1}
                    />
                    <IsoBox ox={ox + 4} oy={oy + 3} w={64} d={10} h={4} topFill="#0891b2" leftFill="#0e7490" rightFill="#155e75" stroke="#67e8f9" strokeWidth={0.7} />
                  </g>
                );
              }

              // Hero Center Building: Modeled after real HARI HARA FERTILIZERS shop photo!
              // Two open-front corrugated bays, yellow signboard, blue fascia, counter desk, packet shelves, bench, and stacked bags outside left
              const ox = 390;
              const oy = 365;
              const sign1 = isoPoint(ox, oy, 2, 64, 30);
              const sign2 = isoPoint(ox, oy, 142, 64, 30);
              const sign3 = isoPoint(ox, oy, 142, 64, 43);
              const sign4 = isoPoint(ox, oy, 2, 64, 43);

              const blue1 = isoPoint(ox, oy, 2, 64, 25);
              const blue2 = isoPoint(ox, oy, 142, 64, 25);
              const blue3 = isoPoint(ox, oy, 142, 64, 30);
              const blue4 = isoPoint(ox, oy, 2, 64, 30);

              const bayLeft1 = isoPoint(ox, oy, 8, 64, 0);
              const bayLeft2 = isoPoint(ox, oy, 68, 64, 0);
              const bayLeft3 = isoPoint(ox, oy, 68, 64, 25);
              const bayLeft4 = isoPoint(ox, oy, 8, 64, 25);

              const bayRight1 = isoPoint(ox, oy, 75, 64, 0);
              const bayRight2 = isoPoint(ox, oy, 134, 64, 0);
              const bayRight3 = isoPoint(ox, oy, 134, 64, 25);
              const bayRight4 = isoPoint(ox, oy, 75, 64, 25);

              return (
                <g
                  key={area.id}
                  className="campus-building"
                  onClick={() => onSelectArea(area.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <polygon
                    points={pts([
                      isoPoint(ox, oy, -14, -10, 0),
                      isoPoint(ox, oy, 156, -10, 0),
                      isoPoint(ox, oy, 156, 78, 0),
                      isoPoint(ox, oy, -14, 78, 0),
                    ])}
                    fill={colors.glow}
                    fillOpacity={isSelected ? 0.35 : 0.18}
                    stroke={strokeCol}
                    strokeWidth={auraWidth}
                    filter="url(#holoGlow)"
                  />
                  {/* Corrugated metal shop shell */}
                  <IsoBox
                    ox={ox}
                    oy={oy}
                    w={144}
                    d={64}
                    h={43}
                    topFill="#94a3b8"
                    leftFill="#3f4a59"
                    rightFill="#2f3947"
                    stroke={strokeCol}
                    strokeWidth={isSelected ? 1.8 : 1}
                  />
                  {/* Corrugated roof ribs */}
                  {[18, 36, 54, 72, 90, 108, 126].map((rx, i) => {
                    const r1 = isoPoint(ox, oy, rx, 0, 43);
                    const r2 = isoPoint(ox, oy, rx, 64, 43);
                    return <line key={`rib-${i}`} x1={r1[0]} y1={r1[1]} x2={r2[0]} y2={r2[1]} stroke="rgba(226,232,240,0.45)" strokeWidth="1" />;
                  })}
                  {/* Left Open Shop Bay (billing counter + illuminated white seed/pesticide rack inside) */}
                  <polygon points={pts([bayLeft1, bayLeft2, bayLeft3, bayLeft4])} fill="#0f232e" stroke="#38bdf8" strokeWidth="0.9" />
                  <IsoBox ox={ox + 16} oy={oy + 38} w={26} d={12} h={10} topFill="#f8fafc" leftFill="#e2e8f0" rightFill="#94a3b8" stroke="#38bdf8" strokeWidth={0.6} />
                  {/* Right Open Shop Bay (customer bench + water cooler) */}
                  <polygon points={pts([bayRight1, bayRight2, bayRight3, bayRight4])} fill="#111c26" stroke="#38bdf8" strokeWidth="0.9" />
                  <IsoBox ox={ox + 84} oy={oy + 38} w={18} d={10} h={6} topFill="#cbd5e1" leftFill="#94a3b8" rightFill="#64748b" stroke="#22d3ee" strokeWidth={0.5} />
                  {/* Blue Fascia Beam */}
                  <polygon points={pts([blue1, blue2, blue3, blue4])} fill="#0284c7" stroke="#38bdf8" strokeWidth="0.8" />
                  {/* Signature Golden-Yellow HARI HARA FERTILIZERS Signboard */}
                  <polygon points={pts([sign1, sign2, sign3, sign4])} fill="url(#yellowBoard)" stroke="#fef08a" strokeWidth="1.1" />
                  {/* Signboard Banner Label */}
                  <text
                    x={(sign1[0] + sign2[0]) / 2}
                    y={(sign1[1] + sign3[1]) / 2 + 2}
                    textAnchor="middle"
                    fill="#b91c1c"
                    fontSize="7.2"
                    fontWeight="800"
                    transform={`rotate(27.5, ${(sign1[0] + sign2[0]) / 2}, ${(sign1[1] + sign3[1]) / 2})`}
                  >
                    {settings.shop_name.slice(0, 22)}
                  </text>
                  {/* Stacked NPK fertilizer bags outside front-left corner (matching photo) */}
                  <IsoBox ox={ox - 16} oy={oy + 52} w={14} d={10} h={7} topFill="#ecfeff" leftFill="#cbd5e1" rightFill="#94a3b8" stroke="#a3e635" strokeWidth={0.6} />
                  <IsoBox ox={ox - 14} oy={oy + 45} w={12} d={9} h={6} topFill="#f0fdf4" leftFill="#d1fae5" rightFill="#6ee7b7" stroke="#a3e635" strokeWidth={0.6} />
                </g>
              );
            })}
          </svg>

          {/* Floating Translucent Holographic Callout Labels */}
          {orderedAreas.map(({ area, slot }) => {
            const colors = statusColors(area.health_status);
            const isSelected = area.id === selectedAreaId;
            return (
              <button
                key={`label-${area.id}`}
                type="button"
                onClick={() => onSelectArea(area.id)}
                className={`campus-callout ${isSelected ? 'selected' : ''}`}
                style={{
                  left: `${slot.labelLeftPct}%`,
                  top: `${slot.labelTopPct}%`,
                  borderColor: isSelected ? '#a3e635' : colors.stroke,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '3px' }}>
                  <span style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.82rem' }}>{area.name}</span>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      background: colors.stroke,
                      boxShadow: `0 0 8px ${colors.stroke}`,
                      flexShrink: 0,
                    }}
                  />
                </div>
                <div className="campus-callout-metrics">
                  <span>Products: <strong>{area.product_count}</strong></span>
                  <span>Qty: <strong>{area.total_quantity}</strong></span>
                  <span style={{ color: area.low_stock_count > 0 ? '#fb7185' : '#94b8b4' }}>
                    Low: <strong>{area.low_stock_count}</strong>
                  </span>
                  <span style={{ color: area.expiring_soon_count + area.expired_count > 0 ? '#fbbf24' : '#94b8b4' }}>
                    Expiring: <strong>{area.expiring_soon_count + area.expired_count}</strong>
                  </span>
                </div>
                {area.sample_batch_count > 0 && (
                  <div style={{ fontSize: '0.68rem', color: '#fde68a', marginTop: '2px' }}>
                    Includes [SAMPLE] data
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile Tap Cards */}
      <div className="campus-mobile-cards">
        {areas.map((area) => {
          const colors = statusColors(area.health_status);
          const isSelected = area.id === selectedAreaId;
          return (
            <button
              key={`mob-${area.id}`}
              type="button"
              onClick={() => onSelectArea(area.id)}
              className={`campus-mobile-card ${isSelected ? 'selected' : ''}`}
              style={{ borderColor: isSelected ? '#a3e635' : colors.stroke }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{area.name}</strong>
                <span className="pill" style={{ background: colors.badgeBg, color: colors.text, borderColor: colors.stroke }}>
                  {colors.label}
                </span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Products: {area.product_count} • Total Qty: {area.total_quantity} • Low: {area.low_stock_count} • Expiring:{' '}
                {area.expiring_soon_count + area.expired_count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Mode & Area Selector Strip */}
      <div className="campus-bottom-bar">
        <div className="toolbar">
          <button
            type="button"
            className={`campus-tab-btn ${viewMode === 'campus' ? 'active-cyan' : ''}`}
            onClick={() => onChangeViewMode('campus')}
          >
            3D Shop Campus
          </button>
          <button
            type="button"
            className={`campus-tab-btn ${viewMode === 'list' ? 'active-amber' : ''}`}
            onClick={() => onChangeViewMode('list')}
          >
            Readable Inventory List
          </button>
        </div>

        <div className="toolbar" style={{ flexWrap: 'wrap' }}>
          {areas.map((a) => {
            const colors = statusColors(a.health_status);
            return (
              <button
                key={`jump-${a.id}`}
                type="button"
                className={`btn btn-sm ${selectedAreaId === a.id ? 'btn-primary' : ''}`}
                onClick={() => onSelectArea(a.id)}
              >
                <span
                  style={{
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    background: colors.stroke,
                    display: 'inline-block',
                  }}
                />
                {a.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
