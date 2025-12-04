import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Settings, Info, MousePointer2, Sun, Box, Maximize, X, Code, Play, Pause, RefreshCw, Layers } from 'lucide-react';

// --- Vector Math Helper Class (The Core Physics) ---
class Vector {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }
  add(v) { return new Vector(this.x + v.x, this.y + v.y); }
  sub(v) { return new Vector(this.x - v.x, this.y - v.y); }
  mult(n) { return new Vector(this.x * n, this.y * n); }
  mag() { return Math.sqrt(this.x * this.x + this.y * this.y); }
  normalize() {
    const m = this.mag();
    return m === 0 ? new Vector(0, 0) : new Vector(this.x / m, this.y / m);
  }
  dot(v) { return this.x * v.x + this.y * v.y; }
}

const App = () => {
  // --- State Management ---
  const canvasRef = useRef(null);
  const [lightPos, setLightPos] = useState({ x: 0, y: 0 }); // เริ่มต้น 0,0 เดี๋ยวจะถูกเซ็ตใหม่ใน initMap
  const [obstacles, setObstacles] = useState([]);
  const [config, setConfig] = useState({
    rayCount: 360,
    rayLength: 2000,
    reflectionDepth: 3,
    showRays: true,
    dynamicColor: true,
    intensity: 1.0,
  });
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [activeTool, setActiveTool] = useState('move');
  const [showInfo, setShowInfo] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPoint, setStartPoint] = useState(null);

  // --- Map Initialization (Responsive) ---
  const initMap = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // ตั้งค่าตำแหน่งไฟให้อยู่ตรงกลางเสมอ
    setLightPos({ x: w / 2, y: h / 2 });

    // สร้างกำแพงใหม่ตามขนาดหน้าจอปัจจุบัน
    setObstacles([
      { p1: { x: w * 0.2, y: h * 0.2 }, p2: { x: w * 0.8, y: h * 0.2 }, type: 'mirror' }, // บน
      { p1: { x: w * 0.8, y: h * 0.2 }, p2: { x: w * 0.8, y: h * 0.8 }, type: 'wall' },   // ขวา
      { p1: { x: w * 0.2, y: h * 0.8 }, p2: { x: w * 0.8, y: h * 0.8 }, type: 'mirror' }, // ล่าง
      { p1: { x: w * 0.2, y: h * 0.2 }, p2: { x: w * 0.2, y: h * 0.8 }, type: 'wall' },   // ซ้าย
      // สิ่งกีดขวางตรงกลาง
      { p1: { x: w * 0.4, y: h * 0.4 }, p2: { x: w * 0.6, y: h * 0.6 }, type: 'wall' },
    ]);
  }, []);

  // เรียกใช้ initMap ตอนเริ่มและตอนเปลี่ยนขนาดจอ
  useEffect(() => {
    initMap();

    const handleResize = () => {
      initMap();
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [initMap]);

  // --- Physics Engine Logic ---
  const getIntersection = (rayStart, rayDir, segment) => {
    const p1 = segment.p1;
    const p2 = segment.p2;

    const x1 = p1.x; const y1 = p1.y;
    const x2 = p2.x; const y2 = p2.y;
    const x3 = rayStart.x; const y3 = rayStart.y;
    const x4 = rayStart.x + rayDir.x; const y4 = rayStart.y + rayDir.y;

    const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (den === 0) return null;

    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
    const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den;

    if (t >= 0 && t <= 1 && u > 0) {
      return {
        x: x1 + t * (x2 - x1),
        y: y1 + t * (y2 - y1),
        offset: u,
        segment: segment
      };
    }
    return null;
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // อัปเดตขนาด Canvas ให้เต็มจอเสมอ
    const width = canvas.width = window.innerWidth;
    const height = canvas.height = window.innerHeight;

    ctx.fillStyle = '#0f172a'; // Slate 900
    ctx.fillRect(0, 0, width, height);

    // Grid
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let i = 0; i < width; i += 40) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, height); ctx.stroke(); }
    for (let i = 0; i < height; i += 40) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(width, i); ctx.stroke(); }

    // Draw Obstacles
    obstacles.forEach(obs => {
      ctx.beginPath();
      ctx.moveTo(obs.p1.x, obs.p1.y);
      ctx.lineTo(obs.p2.x, obs.p2.y);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      if (obs.type === 'mirror') {
        ctx.strokeStyle = '#22d3ee'; // Cyan
        ctx.shadowColor = '#22d3ee';
        ctx.shadowBlur = 10;
      } else {
        ctx.strokeStyle = '#94a3b8'; // Slate 400
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    });

    // Ray Casting
    if (config.showRays) {
      const castRay = (start, direction, depth) => {
        if (depth <= 0) return;

        let closest = null;
        let record = Infinity;

        for (let wall of obstacles) {
          const pt = getIntersection(start, direction, wall);
          if (pt) {
            const dist = Math.sqrt((start.x - pt.x) ** 2 + (start.y - pt.y) ** 2);
            if (dist < record) {
              record = dist;
              closest = pt;
            }
          }
        }

        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        if (closest) {
          ctx.lineTo(closest.x, closest.y);
        } else {
          ctx.lineTo(start.x + direction.x * config.rayLength, start.y + direction.y * config.rayLength);
        }

        const hue = config.dynamicColor ? (Date.now() / 20) % 360 : 45;
        ctx.strokeStyle = `hsla(${hue}, 100%, 70%, ${0.1 * config.intensity * (depth / config.reflectionDepth)})`;
        ctx.lineWidth = 2;
        ctx.stroke();

        if (closest && closest.segment.type === 'mirror') {
            const dx = closest.segment.p2.x - closest.segment.p1.x;
            const dy = closest.segment.p2.y - closest.segment.p1.y;
            let normal = new Vector(-dy, dx).normalize();
            
            let incident = new Vector(direction.x, direction.y);
            let dot = incident.dot(normal);
            let reflect = incident.sub(normal.mult(2 * dot));

            const nudge = reflect.normalize().mult(0.1); 
            const nextStart = new Vector(closest.x, closest.y).add(nudge);

            castRay(nextStart, reflect, depth - 1);

            ctx.beginPath();
            ctx.arc(closest.x, closest.y, 3, 0, Math.PI * 2);
            ctx.fillStyle = '#fff';
            ctx.fill();
        }
      };

      const angleStep = (Math.PI * 2) / config.rayCount;
      for (let i = 0; i < Math.PI * 2; i += angleStep) {
        const dir = new Vector(Math.cos(i), Math.sin(i));
        castRay(lightPos, dir, config.reflectionDepth);
      }
    }

    // Light Source
    ctx.beginPath();
    ctx.arc(lightPos.x, lightPos.y, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 30;
    ctx.fill();
    ctx.shadowBlur = 0;

  }, [lightPos, obstacles, config]);

  useEffect(() => {
    let animationFrameId;
    const render = () => {
      draw();
      animationFrameId = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(animationFrameId);
  }, [draw]);

  const handlePointerDown = (e) => {
    const x = e.clientX;
    const y = e.clientY;

    if (activeTool === 'move') {
      setLightPos({ x, y });
    } else {
      setIsDrawing(true);
      setStartPoint({ x, y });
    }
  };

  const handlePointerMove = (e) => {
    const x = e.clientX;
    const y = e.clientY;

    if (activeTool === 'move' && e.buttons === 1) {
       setLightPos({ x, y });
    }
  };

  const handlePointerUp = (e) => {
    if (activeTool !== 'move' && isDrawing && startPoint) {
      const endPoint = { x: e.clientX, y: e.clientY };
      if (Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) > 10) {
        setObstacles(prev => [...prev, { p1: startPoint, p2: endPoint, type: activeTool }]);
      }
      setIsDrawing(false);
      setStartPoint(null);
    }
  };

  return (
    <div className="relative w-full h-screen overflow-hidden font-sans bg-slate-900 text-white select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="block touch-none cursor-crosshair"
      />

      {/* UI Panel */}
      <div className={`absolute top-4 left-4 z-10 transition-all duration-300 ${isPanelOpen ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-10 pointer-events-none'}`}>
        <div className="bg-slate-800/80 backdrop-blur-md border border-slate-700 p-6 rounded-2xl shadow-2xl w-80">
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Lumina Engine
            </h1>
            <div className="text-xs text-slate-400">v1.0.0</div>
          </div>

          <div className="mb-6">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">Tools</label>
            <div className="flex gap-2">
              {[
                { id: 'move', icon: MousePointer2, label: 'Move Light' },
                { id: 'wall', icon: Box, label: 'Create Wall' },
                { id: 'mirror', icon: Layers, label: 'Create Mirror' }
              ].map(tool => (
                <button
                  key={tool.id}
                  onClick={() => setActiveTool(tool.id)}
                  className={`flex-1 p-3 rounded-xl flex flex-col items-center gap-1 transition-all border ${
                    activeTool === tool.id 
                    ? 'bg-cyan-500/20 border-cyan-500 text-cyan-400' 
                    : 'bg-slate-700/50 border-transparent hover:bg-slate-700 text-slate-400'
                  }`}
                >
                  <tool.icon size={20} />
                  <span className="text-[10px]">{tool.label}</span>
                </button>
              ))}
            </div>
            {activeTool !== 'move' && (
              <p className="text-xs text-slate-500 mt-2 text-center animate-pulse">
                ลากเมาส์บนจอเพื่อสร้าง {activeTool === 'wall' ? 'กำแพง' : 'กระจก'}
              </p>
            )}
          </div>

          <div className="space-y-4">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Simulation Params</label>
            
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <span>Ray Count (Resolution)</span>
                <span className="text-cyan-400">{config.rayCount}</span>
              </div>
              <input
                type="range"
                min="36" max="720" step="12"
                value={config.rayCount}
                onChange={(e) => setConfig({ ...config, rayCount: parseInt(e.target.value) })}
                className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <span>Reflection Depth</span>
                <span className="text-cyan-400">{config.reflectionDepth}</span>
              </div>
              <input
                type="range"
                min="0" max="10"
                value={config.reflectionDepth}
                onChange={(e) => setConfig({ ...config, reflectionDepth: parseInt(e.target.value) })}
                className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm">Dynamic Color (RGB)</span>
              <button
                onClick={() => setConfig({ ...config, dynamicColor: !config.dynamicColor })}
                className={`w-10 h-6 rounded-full transition-colors relative ${config.dynamicColor ? 'bg-cyan-500' : 'bg-slate-600'}`}
              >
                <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${config.dynamicColor ? 'translate-x-4' : ''}`} />
              </button>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-700 flex gap-2">
            <button 
              onClick={initMap} // เปลี่ยนเป็น reset กลับมาค่าเริ่มต้น (InitMap) แทนการเคลียร์เกลี้ยง
              className="flex-1 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg text-sm border border-red-500/30 transition-all flex items-center justify-center gap-2"
            >
              <RefreshCw size={14} /> Reset Map
            </button>
            <button 
              onClick={() => setShowInfo(true)}
              className="flex-1 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg text-sm transition-all flex items-center justify-center gap-2"
            >
              <Info size={14} /> About
            </button>
          </div>
        </div>
      </div>

      {showInfo && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-800 border border-slate-700 w-full max-w-2xl rounded-2xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto custom-scrollbar">
            <button 
              onClick={() => setShowInfo(false)} 
              className="absolute top-4 right-4 text-slate-400 hover:text-white hover:bg-slate-700 p-2 rounded-full transition-all"
            >
              <X size={24} />
            </button>
            
            <div className="mb-6 border-b border-slate-700 pb-4">
              <h2 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent mb-2">
                Lumina Physics Engine
              </h2>
              <p className="text-slate-400 text-sm">
                Interactive Portfolio Project by <span className="text-cyan-400 font-semibold">Suphachok Butsopa</span>
              </p>
            </div>

            <div className="space-y-6 text-slate-300 text-sm leading-relaxed">
              
              {/* Section 1: Motivation */}
              <div>
                <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                  <span className="w-1 h-6 bg-cyan-500 rounded-full"></span>
                  ทำไมถึงสร้างโปรเจกต์นี้? (Motivation)
                </h3>
                <div className="pl-3 border-l border-slate-700 space-y-2">
                  <p>
                    ผมสร้างเว็บนี้ขึ้นมาเพื่อเป็นผลงานชิ้นเอกใน <strong>Portfolio</strong> สำหรับยื่นเข้าศึกษาต่อในระดับมหาวิทยาลัยครับ 
                    เป้าหมายของผมไม่ใช่แค่การทำเว็บที่ "ใช้งานได้" แต่ต้องการพิสูจน์ให้เห็นว่าผมมีความเข้าใจลึกซึ้งในด้าน 
                    <strong className="text-cyan-400"> วิทยาการคอมพิวเตอร์ (Computer Science)</strong> จริงๆ
                  </p>
                  <p>
                    แทนที่จะใช้ Game Engine สำเร็จรูป ผมเลือกที่จะ <strong className="text-white">"เขียนระบบฟิสิกส์แสงขึ้นเองจากศูนย์"</strong> 
                    เพื่อท้าทายขีดจำกัดของตัวเอง และโชว์ให้เห็นว่าผมสามารถนำคณิตศาสตร์ (Vector & Trigonometry) มาประยุกต์ใช้กับการเขียนโปรแกรมได้จริงครับ
                  </p>
                </div>
              </div>

              {/* Section 2: Tech Stack */}
              <div>
                <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                  <span className="w-1 h-6 bg-purple-500 rounded-full"></span>
                  สร้างมาจากอะไร? (Tech Stack)
                </h3>
                <ul className="pl-5 list-disc space-y-1 text-slate-400">
                  <li><strong className="text-slate-200">Core:</strong> React.js (สำหรับจัดการ UI และ State)</li>
                  <li><strong className="text-slate-200">Rendering:</strong> HTML5 Canvas API (วาดเส้นแสงและกราฟิก 60 FPS)</li>
                  <li><strong className="text-slate-200">Math:</strong> Custom Vector Class (เขียน Logic การคำนวณ Dot Product, Normalization เองทั้งหมด)</li>
                  <li><strong className="text-slate-200">Styling:</strong> Tailwind CSS (Glassmorphism Design)</li>
                </ul>
              </div>

              {/* Section 3: Challenges */}
              <div>
                <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                  <span className="w-1 h-6 bg-red-500 rounded-full"></span>
                  ปัญหาที่เจอและการแก้ไข (Challenges)
                </h3>
                <p className="pl-3 border-l border-slate-700">
                  ตอนแรกผมเจอปัญหาเรื่อง <strong>"แสงทะลุกำแพง"</strong> และการคำนวณมุมสะท้อนที่ผิดเพี้ยนครับ เพราะสูตรคณิตศาสตร์ที่ใช้คำนวณเวกเตอร์สะท้อน 
                  <span className="font-mono bg-slate-900 px-1 rounded mx-1 text-yellow-400 text-xs">R = I - 2(N·I)N</span> 
                  มีความซับซ้อน ผมจึงต้องกลับไปทบทวนเรื่อง Linear Algebra และลองผิดลองถูกจนสามารถแก้บั๊ก และทำให้แสงสะท้อนได้อย่างสมจริง รวมถึงปรับจูน Performance ให้เว็บลื่นไหลแม้จะมีการคำนวณแสงหลายร้อยเส้นพร้อมกันครับ
                </p>
              </div>

              {/* NEW Section 4: Benefits */}
              <div>
                <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
                  <span className="w-1 h-6 bg-green-500 rounded-full"></span>
                  คุณค่าและประโยชน์ที่ได้รับ (Value & Benefits)
                </h3>
                <div className="pl-3 border-l border-slate-700 space-y-2">
                  <ul className="list-disc pl-5 space-y-1 text-slate-400">
                    <li><strong className="text-slate-200">Fundamental CS:</strong> แสดงทักษะด้านโครงสร้างข้อมูล (Vector Class) และอัลกอริทึม (Ray Casting, Recursive Function)</li>
                    <li><strong className="text-slate-200">Math Application:</strong> ประยุกต์ใช้ Linear Algebra และ Trigonometry ในการสร้างฟิสิกส์จำลอง</li>
                    <li><strong className="text-slate-200">Performance Engineering:</strong> ฝึกฝนการเขียนโค้ดที่เน้นประสิทธิภาพสูง เพื่อให้ Canvas สามารถเรนเดอร์แสงจำนวนมากแบบ Real-time (60 FPS)</li>
                    <li><strong className="text-slate-200">Problem Solving:</strong> พัฒนาความสามารถในการ Debug ปัญหาทางคณิตศาสตร์ที่ซับซ้อนในระบบจำลอง</li>
                  </ul>
                </div>
              </div>

              {/* Signature */}
              <div className="mt-6 pt-4 border-t border-slate-700 text-center">
                 <div className="inline-block p-4 rounded-xl bg-slate-900/50 border border-slate-700/50">
                    <p className="text-xs text-slate-500 uppercase tracking-widest mb-1">Developed & Designed by</p>
                    <p className="text-xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
                      Suphachok Butsopa
                    </p>
                    <p className="text-xs text-slate-400 mt-1">Future Computer Science Student</p>
                 </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Toggle Button */}
      <button
        onClick={() => setIsPanelOpen(!isPanelOpen)}
        className="absolute top-4 right-4 z-10 p-3 bg-slate-800/80 backdrop-blur border border-slate-700 text-white rounded-full hover:bg-slate-700 transition-all shadow-lg"
      >
        {isPanelOpen ? <X size={20} /> : <Settings size={20} />}
      </button>

      <div className="absolute bottom-6 w-full text-center pointer-events-none">
        <p className="text-slate-500 text-xs uppercase tracking-[0.2em] opacity-50">
          Interactive Light Simulation • React • Canvas API
        </p>
        <p className="text-slate-500 text-xs uppercase tracking-[0.2em] opacity-50 mt-1">
          PORTFOLIO PROJECT BY SUPHACHOK BUTSOPA
        </p>
      </div>
    </div>
  );
};

export default App;