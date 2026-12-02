import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  buildWebSocketUrl,
  isFirebaseMode,
  setActiveProjectIdContext,
} from '../api';
import { firebaseApi } from '../services/firebaseBackend';
import type {
  ActivityLog,
  ActorIdentity,
  ChecklistItem,
  OnlineParticipant,
  ProjectDetail,
  ProjectSnapshot,
  PropItem,
  ReadinessRecord,
  SceneItem,
  WorkspaceTab,
} from '../types';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

function recomputeMetrics(snap: ProjectSnapshot): ProjectSnapshot {
  const allChecks = snap.scenes.flatMap((s) => s.checklist_items);
  const allReady = snap.scenes.flatMap((s) => s.readiness_records);
  const checklistTotal = allChecks.length;
  const checklistCompleted = allChecks.filter((c) => c.status === 'completed').length;
  const checklistInProgress = allChecks.filter((c) => c.status === 'in_progress').length;
  const checklistIssues = allChecks.filter((c) => c.status === 'issue').length;
  const readinessIssues = allReady.filter((r) => r.status === 'issue').length;
  const activeScene =
    snap.scenes.find((s) => s.status === 'in_progress') ||
    snap.scenes.find((s) => s.status === 'pending') ||
    snap.scenes[0] ||
    null;

  const propsTotalUnits = snap.props.reduce((acc, p) => acc + p.total_quantity, 0);
  const propsOutstandingUnits = snap.props.reduce((acc, p) => acc + p.outstanding_quantity, 0);
  const propsDamagedRecords = snap.props.reduce(
    (acc, p) => acc + p.checkouts.filter((c) => c.status === 'damaged_or_lost').length,
    0
  );

  return {
    ...snap,
    metrics: {
      scene_total: snap.scenes.length,
      scene_completed: snap.scenes.filter((s) => s.status === 'completed').length,
      active_scene_id: activeScene ? activeScene.id : null,
      active_scene_title: activeScene ? activeScene.title : '',
      checklist_total: checklistTotal,
      checklist_completed: checklistCompleted,
      checklist_in_progress: checklistInProgress,
      checklist_issues: checklistIssues,
      readiness_issues: readinessIssues,
      total_issues: checklistIssues + readinessIssues,
      completion_rate: checklistTotal
        ? Math.round((checklistCompleted / checklistTotal) * 1000) / 10
        : 0,
      props_total_units: propsTotalUnits,
      props_outstanding_units: propsOutstandingUnits,
      props_damaged_records: propsDamagedRecords,
    },
  };
}

function prependActivity(activities: ActivityLog[], next?: ActivityLog): ActivityLog[] {
  if (!next) return activities;
  const deduped = activities.filter((a) => a.id !== next.id);
  return [next, ...deduped].slice(0, 80);
}

export function useProjectRealtime(
  projectId: number,
  identity: ActorIdentity | null,
  activeTab: WorkspaceTab
) {
  const [snapshot, setSnapshot] = useState<ProjectSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [flashKeys, setFlashKeys] = useState<Set<string>>(new Set());

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);
  const unitNameRef = useRef('');

  const triggerFlash = useCallback((key: string) => {
    setFlashKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    window.setTimeout(() => {
      setFlashKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, 2000);
  }, []);

  const sessionIdRef = useRef(
    `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  );

  useEffect(() => {
    setActiveProjectIdContext(projectId);
  }, [projectId]);

  const refreshSnapshot = useCallback(async () => {
    if (isFirebaseMode()) return;
    try {
      const data = await api.getProjectSnapshot(projectId);
      setSnapshot(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入演習資料失敗');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (isFirebaseMode()) return;
    setLoading(true);
    refreshSnapshot();
  }, [refreshSnapshot]);

  // Firebase Firestore Real-time Listener Mode
  useEffect(() => {
    if (!isFirebaseMode()) return;
    setLoading(true);
    setConnectionState('connecting');
    const unsubscribe = firebaseApi.subscribeProjectSnapshot(
      projectId,
      identity
        ? {
            sessionId: sessionIdRef.current,
            actor_name: identity.actor_name,
            actor_role: identity.actor_role,
            unit_id: identity.unit_id,
            current_view: activeTab,
          }
        : null,
      {
        onSnapshot: (snap) => {
          setSnapshot(snap);
          setError(null);
          setLoading(false);
        },
        onError: (err) => {
          setError(err.message);
          setLoading(false);
          setConnectionState('reconnecting');
        },
        onConnected: () => {
          setConnectionState('connected');
        },
      }
    );
    return () => unsubscribe();
  }, [
    projectId,
    identity?.actor_name,
    identity?.actor_role,
    identity?.unit_id,
    activeTab,
  ]);

  useEffect(() => {
    if (!snapshot || !identity) {
      unitNameRef.current = '';
      return;
    }
    const found = snapshot.units.find((u) => u.id === identity.unit_id);
    unitNameRef.current = found ? found.name : '';
  }, [snapshot, identity]);

  // Connect WebSocket once user has chosen an identity (non-Firebase local/server mode)
  useEffect(() => {
    if (isFirebaseMode() || !identity) return;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const url = buildWebSocketUrl(projectId, {
        actor_name: identity.actor_name,
        actor_role: identity.actor_role,
        unit_id: identity.unit_id,
        unit_name: unitNameRef.current,
        view: activeTab,
      });

      setConnectionState(retryCountRef.current === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        const wasReconnect = retryCountRef.current > 0;
        retryCountRef.current = 0;
        setConnectionState('connected');
        if (wasReconnect) {
          refreshSnapshot();
        }
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          const { type, payload } = msg;
          if (!type || type === 'pong') return;

          if (type === 'presence.sync') {
            const participants = payload?.online_participants as OnlineParticipant[] | undefined;
            if (participants) {
              setSnapshot((prev) =>
                prev ? { ...prev, online_participants: participants } : prev
              );
            }
            return;
          }

          if (type === 'readiness.updated') {
            const rec = payload?.readiness as ReadinessRecord | undefined;
            const act = payload?.activity as ActivityLog | undefined;
            if (rec) {
              triggerFlash(`readiness-${rec.scene_id}-${rec.unit_id}`);
              setSnapshot((prev) => {
                if (!prev) return prev;
                const scenes = prev.scenes.map((sc) => {
                  if (sc.id !== rec.scene_id) return sc;
                  const exists = sc.readiness_records.some((r) => r.unit_id === rec.unit_id);
                  const records = exists
                    ? sc.readiness_records.map((r) => (r.unit_id === rec.unit_id ? rec : r))
                    : [...sc.readiness_records, rec];
                  return { ...sc, readiness_records: records };
                });
                return recomputeMetrics({
                  ...prev,
                  scenes,
                  activities: prependActivity(prev.activities, act),
                });
              });
            }
            return;
          }

          if (type === 'checklist.updated') {
            const action = payload?.action as string | undefined;
            const sceneId = payload?.scene_id as number | undefined;
            const act = payload?.activity as ActivityLog | undefined;
            if (action === 'deleted') {
              const itemId = payload?.item_id as number;
              setSnapshot((prev) => {
                if (!prev) return prev;
                const scenes = prev.scenes.map((sc) =>
                  sc.id === sceneId
                    ? { ...sc, checklist_items: sc.checklist_items.filter((i) => i.id !== itemId) }
                    : sc
                );
                return recomputeMetrics({
                  ...prev,
                  scenes,
                  activities: prependActivity(prev.activities, act),
                });
              });
            } else if (action === 'batch_created') {
              const items = (payload?.items || []) as ChecklistItem[];
              setSnapshot((prev) => {
                if (!prev) return prev;
                const scenes = prev.scenes.map((sc) => {
                  if (sc.id !== sceneId) return sc;
                  const existingIds = new Set(sc.checklist_items.map((i) => i.id));
                  const merged = [
                    ...sc.checklist_items,
                    ...items.filter((i) => !existingIds.has(i.id)),
                  ];
                  return { ...sc, checklist_items: merged };
                });
                return recomputeMetrics({
                  ...prev,
                  scenes,
                  activities: prependActivity(prev.activities, act),
                });
              });
            } else if (payload?.item) {
              const item = payload.item as ChecklistItem;
              triggerFlash(`checklist-${item.id}`);
              setSnapshot((prev) => {
                if (!prev) return prev;
                const scenes = prev.scenes.map((sc) => {
                  if (sc.id !== item.scene_id) return sc;
                  const exists = sc.checklist_items.some((i) => i.id === item.id);
                  const list = exists
                    ? sc.checklist_items.map((i) => (i.id === item.id ? item : i))
                    : [...sc.checklist_items, item];
                  return { ...sc, checklist_items: list };
                });
                return recomputeMetrics({
                  ...prev,
                  scenes,
                  activities: prependActivity(prev.activities, act),
                });
              });
            }
            return;
          }

          if (type === 'scene.updated') {
            const action = payload?.action as string | undefined;
            const act = payload?.activity as ActivityLog | undefined;
            if (action === 'deleted') {
              const sceneId = payload?.scene_id as number;
              setSnapshot((prev) =>
                prev
                  ? recomputeMetrics({
                      ...prev,
                      scenes: prev.scenes.filter((s) => s.id !== sceneId),
                      activities: prependActivity(prev.activities, act),
                    })
                  : prev
              );
            } else if (payload?.scene) {
              const scene = payload.scene as SceneItem;
              triggerFlash(`scene-${scene.id}`);
              setSnapshot((prev) => {
                if (!prev) return prev;
                const exists = prev.scenes.some((s) => s.id === scene.id);
                const scenes = exists
                  ? prev.scenes.map((s) => (s.id === scene.id ? scene : s))
                  : [...prev.scenes, scene];
                scenes.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
                return recomputeMetrics({
                  ...prev,
                  scenes,
                  activities: prependActivity(prev.activities, act),
                });
              });
            }
            return;
          }

          if (type === 'props.updated') {
            const action = payload?.action as string | undefined;
            const act = payload?.activity as ActivityLog | undefined;
            if (action === 'deleted') {
              const propId = payload?.prop_id as number;
              setSnapshot((prev) =>
                prev
                  ? recomputeMetrics({
                      ...prev,
                      props: prev.props.filter((p) => p.id !== propId),
                      activities: prependActivity(prev.activities, act),
                    })
                  : prev
              );
            } else if (payload?.prop) {
              const prop = payload.prop as PropItem;
              triggerFlash(`prop-${prop.id}`);
              setSnapshot((prev) => {
                if (!prev) return prev;
                const exists = prev.props.some((p) => p.id === prop.id);
                const props = exists
                  ? prev.props.map((p) => (p.id === prop.id ? prop : p))
                  : [...prev.props, prop];
                return recomputeMetrics({
                  ...prev,
                  props,
                  activities: prependActivity(prev.activities, act),
                });
              });
            }
            return;
          }

          if (type === 'project.updated' && payload?.project) {
            const proj = payload.project as ProjectDetail;
            const act = payload?.activity as ActivityLog | undefined;
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    project: proj,
                    activities: prependActivity(prev.activities, act),
                  }
                : prev
            );
            return;
          }

          if (type === 'setup.updated') {
            refreshSnapshot();
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (disposed) return;
        retryCountRef.current += 1;
        setConnectionState('reconnecting');
        const delay = Math.min(1000 * Math.pow(1.6, retryCountRef.current - 1), 10000);
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [projectId, identity?.actor_name, identity?.actor_role, identity?.unit_id, refreshSnapshot, triggerFlash]);

  // Notify WebSocket room when user switches view tab
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && identity) {
      ws.send(
        JSON.stringify({
          type: 'presence.update',
          actor_name: identity.actor_name,
          actor_role: identity.actor_role,
          unit_id: identity.unit_id,
          unit_name: unitNameRef.current,
          current_view: activeTab,
        })
      );
    }
  }, [activeTab, identity]);

  return {
    snapshot,
    loading,
    error,
    connectionState,
    flashKeys,
    refreshSnapshot,
  };
}
