import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ChangeEvent, ComponentRef, PointerEvent as ReactPointerEvent, RefObject, SetStateAction } from 'react';
import { Canvas } from '@react-three/fiber';
import type { RootState } from '@react-three/fiber';
import { OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArmAssembly3D } from './components/ArmAssembly3D';
import { Button, Field, PanelSection, ViewportCrop } from './components/EditorUI';
import { MeasurementInspector } from './components/MeasurementInspector';
import { MeasurementOverlay } from './components/MeasurementOverlay';
import { CameraHandler, FloorGrid, MonitorBody, Room, WorkspaceLighting } from './components/WorkspaceScene';
import type { CameraPreset } from './components/WorkspaceScene';
import {
  STORAGE_KEY,
  aimAtEye,
  displayCenter,
  fromDesiredCenter,
  getActiveLayout,
  getMonitorPose,
  makeUniqueId,
  parseProjectDocument,
  round,
  rotation,
  serializeProjectDocument,
} from './core/editor';
import { analyzeProject } from './core/editorMeasurements';
import { createHistory, historyReducer } from './core/history';
import type { EditImpact, MeasurementVisibility } from './core/measurementDisplay';
import {
  ARM_PRESETS,
  MONITOR_PALETTE,
  MONITOR_PRESETS,
  STARTER_TEMPLATES,
  createArmFromPreset,
  createMonitorFromPreset,
  makeDefaultProject,
} from './core/presets';
import type {
  ArmItem,
  ArmJointLimits,
  AxisField,
  MonitorItem,
  MonitorPose,
  ProjectDocument,
  RoomSettings,
} from './core/types';
import './styles.css';

type EditMode = 'translate' | 'rotate';
type InspectorTab = 'monitors' | 'arms' | 'room' | 'inspect';

function loadDocument(): ProjectDocument {
  try {
    const cached = window.localStorage.getItem(STORAGE_KEY);
    if (cached) {
      const parsed = parseProjectDocument(JSON.parse(cached));
      if (parsed) return parsed;
    }
  } catch {
    /* ignore malformed or inaccessible localStorage */
  }
  return makeDefaultProject();
}

function MonitorObject({
  spec,
  index,
  pose,
  selected,
  hasWarning,
  tool,
  snap,
  space,
  deskWidth,
  onSelect,
  onTransform,
  onEditStart,
  onEditEnd,
}: {
  spec: MonitorItem;
  index: number;
  pose: MonitorPose;
  selected: boolean;
  hasWarning: boolean;
  tool: EditMode;
  snap: boolean;
  space: 'world' | 'local';
  deskWidth: number;
  onSelect: (id: string) => void;
  onTransform: (id: string, pose: MonitorPose) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
}) {
  const [node, setNode] = useState<THREE.Group | null>(null);
  const coords: [number, number, number] = [pose.x - deskWidth / 2, pose.height, pose.depth];
  const angles = rotation(pose);

  const handleControlChange = () => {
    if (!node) return;
    onTransform(spec.id, {
      x: round(node.position.x + deskWidth / 2, 3),
      height: round(node.position.y, 3),
      depth: round(node.position.z, 3),
      pitch: round(THREE.MathUtils.radToDeg(node.rotation.x), 2),
      yaw: round(THREE.MathUtils.radToDeg(node.rotation.y), 2),
      roll: round(THREE.MathUtils.radToDeg(node.rotation.z), 2),
    });
  };

  return (
    <>
      <group
        ref={setNode}
        name={`monitor-${spec.id}`}
        position={coords}
        rotation={angles}
        onClick={event => {
          event.stopPropagation();
          if (event.delta <= 2) onSelect(spec.id);
        }}
      >
        <MonitorBody spec={spec} index={index} selected={selected} roll={pose.roll} hasWarning={hasWarning} />
      </group>
      {selected && node && (
        <TransformControls
          object={node}
          mode={tool}
          space={space}
          size={0.68}
          showX
          showY
          showZ
          translationSnap={snap ? 1 : undefined}
          rotationSnap={snap ? THREE.MathUtils.degToRad(5) : undefined}
          onMouseDown={onEditStart}
          onMouseUp={onEditEnd}
          onObjectChange={handleControlChange}
        />
      )}
    </>
  );
}

function Scene({
  doc,
  analysis,
  selectedMonitorId,
  selectedArmId,
  tool,
  snap,
  space,
  preset,
  revision,
  showArms,
  showReach,
  showGrid,
  onSelectMonitor,
  onSelectArm,
  onTransformMonitor,
  onEditStart,
  onEditEnd,
  sceneStateRef,
}: {
  doc: ProjectDocument;
  analysis: ReturnType<typeof analyzeProject>;
  selectedMonitorId: string | null;
  selectedArmId: string | null;
  tool: EditMode;
  snap: boolean;
  space: 'world' | 'local';
  preset: CameraPreset;
  revision: number;
  showArms: boolean;
  showReach: boolean;
  showGrid: boolean;
  onSelectMonitor: (id: string | null) => void;
  onSelectArm: (id: string) => void;
  onTransformMonitor: (id: string, pose: MonitorPose) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  sceneStateRef: RefObject<RootState | null>;
}) {
  const orbit = useRef<ComponentRef<typeof OrbitControls>>(null);

  const eyeTarget = useMemo(() => {
    if (!selectedMonitorId) return null;
    const spec = doc.monitors.find(m => m.id === selectedMonitorId);
    if (!spec) return null;
    const pose = getMonitorPose(doc, spec.id);
    const center = displayCenter(pose, spec);
    return center.setX(center.x - doc.room.deskWidth / 2);
  }, [doc, selectedMonitorId]);

  const warningMonitorIds = useMemo(
    () => new Set(analysis.warnings.filter(w => w.source === 'monitor' && w.targetId).map(w => w.targetId!)),
    [analysis.warnings],
  );

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [165, 172, 260], fov: 42, near: 1, far: 2500 }}
      onCreated={state => {
        sceneStateRef.current = state;
      }}
      onPointerMissed={event => {
        if (event.type === 'click') onSelectMonitor(null);
      }}
    >
      <WorkspaceLighting />
      {showGrid && <FloorGrid />}
      <Room room={doc.room} eyeTarget={eyeTarget} />

      {doc.monitors.map((spec, idx) => (
        <MonitorObject
          key={`${doc.activeLayoutId}-${spec.id}`}
          spec={spec}
          index={idx + 1}
          pose={getMonitorPose(doc, spec.id)}
          deskWidth={doc.room.deskWidth}
          selected={selectedMonitorId === spec.id}
          hasWarning={warningMonitorIds.has(spec.id)}
          tool={tool}
          snap={snap}
          space={space}
          onSelect={id => onSelectMonitor(id)}
          onTransform={onTransformMonitor}
          onEditStart={onEditStart}
          onEditEnd={onEditEnd}
        />
      ))}

      {showArms &&
        doc.arms.map(arm => {
          const solution = analysis.armSolutions[arm.id];
          if (!solution) return null;
          return (
            <ArmAssembly3D
              key={arm.id}
              arm={arm}
              solution={solution}
              deskWidth={doc.room.deskWidth}
              selected={selectedArmId === arm.id}
              showReachEnvelope={showReach}
              onSelect={onSelectArm}
            />
          );
        })}

      <OrbitControls
        ref={orbit}
        makeDefault
        enableDamping
        dampingFactor={0.1}
        minDistance={40}
        maxDistance={1000}
        maxPolarAngle={Math.PI * 0.98}
      />
      <ViewportCrop />
      <CameraHandler preset={preset} revision={revision} room={doc.room} orbit={orbit} />
    </Canvas>
  );
}

export default function App() {
  const [history, dispatchHistory] = useReducer(historyReducer<ProjectDocument>, undefined, () =>
    createHistory(loadDocument()),
  );
  const doc = history.present;
  const activeLayout = useMemo(() => getActiveLayout(doc), [doc]);

  const [tab, setTab] = useState<InspectorTab>('monitors');
  const [selectedMonitorId, setSelectedMonitorId] = useState<string | null>(() => doc.monitors[0]?.id ?? null);
  const [selectedArmId, setSelectedArmId] = useState<string | null>(() => doc.arms[0]?.id ?? null);

  const [tool, setTool] = useState<EditMode>('translate');
  const [snap, setSnap] = useState(false);
  const [space, setSpace] = useState<'world' | 'local'>('world');
  const [preset, setPreset] = useState<CameraPreset>('perspective');
  const [revision, setRevision] = useState(0);

  const [showArms, setShowArms] = useState(true);
  const [showReach, setShowReach] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [measurementVisibility, setMeasurementVisibility] = useState<MeasurementVisibility>('contextual');

  const [editingActive, setEditingActive] = useState(false);
  const [impact, setImpact] = useState<EditImpact | null>(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | null>(null);
  const sceneState = useRef<RootState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [panelWidth, setPanelWidth] = useState(() => {
    try {
      return Math.max(320, Math.min(580, Number(window.localStorage.getItem('mml-panel-width')) || 396));
    } catch {
      return 396;
    }
  });
  const sizing = useRef(false);

  const setDoc = useCallback((value: SetStateAction<ProjectDocument>) => dispatchHistory({ type: 'set', value }), []);
  const beginEdit = useCallback(() => {
    dispatchHistory({ type: 'begin' });
    setEditingActive(true);
    setImpact(null);
  }, []);
  const endEdit = useCallback(() => {
    dispatchHistory({ type: 'end' });
    setEditingActive(false);
    setImpact(null);
  }, []);
  const undo = useCallback(() => dispatchHistory({ type: 'undo' }), []);
  const redo = useCallback(() => dispatchHistory({ type: 'redo' }), []);

  const showToast = useCallback((msg: string) => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => {
      setToast('');
      toastTimer.current = null;
    }, 3200);
  }, []);

  useEffect(() => () => { if (toastTimer.current !== null) window.clearTimeout(toastTimer.current); }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeProjectDocument(doc));
    } catch {
      /* storage unavailable */
    }
  }, [doc]);
  useEffect(() => {
    try {
      window.localStorage.setItem('mml-panel-width', String(panelWidth));
    } catch {
      /* noop */
    }
  }, [panelWidth]);

  // Derive effective selections without cascading state updates
  const activeMonitorId = useMemo(
    () => (selectedMonitorId && doc.monitors.some(m => m.id === selectedMonitorId) ? selectedMonitorId : null),
    [doc.monitors, selectedMonitorId],
  );

  const activeArmId = useMemo(
    () => (selectedArmId && doc.arms.some(a => a.id === selectedArmId) ? selectedArmId : doc.arms[0]?.id ?? null),
    [doc.arms, selectedArmId],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' || k === 'y') {
          e.preventDefault();
          if (k === 'y' || e.shiftKey) redo();
          else undo();
          return;
        }
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'w') setTool('translate');
      if (e.key.toLowerCase() === 'e') setTool('rotate');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const analysis = useMemo(() => analyzeProject(doc), [doc]);
  const selectedMonitor = useMemo(
    () => doc.monitors.find(m => m.id === activeMonitorId) ?? null,
    [doc.monitors, activeMonitorId],
  );
  const selectedMonitorPose = useMemo(
    () => (selectedMonitor ? getMonitorPose(doc, selectedMonitor.id) : null),
    [doc, selectedMonitor],
  );
  const selectedArm = useMemo(() => doc.arms.find(a => a.id === activeArmId) ?? null, [doc.arms, activeArmId]);
  const selectedArmSolution = selectedArm ? analysis.armSolutions[selectedArm.id] ?? null : null;

  // --- Monitor mutations ---
  const setMonitorPose = useCallback(
    (monitorId: string, next: MonitorPose) => {
      if (editingActive) {
        const prev = getMonitorPose(doc, monitorId);
        const changed = (f: AxisField) => Math.abs(prev[f] - next[f]) > 1e-5;
        setImpact({
          height: changed('height'),
          depth: changed('depth'),
          lateral: changed('x'),
          rotation: changed('yaw') || changed('pitch') || changed('roll'),
        });
      }
      setDoc(prev => ({
        ...prev,
        layouts: prev.layouts.map(l =>
          l.id === prev.activeLayoutId ? { ...l, poses: { ...l.poses, [monitorId]: next } } : l,
        ),
      }));
    },
    [doc, editingActive, setDoc],
  );

  const editMonitorPoseField = (field: AxisField, value: number) => {
    if (!selectedMonitor || !selectedMonitorPose) return;
    setMonitorPose(selectedMonitor.id, { ...selectedMonitorPose, [field]: value });
  };

  const editMonitorSpec = <K extends keyof MonitorItem>(id: string, field: K, value: MonitorItem[K]) => {
    setDoc(prev => ({
      ...prev,
      monitors: prev.monitors.map(m => {
        if (m.id !== id) return m;
        const updated = { ...m, [field]: value };
        if (field === 'width') updated.vesaLeft = Math.min(updated.vesaLeft, updated.width);
        if (field === 'height') updated.vesaTop = Math.min(updated.vesaTop, updated.height);
        return updated;
      }),
    }));
  };

  const addMonitor = (presetId: string) => {
    const id = makeUniqueId('mon', doc.monitors.map(m => m.id));
    const presetObj = MONITOR_PRESETS.find(p => p.id === presetId) ?? MONITOR_PRESETS[1];
    const monitor = createMonitorFromPreset(presetId, id, `${presetObj.label} #${doc.monitors.length + 1}`, doc.monitors.length);
    const offset = (doc.monitors.length % 3) * 14 - 14;
    const initialPose = fromDesiredCenter(
      doc.room.deskWidth / 2 + offset,
      doc.room.deskHeight + 16 + monitor.height / 2,
      24,
      0,
      monitor,
    );
    setDoc(prev => ({
      ...prev,
      monitors: [...prev.monitors, monitor],
      layouts: prev.layouts.map(l => ({ ...l, poses: { ...l.poses, [id]: initialPose } })),
    }));
    setSelectedMonitorId(id);
    setTab('monitors');
    showToast(`Added ${monitor.name}`);
  };

  const removeMonitor = (id: string) => {
    setDoc(prev => ({
      ...prev,
      monitors: prev.monitors.filter(m => m.id !== id),
      arms: prev.arms.map(a => (a.attachedMonitorId === id ? { ...a, attachedMonitorId: null } : a)),
      layouts: prev.layouts.map(l => {
        const nextPoses = { ...l.poses };
        delete nextPoses[id];
        return { ...l, poses: nextPoses };
      }),
    }));
    showToast('Monitor removed');
  };

  // --- Arm mutations ---
  const addArm = (presetId: string) => {
    const id = makeUniqueId('arm', doc.arms.map(a => a.id));
    const presetObj = ARM_PRESETS.find(p => p.id === presetId) ?? ARM_PRESETS[0];
    const unattachedMonitor = doc.monitors.find(m => !doc.arms.some(a => a.attachedMonitorId === m.id)) ?? null;
    const anchorX = unattachedMonitor ? round(getMonitorPose(doc, unattachedMonitor.id).x, 1) : doc.room.deskWidth / 2;
    const arm = createArmFromPreset(
      presetId,
      id,
      `${presetObj.mountType === 'wall' ? 'Wall' : 'Desk'} Arm #${doc.arms.length + 1}`,
      anchorX,
      108,
      unattachedMonitor?.id ?? null,
    );
    setDoc(prev => ({ ...prev, arms: [...prev.arms, arm] }));
    setSelectedArmId(id);
    setShowArms(true);
    setTab('arms');
    showToast(`Added ${arm.name}`);
  };

  const removeArm = (id: string) => {
    setDoc(prev => ({ ...prev, arms: prev.arms.filter(a => a.id !== id) }));
    showToast('Monitor arm removed');
  };

  const editArm = <K extends keyof ArmItem>(id: string, field: K, value: ArmItem[K]) => {
    setDoc(prev => ({
      ...prev,
      arms: prev.arms.map(a => (a.id === id ? { ...a, [field]: value } : a)),
    }));
  };

  const editArmLimit = (id: string, field: keyof ArmJointLimits, value: number) => {
    setDoc(prev => ({
      ...prev,
      arms: prev.arms.map(a => {
        if (a.id !== id) return a;
        const limits = { ...a.limits, [field]: value };
        if (limits.baseYawMin > limits.baseYawMax) return a;
        if (limits.elbowYawMin > limits.elbowYawMax) return a;
        if (limits.elevationMin > limits.elevationMax) return a;
        if (limits.headYawMin > limits.headYawMax) return a;
        if (limits.headPitchMin > limits.headPitchMax) return a;
        if (limits.vesaRollMin > limits.vesaRollMax) return a;
        return { ...a, limits };
      }),
    }));
  };

  // --- Room & Layout mutations ---
  const editRoom = <K extends keyof RoomSettings>(field: K, value: RoomSettings[K]) => {
    setDoc(prev => ({ ...prev, room: { ...prev.room, [field]: value } }));
  };

  const duplicateLayout = () => {
    const id = makeUniqueId('layout', doc.layouts.map(l => l.id));
    const copy = {
      id,
      name: `${activeLayout.name} Copy`,
      poses: structuredClone(activeLayout.poses),
    };
    setDoc(prev => ({ ...prev, layouts: [...prev.layouts, copy], activeLayoutId: id }));
    showToast(`Created layout "${copy.name}"`);
  };

  const renameActiveLayout = (name: string) => {
    setDoc(prev => ({
      ...prev,
      layouts: prev.layouts.map(l => (l.id === prev.activeLayoutId ? { ...l, name } : l)),
    }));
  };

  const deleteActiveLayout = () => {
    if (doc.layouts.length <= 1) return;
    setDoc(prev => {
      const remaining = prev.layouts.filter(l => l.id !== prev.activeLayoutId);
      return { ...prev, layouts: remaining, activeLayoutId: remaining[0].id };
    });
    showToast('Layout deleted');
  };

  const applyStarterTemplate = (templateId: string) => {
    const tpl = STARTER_TEMPLATES.find(t => t.id === templateId);
    if (!tpl) return;
    const next = tpl.build();
    setDoc(next);
    setSelectedMonitorId(next.monitors[0]?.id ?? null);
    setSelectedArmId(next.arms[0]?.id ?? null);
    setRevision(n => n + 1);
    showToast(`Loaded "${tpl.name}" template`);
  };

  // --- Import / Export ---
  const exportProject = () => {
    const blob = new Blob([serializeProjectDocument(doc)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'monitor-mount-lab'}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Project JSON exported');
  };

  const importProject = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const parsed = parseProjectDocument(JSON.parse(await file.text()));
      if (!parsed) throw new Error('Invalid or unsupported project JSON schema.');
      setDoc(parsed);
      setSelectedMonitorId(parsed.monitors[0]?.id ?? null);
      setSelectedArmId(parsed.arms[0]?.id ?? null);
      setRevision(n => n + 1);
      showToast('Project imported');
    } catch (err) {
      window.alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    ev.target.value = '';
  };

  const resetAll = () => {
    if (!window.confirm('Reset workspace to the default Dual Horizontal project?')) return;
    const fresh = makeDefaultProject();
    setDoc(fresh);
    setSelectedMonitorId(fresh.monitors[0]?.id ?? null);
    setSelectedArmId(fresh.arms[0]?.id ?? null);
    setRevision(n => n + 1);
    showToast('Workspace reset');
  };

  const resizeLimit = () => Math.max(320, Math.min(620, window.innerWidth - 440));
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    sizing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const resizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!sizing.current) return;
    setPanelWidth(Math.max(320, Math.min(resizeLimit(), window.innerWidth - event.clientX)));
  };
  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    sizing.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const errorCount = analysis.warnings.filter(w => w.severity === 'error').length;
  const warnCount = analysis.warnings.filter(w => w.severity === 'warning').length;

  return (
    <div
      className="studio"
      style={{ gridTemplateColumns: `minmax(0, 1fr) 8px ${panelWidth}px` }}
      onFocusCapture={e => {
        if (e.target instanceof HTMLInputElement && ['number', 'range'].includes(e.target.type)) beginEdit();
      }}
      onBlurCapture={e => {
        if (e.target instanceof HTMLInputElement) endEdit();
      }}
      onPointerDownCapture={e => {
        if (e.target instanceof HTMLInputElement && e.target.type === 'range') beginEdit();
      }}
      onPointerUpCapture={e => {
        if (e.target instanceof HTMLInputElement && e.target.type === 'range') endEdit();
      }}
      onPointerCancelCapture={endEdit}
    >
      <main className="stage">
        <Scene
          doc={doc}
          analysis={analysis}
          selectedMonitorId={activeMonitorId}
          selectedArmId={activeArmId}
          tool={tool}
          snap={snap}
          space={space}
          preset={preset}
          revision={revision}
          showArms={showArms}
          showReach={showReach}
          showGrid={showGrid}
          onSelectMonitor={id => {
            setSelectedMonitorId(id);
            if (id) setTab('monitors');
          }}
          onSelectArm={id => {
            setSelectedArmId(id);
            setTab('arms');
          }}
          onTransformMonitor={setMonitorPose}
          onEditStart={beginEdit}
          onEditEnd={endEdit}
          sceneStateRef={sceneState}
        />

        <MeasurementOverlay
          measurements={analysis.measurements}
          view={preset}
          visibility={measurementVisibility}
          selectedId={activeMonitorId}
          impact={impact}
          scene={sceneState}
        />

        {/* Top-left CAD toolbar */}
        <div className="viewport-tools" aria-label="Viewport tools">
          <Button title="Move tool (W)" active={tool === 'translate'} onClick={() => setTool('translate')}>
            Move
          </Button>
          <Button title="Rotate tool (E)" active={tool === 'rotate'} onClick={() => setTool('rotate')}>
            Rotate
          </Button>
          <span className="tool-separator" />
          <Button title="Toggle 1 cm / 5° snapping" active={snap} onClick={() => setSnap(s => !s)}>
            Snap
          </Button>
          <Button title="Toggle World / Local gizmo axes" onClick={() => setSpace(s => (s === 'world' ? 'local' : 'world'))}>
            {space === 'world' ? 'World' : 'Local'}
          </Button>
          <span className="tool-separator" />
          <Button title="Show/hide articulated arms" active={showArms} onClick={() => setShowArms(v => !v)}>
            Arms
          </Button>
          <Button title="Show/hide 3D arm reach envelopes" active={showReach} onClick={() => setShowReach(v => !v)}>
            Reach
          </Button>
          <Button title="Show/hide floor grid" active={showGrid} onClick={() => setShowGrid(v => !v)}>
            Grid
          </Button>
        </div>

        {/* Top-right history & status pill */}
        <div className="viewport-history" aria-label="History and diagnostics">
          <button
            type="button"
            className={`status-pill ${errorCount ? 'status-error' : warnCount ? 'status-warn' : 'status-ok'}`}
            onClick={() => setTab('inspect')}
            title="View geometry and reach diagnostics"
          >
            <span className="status-dot" />
            {errorCount
              ? `${errorCount} issue${errorCount > 1 ? 's' : ''}`
              : warnCount
                ? `${warnCount} notice${warnCount > 1 ? 's' : ''}`
                : 'Checks clear'}
          </button>
          <span className="tool-separator" />
          <button
            type="button"
            className="ui-button"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            disabled={!history.past.length}
            onClick={undo}
          >
            ↶
          </button>
          <button
            type="button"
            className="ui-button"
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            disabled={!history.future.length}
            onClick={redo}
          >
            ↷
          </button>
        </div>

        {/* Bottom-left camera presets & measurement toggle */}
        <div className="viewport-views" aria-label="Camera views">
          {(['perspective', 'front', 'top', 'side'] as CameraPreset[]).map(v => (
            <Button
              key={v}
              active={preset === v}
              onClick={() => {
                setPreset(v);
                setRevision(n => n + 1);
              }}
            >
              {v === 'perspective' ? 'Isometric' : v[0].toUpperCase() + v.slice(1)}
            </Button>
          ))}
          <span className="tool-separator" />
          <select
            className="viewport-select"
            aria-label="Measurement overlay mode"
            value={measurementVisibility}
            onChange={e => setMeasurementVisibility(e.target.value as MeasurementVisibility)}
          >
            <option value="off">Dims: Off</option>
            <option value="contextual">Dims: Contextual</option>
            <option value="all">Dims: All</option>
          </select>
        </div>

        <div className="stage-bottom">
          <span>Layout: {activeLayout.name}</span>
          <span>Drag to orbit · Scroll to zoom · W move · E rotate</span>
        </div>

        {toast && (
          <button type="button" className="toast" onClick={() => setToast('')}>
            {toast} ×
          </button>
        )}
      </main>

      <div
        className="resize-handle"
        role="separator"
        aria-label="Resize inspector"
        aria-orientation="vertical"
        tabIndex={0}
        onPointerDown={beginResize}
        onPointerMove={resizeMove}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={() => setPanelWidth(396)}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft') setPanelWidth(w => Math.min(resizeLimit(), w + 25));
          if (e.key === 'ArrowRight') setPanelWidth(w => Math.max(320, w - 25));
        }}
      >
        <span className="resize-handle-pill" />
      </div>

      <aside className="inspector">
        <div className="inspector-head">
          <div>
            <h1>Monitor Mount Lab</h1>
            <span className="subtitle">3D Ergonomic Setup & Arm Planner</span>
          </div>
          <div className="head-actions">
            <Button onClick={exportProject} title="Export project JSON">
              Export
            </Button>
            <Button onClick={() => fileInputRef.current?.click()} title="Import project JSON">
              Import
            </Button>
            <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={importProject} />
          </div>
        </div>

        <nav className="workspace-nav" aria-label="Inspector sections">
          <Button active={tab === 'monitors'} onClick={() => setTab('monitors')}>
            Monitors ({doc.monitors.length})
          </Button>
          <Button active={tab === 'arms'} onClick={() => setTab('arms')}>
            Arms ({doc.arms.length})
          </Button>
          <Button active={tab === 'room'} onClick={() => setTab('room')}>
            Room
          </Button>
          <Button active={tab === 'inspect'} onClick={() => setTab('inspect')}>
            Inspect
          </Button>
        </nav>

        <div className="inspector-scroll">
          {/* Active layout switcher bar */}
          <div className="layout-bar">
            <label htmlFor="active-layout-select">Layout</label>
            <select
              id="active-layout-select"
              className="layout-select"
              value={doc.activeLayoutId}
              onChange={e => setDoc(prev => ({ ...prev, activeLayoutId: e.target.value }))}
            >
              {doc.layouts.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          {tab === 'monitors' && (
            <>
              <PanelSection title="Displays" subtitle="Select to edit or add from presets">
                <div className="item-list">
                  {doc.monitors.map((m, idx) => (
                    <div
                      key={m.id}
                      className={`item-row ${selectedMonitorId === m.id ? 'selected' : ''}`}
                      onClick={() => setSelectedMonitorId(m.id)}
                    >
                      <span className="color-dot" style={{ background: m.color }} />
                      <div className="item-info">
                        <strong>
                          #{idx + 1} · {m.name}
                        </strong>
                        <small>
                          {m.width.toFixed(1)} × {m.height.toFixed(1)} cm
                        </small>
                      </div>
                      <button
                        type="button"
                        className="icon-remove"
                        aria-label={`Remove ${m.name}`}
                        title="Remove monitor"
                        onClick={e => {
                          e.stopPropagation();
                          removeMonitor(m.id);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                <div className="preset-chips">
                  {MONITOR_PRESETS.map(p => (
                    <Button key={p.id} onClick={() => addMonitor(p.id)} title={p.description}>
                      + {p.label}
                    </Button>
                  ))}
                </div>
              </PanelSection>

              {selectedMonitor && selectedMonitorPose && (
                <>
                  <PanelSection title="Position & orientation" subtitle="VESA pivot · cm / degrees">
                    <div className="inspector-columns">
                      <div className="inspector-column">
                        <h2>Position</h2>
                        <Field
                          label="X from desk left"
                          caption="X · left"
                          value={selectedMonitorPose.x}
                          min={-40}
                          max={doc.room.deskWidth + 40}
                          step={0.5}
                          onChange={v => editMonitorPoseField('x', v)}
                        />
                        <Field
                          label="Y depth from wall"
                          caption="Y · depth"
                          value={selectedMonitorPose.depth}
                          min={0}
                          max={120}
                          step={0.5}
                          onChange={v => editMonitorPoseField('depth', v)}
                        />
                        <Field
                          label="Z height from floor"
                          caption="Z · height"
                          value={selectedMonitorPose.height}
                          min={50}
                          max={230}
                          step={0.5}
                          onChange={v => editMonitorPoseField('height', v)}
                        />
                      </div>
                      <div className="inspector-column">
                        <h2>Orientation</h2>
                        <Field
                          label="Yaw"
                          caption="Yaw"
                          value={selectedMonitorPose.yaw}
                          min={-90}
                          max={90}
                          step={1}
                          unit="°"
                          onChange={v => editMonitorPoseField('yaw', v)}
                        />
                        <Field
                          label="Pitch"
                          caption="Pitch"
                          value={selectedMonitorPose.pitch}
                          min={-60}
                          max={60}
                          step={1}
                          unit="°"
                          onChange={v => editMonitorPoseField('pitch', v)}
                        />
                        <Field
                          label="Roll"
                          caption="Roll"
                          value={selectedMonitorPose.roll}
                          min={-180}
                          max={180}
                          step={1}
                          unit="°"
                          onChange={v => editMonitorPoseField('roll', v)}
                        />
                      </div>
                    </div>
                    <div className="button-pair">
                      <Button onClick={() => editMonitorPoseField('roll', 0)}>Landscape 0°</Button>
                      <Button onClick={() => editMonitorPoseField('roll', -90)}>Portrait -90°</Button>
                      <Button
                        onClick={() =>
                          setMonitorPose(
                            selectedMonitor.id,
                            aimAtEye(selectedMonitorPose, selectedMonitor, doc.room),
                          )
                        }
                      >
                        Aim at eye
                      </Button>
                    </div>
                  </PanelSection>

                  <PanelSection title="Display dimensions" subtitle="Physical body & VESA offset" defaultOpen={false}>
                    <div className="text-field">
                      <label htmlFor="mon-name">Name</label>
                      <input
                        id="mon-name"
                        type="text"
                        value={selectedMonitor.name}
                        onChange={e => editMonitorSpec(selectedMonitor.id, 'name', e.target.value)}
                      />
                    </div>
                    <div className="swatch-row">
                      <span>Accent</span>
                      <div className="swatches">
                        {MONITOR_PALETTE.map(c => (
                          <button
                            key={c}
                            type="button"
                            className={`swatch ${selectedMonitor.color === c ? 'active' : ''}`}
                            style={{ background: c }}
                            aria-label={`Set color ${c}`}
                            onClick={() => editMonitorSpec(selectedMonitor.id, 'color', c)}
                          />
                        ))}
                      </div>
                    </div>
                    <Field
                      label="Width"
                      value={selectedMonitor.width}
                      min={20}
                      max={140}
                      step={0.1}
                      onChange={v => editMonitorSpec(selectedMonitor.id, 'width', v)}
                    />
                    <Field
                      label="Height"
                      value={selectedMonitor.height}
                      min={15}
                      max={85}
                      step={0.1}
                      onChange={v => editMonitorSpec(selectedMonitor.id, 'height', v)}
                    />
                    <Field
                      label="Body thickness"
                      value={selectedMonitor.thickness}
                      min={1}
                      max={12}
                      step={0.1}
                      onChange={v => editMonitorSpec(selectedMonitor.id, 'thickness', v)}
                    />
                    <Field
                      label="Bezel width"
                      value={selectedMonitor.bezel}
                      min={0}
                      max={4}
                      step={0.1}
                      onChange={v => editMonitorSpec(selectedMonitor.id, 'bezel', v)}
                    />
                    <Field
                      label="VESA offset from left"
                      value={selectedMonitor.vesaLeft}
                      min={1}
                      max={selectedMonitor.width - 1}
                      step={0.1}
                      onChange={v => editMonitorSpec(selectedMonitor.id, 'vesaLeft', v)}
                    />
                    <Field
                      label="VESA offset from top"
                      value={selectedMonitor.vesaTop}
                      min={1}
                      max={selectedMonitor.height - 1}
                      step={0.1}
                      onChange={v => editMonitorSpec(selectedMonitor.id, 'vesaTop', v)}
                    />
                  </PanelSection>
                </>
              )}
            </>
          )}

          {tab === 'arms' && (
            <>
              <PanelSection title="Monitor arms" subtitle="Articulated wall mounts & desk clamps">
                <div className="item-list">
                  {doc.arms.map(arm => {
                    const sol = analysis.armSolutions[arm.id];
                    const ok = sol ? sol.reachable && sol.warnings.length === 0 : true;
                    return (
                      <div
                        key={arm.id}
                        className={`item-row ${selectedArmId === arm.id ? 'selected' : ''}`}
                        onClick={() => setSelectedArmId(arm.id)}
                      >
                        <span className={`badge ${ok ? 'badge-ok' : 'badge-warn'}`}>
                          {arm.mountType === 'wall' ? 'WALL' : 'DESK'}
                        </span>
                        <div className="item-info">
                          <strong>{arm.name}</strong>
                          <small>
                            L1 {arm.lowerLength} + L2 {arm.upperLength} cm · {ok ? 'Reachable' : 'Limit warning'}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="icon-remove"
                          aria-label={`Remove ${arm.name}`}
                          title="Remove arm"
                          onClick={e => {
                            e.stopPropagation();
                            removeArm(arm.id);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="preset-chips">
                  {ARM_PRESETS.map(p => (
                    <Button key={p.id} onClick={() => addArm(p.id)} title={p.description}>
                      + {p.label}
                    </Button>
                  ))}
                </div>
              </PanelSection>

              {selectedArm && (
                <>
                  <PanelSection title="Mount & attachment" subtitle="Anchor position & target display">
                    <div className="text-field">
                      <label htmlFor="arm-name">Arm name</label>
                      <input
                        id="arm-name"
                        type="text"
                        value={selectedArm.name}
                        onChange={e => editArm(selectedArm.id, 'name', e.target.value)}
                      />
                    </div>
                    <div className="segmented" style={{ marginBottom: 14 }}>
                      <button
                        type="button"
                        className={selectedArm.mountType === 'wall' ? 'active' : ''}
                        onClick={() => editArm(selectedArm.id, 'mountType', 'wall')}
                      >
                        Wall Mount
                      </button>
                      <button
                        type="button"
                        className={selectedArm.mountType === 'desk' ? 'active' : ''}
                        onClick={() => editArm(selectedArm.id, 'mountType', 'desk')}
                      >
                        Desk Clamp
                      </button>
                    </div>
                    <div className="field-heading" style={{ marginBottom: 6 }}>
                      <label>Elbow bend</label>
                    </div>
                    <div className="segmented" style={{ marginBottom: 14 }}>
                      <button
                        type="button"
                        className={(selectedArm.elbowBend ?? 'right') === 'left' ? 'active' : ''}
                        onClick={() => editArm(selectedArm.id, 'elbowBend', 'left')}
                      >
                        Left
                      </button>
                      <button
                        type="button"
                        className={(selectedArm.elbowBend ?? 'right') === 'right' ? 'active' : ''}
                        onClick={() => editArm(selectedArm.id, 'elbowBend', 'right')}
                      >
                        Right
                      </button>
                    </div>
                    <label className="select-field">
                      <span>Attached display</span>
                      <select
                        value={selectedArm.attachedMonitorId ?? ''}
                        onChange={e => editArm(selectedArm.id, 'attachedMonitorId', e.target.value || null)}
                      >
                        <option value="">None (neutral rest pose)</option>
                        {doc.monitors.map((m, i) => (
                          <option key={m.id} value={m.id}>
                            #{i + 1} · {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="Anchor X (from desk left)"
                      value={selectedArm.anchorX}
                      min={-20}
                      max={doc.room.deskWidth + 20}
                      step={0.5}
                      onChange={v => editArm(selectedArm.id, 'anchorX', v)}
                    />
                    {selectedArm.mountType === 'wall' ? (
                      <Field
                        label="Wall anchor height Z"
                        value={selectedArm.anchorZ}
                        min={60}
                        max={210}
                        step={0.5}
                        onChange={v => editArm(selectedArm.id, 'anchorZ', v)}
                      />
                    ) : (
                      <Field
                        label="Clamp depth from desk rear"
                        value={selectedArm.anchorDepth}
                        min={1}
                        max={Math.max(10, doc.room.deskDepth - 5)}
                        step={0.5}
                        onChange={v => editArm(selectedArm.id, 'anchorDepth', v)}
                      />
                    )}
                  </PanelSection>

                  <PanelSection title="Arm geometry" subtitle="Link lengths & offsets · cm" defaultOpen={false}>
                    <Field
                      label={selectedArm.mountType === 'wall' ? 'Wall standoff' : 'Clamp post height'}
                      value={selectedArm.standoff}
                      min={1}
                      max={45}
                      step={0.5}
                      onChange={v => editArm(selectedArm.id, 'standoff', v)}
                    />
                    <Field
                      label="Lower link (L1)"
                      value={selectedArm.lowerLength}
                      min={8}
                      max={50}
                      step={0.5}
                      onChange={v => editArm(selectedArm.id, 'lowerLength', v)}
                    />
                    <Field
                      label="Upper gas link (L2)"
                      value={selectedArm.upperLength}
                      min={8}
                      max={50}
                      step={0.5}
                      onChange={v => editArm(selectedArm.id, 'upperLength', v)}
                    />
                    <Field
                      label="Head-to-VESA offset"
                      value={selectedArm.headOffset}
                      min={0}
                      max={15}
                      step={0.5}
                      onChange={v => editArm(selectedArm.id, 'headOffset', v)}
                    />
                  </PanelSection>

                  <PanelSection title="Joint limits" subtitle="Swivel, elevation & tilt bounds · degrees" defaultOpen={false}>
                    <div className="inspector-columns">
                      <Field
                        label="Base yaw min"
                        value={selectedArm.limits.baseYawMin}
                        min={-180}
                        max={selectedArm.limits.baseYawMax}
                        step={5}
                        unit="°"
                        slider={false}
                        onChange={v => editArmLimit(selectedArm.id, 'baseYawMin', v)}
                      />
                      <Field
                        label="Base yaw max"
                        value={selectedArm.limits.baseYawMax}
                        min={selectedArm.limits.baseYawMin}
                        max={180}
                        step={5}
                        unit="°"
                        slider={false}
                        onChange={v => editArmLimit(selectedArm.id, 'baseYawMax', v)}
                      />
                    </div>
                    <div className="inspector-columns">
                      <Field
                        label="Elbow min"
                        value={selectedArm.limits.elbowYawMin}
                        min={-180}
                        max={selectedArm.limits.elbowYawMax}
                        step={5}
                        unit="°"
                        slider={false}
                        onChange={v => editArmLimit(selectedArm.id, 'elbowYawMin', v)}
                      />
                      <Field
                        label="Elbow max"
                        value={selectedArm.limits.elbowYawMax}
                        min={selectedArm.limits.elbowYawMin}
                        max={180}
                        step={5}
                        unit="°"
                        slider={false}
                        onChange={v => editArmLimit(selectedArm.id, 'elbowYawMax', v)}
                      />
                    </div>
                    <div className="inspector-columns">
                      <Field
                        label="Elevation min"
                        value={selectedArm.limits.elevationMin}
                        min={-80}
                        max={selectedArm.limits.elevationMax}
                        step={5}
                        unit="°"
                        slider={false}
                        onChange={v => editArmLimit(selectedArm.id, 'elevationMin', v)}
                      />
                      <Field
                        label="Elevation max"
                        value={selectedArm.limits.elevationMax}
                        min={selectedArm.limits.elevationMin}
                        max={85}
                        step={5}
                        unit="°"
                        slider={false}
                        onChange={v => editArmLimit(selectedArm.id, 'elevationMax', v)}
                      />
                    </div>
                  </PanelSection>

                  {selectedArmSolution && (
                    <PanelSection title="Live kinematics" subtitle="Analytical IK readout">
                      <div className="readings">
                        <div>
                          <span>Reach / Max span</span>
                          <strong>
                            {(selectedArmSolution.reachMm / 10).toFixed(1)} / {(selectedArmSolution.maxReachMm / 10).toFixed(1)} cm
                          </strong>
                        </div>
                        <div>
                          <span>Base / Elbow yaw</span>
                          <strong>
                            {selectedArmSolution.anglesDeg.baseYaw}° / {selectedArmSolution.anglesDeg.elbowYaw}°
                          </strong>
                        </div>
                        <div>
                          <span>Gas elevation</span>
                          <strong>{selectedArmSolution.anglesDeg.elevation}°</strong>
                        </div>
                        <div>
                          <span>Head yaw / pitch / roll</span>
                          <strong>
                            {selectedArmSolution.anglesDeg.headYaw}° / {selectedArmSolution.anglesDeg.headPitch}° /{' '}
                            {selectedArmSolution.anglesDeg.vesaRoll}°
                          </strong>
                        </div>
                      </div>
                      {selectedArmSolution.warnings.length > 0 && (
                        <div className="checks checks-warning">
                          <strong>Arm limit notices</strong>
                          {selectedArmSolution.warnings.map((w, i) => (
                            <p key={i}>• {w}</p>
                          ))}
                        </div>
                      )}
                    </PanelSection>
                  )}
                </>
              )}
            </>
          )}

          {tab === 'room' && (
            <>
              <PanelSection title="Saved layouts" subtitle="Switch or manage arrangements in this project">
                <div className="text-field">
                  <label htmlFor="layout-name">Active layout name</label>
                  <input
                    id="layout-name"
                    type="text"
                    value={activeLayout.name}
                    onChange={e => renameActiveLayout(e.target.value)}
                  />
                </div>
                <div className="button-pair">
                  <Button onClick={duplicateLayout}>+ Duplicate layout</Button>
                  <Button disabled={doc.layouts.length <= 1} onClick={deleteActiveLayout}>
                    Delete layout
                  </Button>
                </div>
              </PanelSection>

              <PanelSection title="Starter templates" subtitle="Replace workspace with a complete preset">
                <div className="template-grid">
                  {STARTER_TEMPLATES.map(t => (
                    <button
                      key={t.id}
                      type="button"
                      className="template-card"
                      onClick={() => applyStarterTemplate(t.id)}
                    >
                      <strong>{t.name}</strong>
                      <small>{t.description}</small>
                    </button>
                  ))}
                </div>
              </PanelSection>

              <PanelSection title="Desk & wall" subtitle="Dimensions in cm">
                <Field label="Desk width" value={doc.room.deskWidth} min={60} max={260} step={1} onChange={v => editRoom('deskWidth', v)} />
                <Field label="Desk depth" value={doc.room.deskDepth} min={40} max={120} step={1} onChange={v => editRoom('deskDepth', v)} />
                <Field label="Desk height" value={doc.room.deskHeight} min={55} max={130} step={0.5} onChange={v => editRoom('deskHeight', v)} />
                <Field label="Desktop thickness" value={doc.room.deskThickness} min={1} max={8} step={0.5} onChange={v => editRoom('deskThickness', v)} />
                <Field label="Wall-to-desk gap" value={doc.room.wallClearance} min={0} max={30} step={0.5} onChange={v => editRoom('wallClearance', v)} />
                <Field label="Wall width" value={doc.room.wallWidth} min={140} max={420} step={5} onChange={v => editRoom('wallWidth', v)} />
                <Field label="Wall height" value={doc.room.wallHeight} min={180} max={360} step={5} onChange={v => editRoom('wallHeight', v)} />
                <label className="lab-toggle">
                  <input
                    type="checkbox"
                    checked={doc.room.showShelf}
                    onChange={e => editRoom('showShelf', e.target.checked)}
                  />
                  Show overhead wall shelf
                </label>
                {doc.room.showShelf && (
                  <>
                    <Field
                      label="Shelf underside height"
                      value={doc.room.shelfHeight}
                      min={doc.room.deskHeight + 25}
                      max={280}
                      step={1}
                      onChange={v => editRoom('shelfHeight', v)}
                    />
                    <Field label="Shelf depth" value={doc.room.shelfDepth} min={10} max={60} step={1} onChange={v => editRoom('shelfDepth', v)} />
                    <Field label="Shelf width" value={doc.room.shelfWidth} min={60} max={260} step={1} onChange={v => editRoom('shelfWidth', v)} />
                  </>
                )}
              </PanelSection>

              <PanelSection title="Viewer eye reference" subtitle="Ergonomic target for screen aiming" defaultOpen={false}>
                <Field label="Eye X from desk left" value={doc.room.eyeX} min={0} max={doc.room.deskWidth} step={1} onChange={v => editRoom('eyeX', v)} />
                <Field label="Eye depth from wall" value={doc.room.eyeDepth} min={40} max={150} step={1} onChange={v => editRoom('eyeDepth', v)} />
                <Field label="Eye height from floor" value={doc.room.eyeHeight} min={90} max={180} step={1} onChange={v => editRoom('eyeHeight', v)} />
              </PanelSection>
            </>
          )}

          {tab === 'inspect' && (
            <>
              <PanelSection title="Diagnostics" subtitle="Clearance, collision & arm reach checks">
                <div className={`checks ${analysis.warnings.length ? 'checks-warning' : ''}`} style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
                  <strong>
                    {analysis.warnings.length
                      ? `${analysis.warnings.length} active check${analysis.warnings.length > 1 ? 's' : ''}`
                      : 'All configured envelope and reach checks clear'}
                  </strong>
                  {analysis.warnings.map((w, i) => (
                    <p key={i} className={`diag-${w.severity}`}>
                      • {w.message}
                    </p>
                  ))}
                </div>
              </PanelSection>

              <PanelSection title="Measurements" subtitle="Live 3D geometry · cm">
                <MeasurementInspector measurements={analysis.measurements} />
              </PanelSection>

              <PanelSection title="Project data" subtitle="Autosaves locally · portable JSON export">
                <div className="text-field">
                  <label htmlFor="proj-name">Project name</label>
                  <input
                    id="proj-name"
                    type="text"
                    value={doc.name}
                    onChange={e => setDoc(prev => ({ ...prev, name: e.target.value }))}
                  />
                </div>
                <div className="data-actions">
                  <Button onClick={exportProject}>↓ Export JSON</Button>
                  <Button onClick={() => fileInputRef.current?.click()}>↑ Import JSON</Button>
                </div>
                <Button className="danger" onClick={resetAll}>
                  Reset to default project
                </Button>
              </PanelSection>
            </>
          )}

          <div className="footer-note">
            <b>Planning tool only.</b> Always verify physical monitor dimensions, VESA clearances, wall construction,
            stud locations, and hardware load ratings before drilling or mounting.
          </div>
        </div>
      </aside>
    </div>
  );
}
