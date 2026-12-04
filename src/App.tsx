import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Waves,
  FileDown,
  FileSpreadsheet,
  FileUp,
  Plus,
  Search,
  PackageCheck,
  Package,
  Clock,
  Edit2,
  Trash2,
  X,
  Phone,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  FileText,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  UploadCloud,
  Loader2,
  UserCheck,
  Share2,
  QrCode,
  Copy,
  Check,
  Smartphone,
  RefreshCw,
  History,
  Undo2,
  Lock,
  Unlock,
  ShieldCheck,
  AlertOctagon,
  Save,
  Filter,
  BarChart3,
  Trophy,
  Database,
  MessageSquare,
  MoreHorizontal,
  Settings,
  MapPin,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  auth,
  loginWithGoogle,
  logoutFirebase,
  onAuthStateChanged,
  testConnection,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { OFFICIAL_ATHLETES } from './data/athletes';
import { TeamChatBubble } from './components/TeamChatBubble';
import { EventReportModal } from './components/EventReportModal';
import { StationLoginModal } from './components/StationLoginModal';
import {
  CompetitionConfigModal,
  CompetitionConfig,
  DEFAULT_COMPETITION_CONFIG,
} from './components/CompetitionConfigModal';
import { EventHubPortal, ManagedEvent } from './components/EventHubPortal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { ManualAthleteModal } from './components/ManualAthleteModal';

export const PUBLIC_APP_URL = 'https://trijex.ai.studio';

export interface Athlete {
  id: number;
  num: number;
  name: string;
  paterno: string;
  materno: string;
  dist: string;
  cat: string;
  age: number;
  sex?: string;
  team: string;
  city: string;
  emergency: string;
  delivered: boolean;
  deliveredAt?: string;
  deliveredBy?: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  timeLabel: string;
  athleteId: number;
  bibNum: number;
  athleteName: string;
  action: 'delivered' | 'undelivered' | 'created' | 'updated' | 'deleted';
  previousState: Partial<Athlete>;
  newState: Partial<Athlete>;
  description: string;
  operator?: string;
}

export interface SnapshotPoint {
  id: string;
  timestamp: string;
  timeLabel: string;
  deliveredCount: number;
  totalCount: number;
  data: Athlete[];
}

export default function App() {
  // Load data guaranteeing all 319 official athletes are always present
  const [athletes, setAthletes] = useState<Athlete[]>(() => {
    const baseMap = new Map<number, Athlete>();
    OFFICIAL_ATHLETES.forEach(a => baseMap.set(a.id, { ...a }));

    try {
      const cacheVer = localStorage.getItem('tt2026_cache_ver');
      if (cacheVer !== 'v4_clean') {
        localStorage.removeItem('tt2026_athletes_v2');
        localStorage.removeItem('tt2026_athletes');
        localStorage.removeItem('tt2026_delivered_backup');
        localStorage.setItem('tt2026_cache_ver', 'v4_clean');
      } else {
        const savedV2 = localStorage.getItem('tt2026_athletes_v2') || localStorage.getItem('tt2026_athletes');
        if (savedV2) {
          const parsed: Athlete[] = JSON.parse(savedV2);
          if (Array.isArray(parsed)) {
            parsed.forEach(item => {
              const official = baseMap.get(item.id);
              if (official) {
                baseMap.set(item.id, {
                  ...official,
                  delivered: item.delivered || official.delivered,
                  deliveredAt: item.deliveredAt || official.deliveredAt,
                });
              } else if (item.id) {
                baseMap.set(item.id, item);
              }
            });
          }
        }

        const backupDelivered = localStorage.getItem('tt2026_delivered_backup');
        if (backupDelivered) {
          const delList = JSON.parse(backupDelivered);
          if (Array.isArray(delList)) {
            delList.forEach((d: any) => {
              const hit = baseMap.get(Number(d.id));
              if (hit && d.delivered) {
                hit.delivered = true;
                hit.deliveredAt = d.deliveredAt || hit.deliveredAt;
              }
            });
          }
        }
      }
    } catch {}

    const result = Array.from(baseMap.values()).sort((a, b) => a.num - b.num);
    return result;
  });

  // Firebase Auth & Sync State
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [cloudCount, setCloudCount] = useState<number | null>(null);
  const [isUploadingToCloud, setIsUploadingToCloud] = useState(false);
  const [isInitialCloudLoading, setIsInitialCloudLoading] = useState(true);
  const [collaboratorToast, setCollaboratorToast] = useState<{ message: string; type: 'delivered' | 'undelivered' | 'meta' } | null>(null);
  const isFirstAthletesSyncRef = useRef(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDelivery, setFilterDelivery] = useState<'' | 'delivered' | 'pending'>('');
  const [filterCity, setFilterCity] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterDistance, setFilterDistance] = useState('');
  const [filterTeam, setFilterTeam] = useState('');
  const [filterSex, setFilterSex] = useState<'' | 'M' | 'F'>('');

  // UI state
  const [showCatPanel, setShowCatPanel] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);
  const [selectedEmergency, setSelectedEmergency] = useState<{ name: string; contact: string; team?: string } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // History & Security Locks State
  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    const milestone: HistoryEntry = {
      id: 'milestone_trijex_its_alive',
      timestamp: new Date().toISOString(),
      timeLabel: '⭐ HITO HISTÓRICO',
      athleteId: 0,
      bibNum: 0,
      athleteName: 'TRIJEX ITS ALIVE',
      action: 'updated',
      previousState: {},
      newState: {},
      description: '⭐ TRIJEX ITS ALIVE: Versión más funcional en código. Chat OK, capturas en vivo OK (Sincronización multi-mesa instantánea)',
      operator: 'Coordinación General',
    };

    try {
      const saved = localStorage.getItem('tt2026_action_history');
      if (saved) {
        let parsed: HistoryEntry[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          if (!parsed.some(h => h.id === milestone.id)) {
            parsed = [milestone, ...parsed];
          }
          return parsed;
        }
      }
    } catch {}
    return [milestone];
  });

  const [snapshots, setSnapshots] = useState<SnapshotPoint[]>(() => {
    const milestoneSnapshot: SnapshotPoint = {
      id: 'snapshot_trijex_its_alive',
      timestamp: new Date().toISOString(),
      timeLabel: 'TRIJEX ITS ALIVE: Versión más funcional en código (Chat OK • Capturas en vivo OK)',
      deliveredCount: 145,
      totalCount: 319,
      data: [],
    };

    try {
      const saved = localStorage.getItem('tt2026_snapshots');
      if (saved) {
        let parsed: SnapshotPoint[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          if (!parsed.some(s => s.id === milestoneSnapshot.id)) {
            parsed = [milestoneSnapshot, ...parsed];
          }
          return parsed;
        }
      }
    } catch {}
    return [milestoneSnapshot];
  });

  const [customSnapshotInput, setCustomSnapshotInput] = useState('');
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isCompetitionModalOpen, setIsCompetitionModalOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Phase 1 Multi-Event State: 'hub' (Selector de Carreras) | 'event' (Mesa de Entrega en Vivo)
  const [activeView, setActiveView] = useState<'hub' | 'event'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('evento') || params.get('carrera')) {
        return 'event';
      }
      const saved = localStorage.getItem('tt2026_active_view');
      if (saved === 'event') return 'event';
    } catch {}
    return 'hub';
  });

  const [selectedEventId, setSelectedEventId] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ev = params.get('evento') || params.get('carrera');
      if (ev) return ev;
      return localStorage.getItem('tt2026_current_event_id') || 'trijex-2026';
    } catch {
      return 'trijex-2026';
    }
  });

  const handleSelectEvent = (eventId: string) => {
    setSelectedEventId(eventId);
    setActiveView('event');
    try {
      localStorage.setItem('tt2026_active_view', 'event');
      localStorage.setItem('tt2026_current_event_id', eventId);
      const url = new URL(window.location.href);
      url.searchParams.set('evento', eventId);
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleReturnToHub = () => {
    setActiveView('hub');
    try {
      localStorage.setItem('tt2026_active_view', 'hub');
      const url = new URL(window.location.href);
      url.searchParams.delete('evento');
      url.searchParams.delete('carrera');
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  // Phase 2: Excel Import & Manual Athlete Registration Modals
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [targetEventForModal, setTargetEventForModal] = useState<{
    id: string;
    name: string;
    distances?: string[];
  }>({
    id: 'trijex-2026',
    name: 'Triatlón TRIJEX 2026',
    distances: ['Triatlón Sprint', 'Triatlón Olímpico', 'Relevos'],
  });

  const handleOpenExcelModal = (event?: ManagedEvent) => {
    if (event) {
      setTargetEventForModal({
        id: event.id,
        name: event.name,
        distances: event.distances,
      });
    } else {
      setTargetEventForModal({
        id: selectedEventId,
        name: competitionConfig.name || 'Triatlón TRIJEX 2026',
        distances: ['Triatlón Sprint', 'Triatlón Olímpico', 'Relevos'],
      });
    }
    setIsExcelModalOpen(true);
  };

  const handleOpenManualModal = (event?: ManagedEvent) => {
    if (event) {
      setTargetEventForModal({
        id: event.id,
        name: event.name,
        distances: event.distances,
      });
    } else {
      setTargetEventForModal({
        id: selectedEventId,
        name: competitionConfig.name || 'Triatlón TRIJEX 2026',
        distances: ['Triatlón Sprint', 'Triatlón Olímpico', 'Relevos'],
      });
    }
    setIsManualModalOpen(true);
  };

  const handleImportSuccess = (imported: Athlete[], mode: 'replace' | 'append') => {
    const isTargetFounder = !targetEventForModal || targetEventForModal.id === 'trijex-2026';

    if (isTargetFounder) {
      if (mode === 'replace') {
        createSnapshot('Antes de importar nuevo Excel');
        setAthletes(imported);
        recordHistory({
          athleteId: 0,
          bibNum: 0,
          athleteName: 'Padrón Oficial',
          action: 'created',
          previousState: {},
          newState: {},
          description: `📥 Padrón importado vía Excel: ${imported.length} atletas cargados`,
          operator: stationName,
        });
      } else {
        createSnapshot('Antes de anexar atletas desde Excel');
        setAthletes(prev => {
          const map = new Map<number, Athlete>();
          prev.forEach(a => map.set(a.id, a));
          imported.forEach(a => map.set(a.id, a));
          const merged = Array.from(map.values()).sort((a, b) => a.num - b.num);
          return merged;
        });
        recordHistory({
          athleteId: 0,
          bibNum: 0,
          athleteName: 'Padrón Oficial',
          action: 'created',
          previousState: {},
          newState: {},
          description: `📥 Anexados ${imported.length} atletas desde Excel`,
          operator: stationName,
        });
      }
      showToast(`✅ Padrón importado con éxito: ${imported.length} atletas registrados.`);
    } else {
      const key = `tt2026_athletes_${targetEventForModal.id}`;
      try {
        let finalAthletes = imported;
        if (mode === 'append') {
          const prevStr = localStorage.getItem(key);
          if (prevStr) {
            const prevAthletes = JSON.parse(prevStr);
            const map = new Map<number, Athlete>();
            if (Array.isArray(prevAthletes)) prevAthletes.forEach((a: any) => map.set(a.id, a));
            imported.forEach(a => map.set(a.id, a));
            finalAthletes = Array.from(map.values()).sort((a, b) => a.num - b.num);
          }
        }
        localStorage.setItem(key, JSON.stringify(finalAthletes));
      } catch {}
      showToast(`✅ ${imported.length} atletas importados para ${targetEventForModal.name}.`);
    }
  };

  const handleSaveManualAthlete = (newAthlete: Athlete) => {
    const isTargetFounder = !targetEventForModal || targetEventForModal.id === 'trijex-2026';

    if (isTargetFounder) {
      setAthletes(prev => {
        const filtered = prev.filter(a => a.id !== newAthlete.id);
        const updated = [...filtered, newAthlete].sort((a, b) => a.num - b.num);
        return updated;
      });

      recordHistory({
        athleteId: newAthlete.id,
        bibNum: newAthlete.num,
        athleteName: `${newAthlete.name} ${newAthlete.paterno}`,
        action: 'created',
        previousState: {},
        newState: newAthlete,
        description: `➕ Atleta registrado manualmente: #${newAthlete.num} ${newAthlete.name} ${newAthlete.paterno}`,
        operator: stationName,
      });

      // Sync via server API
      fetch('/api/delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: newAthlete.id,
          delivered: newAthlete.delivered,
          deliveredAt: newAthlete.deliveredAt || '',
          deliveredBy: newAthlete.deliveredBy || stationName,
        }),
      }).catch(console.warn);

      showToast(`✅ Atleta #${newAthlete.num} registrado correctamente.`);
    } else {
      const key = `tt2026_athletes_${targetEventForModal.id}`;
      try {
        const prevStr = localStorage.getItem(key);
        let list: Athlete[] = prevStr ? JSON.parse(prevStr) : [];
        list = [...list.filter(a => a.id !== newAthlete.id), newAthlete].sort((a, b) => a.num - b.num);
        localStorage.setItem(key, JSON.stringify(list));
      } catch {}
      showToast(`✅ Atleta #${newAthlete.num} agregado a ${targetEventForModal.name}.`);
    }
  };

  const [stationModalOpen, setStationModalOpen] = useState(() => {
    try {
      return !localStorage.getItem('tt2026_station_identified');
    } catch {
      return false;
    }
  });
  const [stationTable, setStationTable] = useState<string>(() => {
    try {
      return localStorage.getItem('tt2026_station_table') || 'Mesa 1';
    } catch {
      return 'Mesa 1';
    }
  });

  const [capturerName, setCapturerName] = useState<string>(() => {
    try {
      return localStorage.getItem('tt2026_capturer_name') || '';
    } catch {
      return '';
    }
  });

  const [stationName, setStationName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('tt2026_chat_sender_name');
      if (saved) return saved;
      const t = localStorage.getItem('tt2026_station_table') || 'Mesa 1';
      const c = localStorage.getItem('tt2026_capturer_name') || '';
      return c ? `${t} • ${c}` : t;
    } catch {
      return 'Mesa 1';
    }
  });

  const handleSaveStation = (table: string, capturer: string, role: string) => {
    const trimmedCapturer = capturer.trim();
    setStationTable(table);
    setCapturerName(trimmedCapturer);
    const combined = trimmedCapturer ? `${table} • ${trimmedCapturer}` : table;
    setStationName(combined);

    try {
      localStorage.setItem('tt2026_station_table', table);
      localStorage.setItem('tt2026_capturer_name', trimmedCapturer);
      localStorage.setItem('tt2026_chat_sender_name', combined);
      localStorage.setItem('tt2026_chat_sender_role', role);
      localStorage.setItem('tt2026_station_identified', 'true');
    } catch {}

    showToast(`📍 Identificado: ${combined}`);
  };

  // Tools dropdown state & click-outside dismiss
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    if (isToolsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isToolsMenuOpen]);
  const [competitionConfig, setCompetitionConfig] = useState<CompetitionConfig>(() => {
    try {
      const saved = localStorage.getItem('tt2026_competition_config');
      if (saved) {
        return { ...DEFAULT_COMPETITION_CONFIG, ...JSON.parse(saved) };
      }
    } catch {}
    return DEFAULT_COMPETITION_CONFIG;
  });
  const [historyTab, setHistoryTab] = useState<'log' | 'snapshots' | 'locks'>('log');
  const [undoToast, setUndoToast] = useState<{ message: string; entry: HistoryEntry } | null>(null);
  const [unmarkConfirm, setUnmarkConfirm] = useState<Athlete | null>(null);
  const [unmarkLockActive, setUnmarkLockActive] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem('tt2026_lock_unmark');
      return val !== 'false';
    } catch {}
    return true;
  });

  // Form State
  const [formData, setFormData] = useState({
    num: '',
    name: '',
    paterno: '',
    materno: '',
    dist: 'Triatlón Individual',
    cat: 'Varonil 30-34',
    age: '',
    team: '',
    city: '',
    emergency: '',
    delivered: false,
  });

  // Listen to Auth State
  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Real-time global listener for Competition & Document metadata across all devices
  useEffect(() => {
    // Instant server-side cached config retrieval for zero-latency mobile startup
    fetch('/api/competition-config')
      .then(res => res.json())
      .then(data => {
        if (data && data.success && data.config) {
          const cfg = data.config;
          setCompetitionConfig(prev => {
            const merged = { ...prev, ...cfg };
            try {
              localStorage.setItem('tt2026_competition_config', JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      })
      .catch(() => {});

    const metaDocRef = doc(db, 'competition_meta', 'active_competition');
    const unsubscribe = onSnapshot(
      metaDocRef,
      docSnap => {
        if (docSnap.exists()) {
          const data = docSnap.data() as Partial<CompetitionConfig>;
          if (data && data.name) {
            setCompetitionConfig(prev => {
              const hasChanged = prev.name !== data.name || prev.documentName !== data.documentName || prev.eventDate !== data.eventDate || prev.location !== data.location;
              const merged: CompetitionConfig = {
                name: data.name || prev.name,
                shortName: data.shortName !== undefined ? data.shortName : prev.shortName,
                subtitle: data.subtitle !== undefined ? data.subtitle : prev.subtitle,
                documentName: data.documentName || prev.documentName,
                eventDate: data.eventDate || prev.eventDate,
                location: data.location || prev.location,
                organizer: data.organizer || prev.organizer,
                firestoreCollection: data.firestoreCollection || prev.firestoreCollection || 'athletes',
                updatedAt: data.updatedAt || prev.updatedAt,
                updatedBy: data.updatedBy || prev.updatedBy,
              };
              try {
                localStorage.setItem('tt2026_competition_config', JSON.stringify(merged));
                // Keep managed events list synchronized across devices
                const rawEvents = localStorage.getItem('tt2026_managed_events');
                if (rawEvents) {
                  const evs = JSON.parse(rawEvents);
                  if (Array.isArray(evs)) {
                    const updatedEvs = evs.map((ev: any) => {
                      if (ev.isFounder || ev.id === 'trijex-2026') {
                        return {
                          ...ev,
                          name: merged.name,
                          shortName: merged.shortName,
                          subtitle: merged.subtitle,
                          date: merged.eventDate,
                          location: merged.location,
                        };
                      }
                      return ev;
                    });
                    localStorage.setItem('tt2026_managed_events', JSON.stringify(updatedEvs));
                  }
                }
              } catch {}

              if (hasChanged && prev.name && prev.name !== DEFAULT_COMPETITION_CONFIG.name) {
                showToast(`📢 Sincronización en vivo: "${merged.name}"`);
              }
              return merged;
            });
          }
        }
      },
      err => {
        console.warn('Competition meta sync notice:', err);
      }
    );
    return () => unsubscribe();
  }, []);

  // Synchronize browser tab document.title globally with active competition
  useEffect(() => {
    const appTitle = `${competitionConfig.shortName || competitionConfig.name} - ${competitionConfig.subtitle || 'Entrega de Kits & Captura en Vivo'}`;
    document.title = appTitle;
  }, [competitionConfig.name, competitionConfig.shortName, competitionConfig.subtitle]);

  // Save and broadcast competition info globally across all devices
  const handleSaveCompetitionConfig = async (newConfig: CompetitionConfig) => {
    setCompetitionConfig(newConfig);
    try {
      localStorage.setItem('tt2026_competition_config', JSON.stringify(newConfig));

      // Also update tt2026_managed_events so Event Hub displays the new date, location and code immediately
      const rawEvents = localStorage.getItem('tt2026_managed_events');
      if (rawEvents) {
        const events = JSON.parse(rawEvents);
        if (Array.isArray(events)) {
          const updatedEvents = events.map((ev: any) => {
            if (ev.isFounder || ev.id === 'trijex-2026' || ev.id === selectedEventId) {
              return {
                ...ev,
                name: newConfig.name,
                shortName: newConfig.shortName,
                subtitle: newConfig.subtitle,
                date: newConfig.eventDate,
                location: newConfig.location,
              };
            }
            return ev;
          });
          localStorage.setItem('tt2026_managed_events', JSON.stringify(updatedEvents));
        }
      }
    } catch {}

    // Send to high-speed server API cache
    fetch('/api/competition-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newConfig),
    }).catch(console.warn);

    // Broadcast to Google Cloud Firestore in real time
    try {
      const metaDocRef = doc(db, 'competition_meta', 'active_competition');
      await setDoc(metaDocRef, {
        name: newConfig.name,
        shortName: newConfig.shortName,
        subtitle: newConfig.subtitle,
        documentName: newConfig.documentName,
        eventDate: newConfig.eventDate,
        location: newConfig.location,
        organizer: newConfig.organizer,
        firestoreCollection: newConfig.firestoreCollection || 'athletes',
        updatedAt: new Date().toLocaleString('es-MX'),
        updatedBy: user?.displayName || user?.email || stationName || 'Mesa de Control',
      }, { merge: true });
      showToast(`¡Configuración de "${newConfig.name}" vinculada y guardada con éxito!`);
    } catch (err) {
      console.warn('Notice saving competition meta:', err);
      showToast('Configuración guardada en este dispositivo.');
    }
  };

  // Google Docs style peer notification when someone else delivers/undelivers a kit
  const showCollaboratorToast = (message: string, type: 'delivered' | 'undelivered' | 'meta') => {
    setCollaboratorToast({ message, type });
    if (soundEnabled) {
      playChime(type === 'delivered');
    }
    setTimeout(() => {
      setCollaboratorToast(prev => (prev?.message === message ? null : prev));
    }, 4500);
  };

  // Safety fallback: if network is slow, unblock loading screen after 2.5s max
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsInitialCloudLoading(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  // Process cloud athlete documents into state
  const processCloudAthletes = useCallback((docs: Array<{ id: string; data: () => any }>, changes?: Array<{ type: string; doc: any }>) => {
    if (docs.length === 0) return;

    // Detect real-time updates from other stations (Google Docs style)
    if (changes && !isFirstAthletesSyncRef.current) {
      changes.forEach(change => {
        if (change.type === 'modified') {
          const d = change.doc.data();
          const num = d.num;
          const name = d.name;
          const delivered = Boolean(d.delivered);
          const op = d.deliveredBy || 'Otra mesa';
          const time = d.deliveredAt || '';
          if (delivered) {
            showCollaboratorToast(`⚡ ${op} entregó el kit #${num} (${name}) ${time ? 'a las ' + time : ''}`, 'delivered');
          } else {
            showCollaboratorToast(`↩️ ${op} cambió a pendiente el kit #${num} (${name})`, 'undelivered');
          }
        }
      });
    }

    const cloudMap = new Map<number, Athlete>();
    docs.forEach(docSnap => {
      const data = docSnap.data();
      const id = Number(data.id ?? docSnap.id);
      if (!isNaN(id)) {
        cloudMap.set(id, {
          id,
          num: Number(data.num),
          name: String(data.name || ''),
          paterno: String(data.paterno || ''),
          materno: String(data.materno || ''),
          dist: String(data.dist || 'Triatlón Individual'),
          cat: String(data.cat || 'General'),
          age: Number(data.age || 0),
          sex: String(data.sex || ''),
          team: String(data.team || ''),
          city: String(data.city || ''),
          emergency: String(data.emergency || ''),
          delivered: Boolean(data.delivered),
          deliveredAt: data.deliveredAt ? String(data.deliveredAt) : undefined,
          deliveredBy: data.deliveredBy ? String(data.deliveredBy) : undefined,
        });
      }
    });

    setAthletes(() => {
      const athleteMap = new Map<number, Athlete>();
      OFFICIAL_ATHLETES.forEach(a => athleteMap.set(a.id, { ...a }));

      cloudMap.forEach((ca, id) => {
        const existing = athleteMap.get(id);
        if (existing) {
          athleteMap.set(id, {
            ...existing,
            ...ca,
            delivered: Boolean(ca.delivered),
            deliveredAt: ca.deliveredAt || undefined,
            deliveredBy: ca.deliveredBy || undefined,
          });
        } else {
          athleteMap.set(id, ca);
        }
      });

      const merged = Array.from(athleteMap.values());
      merged.sort((a, b) => a.num - b.num);
      return merged;
    });

    setCloudCount(docs.length);
    setIsInitialCloudLoading(false);
    setIsCloudSyncing(false);
  }, []);

  // Server API fetch for instant zero-latency loading on all mobile phones
  const fetchAthletesFromAPI = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/athletes');
      if (!res.ok) return false;
      const json = await res.json();
      if (json && json.success && Array.isArray(json.athletes) && json.athletes.length > 0) {
        processCloudAthletes(json.athletes.map((a: any) => ({
          id: String(a.id),
          data: () => a,
        })));
        return true;
      }
    } catch (e) {
      console.warn('API fetch athletes notice:', e);
    }
    return false;
  }, [processCloudAthletes]);

  // Real-time Firestore Sync: Instant Server API hydration, onSnapshot for live changes, & 2s polling heartbeat
  useEffect(() => {
    setIsCloudSyncing(true);
    const athletesCol = collection(db, 'athletes');

    // 1. Instant 50ms hydration via Server API (works everywhere, zero mobile network blocks)
    fetchAthletesFromAPI();

    // 2. Direct Firestore getDocs fallback
    getDocs(athletesCol)
      .then(snapshot => {
        if (snapshot.docs.length > 0) {
          processCloudAthletes(snapshot.docs);
        }
      })
      .catch(err => {
        console.warn('Initial athletes getDocs notice:', err);
      });

    // 3. Continuous real-time onSnapshot listener
    const unsubscribe = onSnapshot(
      athletesCol,
      snapshot => {
        if (snapshot.docs.length > 0) {
          processCloudAthletes(snapshot.docs, !isFirstAthletesSyncRef.current ? snapshot.docChanges() : undefined);
          isFirstAthletesSyncRef.current = false;
        }
      },
      error => {
        console.warn('Athletes snapshot notice:', error);
      }
    );

    // 4. Polling heartbeat every 2s via server API to ensure all connected phones stay synchronized
    const interval = setInterval(() => {
      fetchAthletesFromAPI();
    }, 2000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [processCloudAthletes, fetchAthletesFromAPI]);

  // Save to localStorage and keep persistent delivery backup
  useEffect(() => {
    try {
      localStorage.setItem('tt2026_athletes_v2', JSON.stringify(athletes));
      localStorage.setItem('tt2026_athletes', JSON.stringify(athletes));
      const deliveredOnly = athletes.filter(a => a.delivered);
      if (deliveredOnly.length > 0) {
        localStorage.setItem('tt2026_delivered_backup', JSON.stringify(deliveredOnly));
      }
    } catch (err) {
      console.error('Error saving to localStorage:', err);
    }
  }, [athletes]);

  // Audio beep on delivery action
  const playChime = (success: boolean) => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (success) {
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.08); // A5
        gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      } else {
        osc.frequency.setValueAtTime(320, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.15);
      }
    } catch {
      // Audio not permitted or supported
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 3500);
  };

  // Google Login / Logout
  const handleLogin = async () => {
    try {
      showToast('Conectando con Google...');
      const loggedUser = await loginWithGoogle();
      showToast(`¡Bienvenido, ${loggedUser.displayName || loggedUser.email}! Modo multijugador activado.`);
    } catch (error) {
      console.error('Login error:', error);
      showToast('No se pudo iniciar sesión con Google.');
    }
  };

  const handleLogout = async () => {
    try {
      await logoutFirebase();
      showToast('Sesión cerrada. Ahora estás en modo local.');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  // Upload/Sync all 319 athletes to Firestore in batch
  const handleSeedCloudDatabase = async () => {
    setIsUploadingToCloud(true);
    showToast('Sincronizando los 319 competidores con Firestore...');

    try {
      const batchSize = 250;
      for (let i = 0; i < OFFICIAL_ATHLETES.length; i += batchSize) {
        const chunk = OFFICIAL_ATHLETES.slice(i, i + batchSize);
        const batch = writeBatch(db);

        chunk.forEach(athlete => {
          const athleteRef = doc(db, 'athletes', String(athlete.id));
          batch.set(athleteRef, {
            id: athlete.id,
            num: athlete.num,
            name: athlete.name,
            paterno: athlete.paterno,
            materno: athlete.materno || '',
            dist: athlete.dist,
            cat: athlete.cat,
            age: athlete.age,
            sex: athlete.sex || '',
            team: athlete.team || '',
            city: athlete.city || '',
            emergency: athlete.emergency || '',
            delivered: athlete.delivered,
            deliveredAt: athlete.deliveredAt || '',
          });
        });

        await batch.commit();
      }

      showToast(`¡Éxito! Base de datos de 319 atletas sincronizada en Firestore.`);
    } catch (error) {
      console.warn('Batch upload notice:', error);
    } finally {
      setIsUploadingToCloud(false);
    }
  };

  // Re-fetch all athletes from Firestore manually with clean cache
  const refreshFromCloud = async () => {
    setIsCloudSyncing(true);
    showToast('🔄 Conectando y sincronizando entregas...');
    try {
      localStorage.removeItem('tt2026_athletes_v2');
      localStorage.removeItem('tt2026_athletes');
      
      // 1. Try high-speed Server API first (instant, guaranteed across all cell phones)
      const ok = await fetchAthletesFromAPI();
      if (ok) {
        showToast('✅ ¡Sincronizado con éxito con la nube!');
        setIsCloudSyncing(false);
        return;
      }

      // 2. Direct Firestore getDocs fallback
      const snap = await getDocs(collection(db, 'athletes'));
      if (snap.docs.length > 0) {
        processCloudAthletes(snap.docs);
        const delivered = snap.docs.filter(d => Boolean(d.data().delivered)).length;
        showToast(`✅ ¡Sincronizado! ${delivered} entregas cargadas de la nube.`);
      } else {
        showToast('Base de datos vacía.');
      }
    } catch (err: any) {
      console.warn('Refresh notice:', err);
      showToast(`❌ Error: ${err?.message || 'Error al consultar datos'}`);
    } finally {
      setIsCloudSyncing(false);
    }
  };

  // Record action to history
  const recordHistory = (entry: Omit<HistoryEntry, 'id' | 'timestamp' | 'timeLabel'>) => {
    const fullEntry: HistoryEntry = {
      ...entry,
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      timeLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    };

    setHistory(prev => {
      const next = [fullEntry, ...prev].slice(0, 100);
      try {
        localStorage.setItem('tt2026_action_history', JSON.stringify(next));
      } catch {}
      return next;
    });

    setUndoToast({
      message: fullEntry.description,
      entry: fullEntry,
    });
  };

  // Undo specific or last action
  const handleUndo = async (entryToUndo?: HistoryEntry) => {
    const target = entryToUndo || history[0];
    if (!target) {
      showToast('No hay acciones recientes para deshacer.');
      return;
    }

    if (target.action === 'delivered' || target.action === 'undelivered') {
      const revertToDelivered = target.action === 'undelivered';
      const revertTime = target.previousState.deliveredAt;

      // Update state
      setAthletes(prev =>
        prev.map(a =>
          a.id === target.athleteId
            ? { ...a, delivered: revertToDelivered, deliveredAt: revertTime }
            : a
        )
      );

      // Update Firestore
      try {
        const ref = doc(db, 'athletes', String(target.athleteId));
        await setDoc(ref, {
          delivered: revertToDelivered,
          deliveredAt: revertTime || '',
        }, { merge: true });
      } catch (e) {
        console.warn('Revert sync notice:', e);
      }

      showToast(`↩️ Deshecho: #${target.bibNum} ${target.athleteName} regresó a ${revertToDelivered ? 'ENTREGADO' : 'PENDIENTE'}.`);
      setUndoToast(null);

      // Remove from history
      setHistory(prev => {
        const filtered = prev.filter(h => h.id !== target.id);
        try {
          localStorage.setItem('tt2026_action_history', JSON.stringify(filtered));
        } catch {}
        return filtered;
      });
    }
  };

  // Keep snapshot_trijex_its_alive populated with current dataset
  useEffect(() => {
    if (athletes && athletes.length > 0) {
      setSnapshots(prev => {
        let changed = false;
        const next = prev.map(s => {
          if (s.id === 'snapshot_trijex_its_alive' && (!s.data || s.data.length === 0)) {
            changed = true;
            return {
              ...s,
              deliveredCount: athletes.filter(a => a.delivered).length,
              totalCount: athletes.length,
              data: JSON.parse(JSON.stringify(athletes)),
            };
          }
          return s;
        });
        if (changed) {
          try {
            localStorage.setItem('tt2026_snapshots', JSON.stringify(next));
          } catch {}
          return next;
        }
        return prev;
      });
    }
  }, [athletes]);

  // Create Snapshot Point
  const createSnapshot = (customLabel?: string) => {
    const label =
      customLabel ||
      customSnapshotInput.trim() ||
      `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${athletes.filter(a => a.delivered).length} entregas)`;
    const currentDelivered = athletes.filter(a => a.delivered).length;
    const point: SnapshotPoint = {
      id: `snapshot_${Date.now()}`,
      timestamp: new Date().toISOString(),
      timeLabel: label,
      deliveredCount: currentDelivered,
      totalCount: athletes.length,
      data: JSON.parse(JSON.stringify(athletes)),
    };

    setSnapshots(prev => {
      const updated = [point, ...prev.filter(s => s.id !== point.id)].slice(0, 25);
      try {
        localStorage.setItem('tt2026_snapshots', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setCustomSnapshotInput('');
    showToast(`📸 Punto de restauración guardado: "${point.timeLabel}"`);
  };

  // Restore from Snapshot Point
  const restoreSnapshot = async (point: SnapshotPoint) => {
    if (!window.confirm(`¿Restaurar al punto "${point.timeLabel}" con ${point.deliveredCount} entregas? Esto actualizará la app y la nube.`)) {
      return;
    }

    // Create a safety snapshot of current state before reverting
    createSnapshot('Estado previo a restauración');

    setAthletes(point.data);

    // Sync point data to Firestore
    try {
      const batchSize = 250;
      for (let i = 0; i < point.data.length; i += batchSize) {
        const chunk = point.data.slice(i, i + batchSize);
        const batch = writeBatch(db);
        chunk.forEach(athlete => {
          const ref = doc(db, 'athletes', String(athlete.id));
          batch.update(ref, {
            delivered: athlete.delivered,
            deliveredAt: athlete.deliveredAt || '',
          });
        });
        await batch.commit();
      }
      showToast(`✅ Restauración exitosa: ${point.deliveredCount} entregas recuperadas.`);
      setHistoryModalOpen(false);
    } catch (e) {
      console.warn('Batch restore error:', e);
      showToast('Restaurado localmente. Revisa conexión de Firestore.');
    }
  };

  // Toggle Delivery with Candado de Seguridad
  const toggleDelivery = async (id: number) => {
    const athlete = athletes.find(a => a.id === id);
    if (!athlete) return;

    // CANDADO 1: Si ya está entregado y el candado de desmarcado está activo, pedir confirmación
    if (athlete.delivered && unmarkLockActive) {
      setUnmarkConfirm(athlete);
      return;
    }

    executeToggleDelivery(athlete, !athlete.delivered);
  };

  const executeToggleDelivery = async (athlete: Athlete, nextState: boolean) => {
    const timeStr = nextState ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : undefined;

    playChime(nextState);
    showToast(nextState ? `✅ Kit entregado: #${athlete.num} ${athlete.name} ${athlete.paterno}` : `↩️ Estatus cambiado a pendiente: #${athlete.num}`);

    // Record action in history
    recordHistory({
      athleteId: athlete.id,
      bibNum: athlete.num,
      athleteName: `${athlete.name} ${athlete.paterno}`,
      action: nextState ? 'delivered' : 'undelivered',
      previousState: { delivered: athlete.delivered, deliveredAt: athlete.deliveredAt, deliveredBy: athlete.deliveredBy },
      newState: { delivered: nextState, deliveredAt: timeStr, deliveredBy: nextState ? stationName : undefined },
      description: nextState
        ? `#${athlete.num} ${athlete.name} marcado como ENTREGADO (${stationName})`
        : `#${athlete.num} ${athlete.name} cambiado a PENDIENTE (${stationName})`,
      operator: stationName,
    });

    // Optimistic local update
    setAthletes(prev =>
      prev.map(a =>
        a.id === athlete.id
          ? { ...a, delivered: nextState, deliveredAt: timeStr, deliveredBy: nextState ? stationName : undefined }
          : a
      )
    );

    // 1. Sync via Server API (guaranteed across all cellular networks & mobile browsers)
    fetch('/api/delivery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: athlete.id,
        delivered: nextState,
        deliveredAt: timeStr || '',
        deliveredBy: nextState ? stationName : '',
      }),
    }).catch(console.warn);

    // 2. Also sync to Firestore client in real time
    try {
      const athleteRef = doc(db, 'athletes', String(athlete.id));
      await setDoc(athleteRef, {
        delivered: nextState,
        deliveredAt: timeStr || '',
        deliveredBy: nextState ? stationName : '',
      }, { merge: true });
    } catch (err) {
      console.warn('Sync notice:', err);
    }
  };

  // Categories list
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    athletes.forEach(a => {
      if (a.cat && a.cat.trim()) set.add(a.cat.trim());
    });
    return Array.from(set).sort();
  }, [athletes]);

  // Distances list
  const availableDistances = useMemo(() => {
    const set = new Set<string>();
    athletes.forEach(a => {
      if (a.dist && a.dist.trim()) set.add(a.dist.trim());
    });
    ['Triatlón Individual', 'Duatlón', 'Relevos Triatlón'].forEach(d => set.add(d));
    return Array.from(set).sort();
  }, [athletes]);

  // Cities list with counts
  const cityCounts = useMemo(() => {
    const map: Record<string, number> = {};
    athletes.forEach(a => {
      const c = a.city?.trim();
      if (c && c !== '-' && c !== '0') {
        map[c] = (map[c] || 0) + 1;
      }
    });
    return map;
  }, [athletes]);

  const availableCities = useMemo(() => {
    return Object.keys(cityCounts).sort((a, b) => a.localeCompare(b));
  }, [cityCounts]);

  // Teams list with counts
  const teamCounts = useMemo(() => {
    const map: Record<string, number> = {};
    athletes.forEach(a => {
      const t = a.team?.trim();
      if (t && t !== '-' && t !== '0' && t.toUpperCase() !== 'LIBRE' && t.toUpperCase() !== 'INDIVIDUAL') {
        map[t] = (map[t] || 0) + 1;
      }
    });
    return map;
  }, [athletes]);

  const availableTeams = useMemo(() => {
    return Object.keys(teamCounts).sort((a, b) => a.localeCompare(b));
  }, [teamCounts]);

  // Overall Stats
  const totalCount = athletes.length;
  const deliveredCount = useMemo(() => athletes.filter(a => a.delivered).length, [athletes]);
  const pendingCount = totalCount - deliveredCount;
  const overallPercent = totalCount > 0 ? Math.round((deliveredCount / totalCount) * 100) : 0;

  // Category Metrics
  const categoryMetrics = useMemo(() => {
    const map: Record<string, { total: number; delivered: number }> = {};
    athletes.forEach(a => {
      const cat = a.cat || 'Sin Categoría';
      if (!map[cat]) map[cat] = { total: 0, delivered: 0 };
      map[cat].total++;
      if (a.delivered) map[cat].delivered++;
    });
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [athletes]);

  // Filtered Athletes
  const filteredAthletes = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return athletes.filter(a => {
      const fullName = `${a.name} ${a.paterno} ${a.materno || ''}`.toLowerCase();
      const matchesSearch =
        !q ||
        fullName.includes(q) ||
        a.num.toString().includes(q) ||
        (a.team && a.team.toLowerCase().includes(q)) ||
        (a.city && a.city.toLowerCase().includes(q)) ||
        (a.emergency && a.emergency.toLowerCase().includes(q));

      const matchesDel =
        filterDelivery === ''
          ? true
          : filterDelivery === 'delivered'
          ? a.delivered
          : !a.delivered;

      const matchesCat = !filterCategory || a.cat === filterCategory;
      const matchesDist = !filterDistance || a.dist.includes(filterDistance);
      const matchesCity = !filterCity || (a.city && a.city.trim().toLowerCase() === filterCity.trim().toLowerCase());
      const matchesTeam = !filterTeam || (a.team && a.team.trim().toLowerCase() === filterTeam.trim().toLowerCase());
      const matchesSex =
        !filterSex
          ? true
          : filterSex === 'M'
          ? a.sex === 'M' || a.cat?.toLowerCase().includes('varonil')
          : a.sex === 'F' || a.cat?.toLowerCase().includes('femenil');

      return matchesSearch && matchesDel && matchesCat && matchesDist && matchesCity && matchesTeam && matchesSex;
    });
  }, [athletes, searchQuery, filterDelivery, filterCategory, filterDistance, filterCity, filterTeam, filterSex]);

  // Reset all active filters
  const handleResetFilters = () => {
    setSearchQuery('');
    setFilterDelivery('');
    setFilterCategory('');
    setFilterDistance('');
    setFilterCity('');
    setFilterTeam('');
    setFilterSex('');
  };

  // Jump to athlete from chat mention or quick button
  const handleSelectBibFromChat = (bibNum: number) => {
    setSearchQuery(String(bibNum));
    setFilterDelivery('');
    setFilterCategory('');
    setFilterDistance('');
    setFilterCity('');
    setFilterTeam('');
    setFilterSex('');
    showToast(`Mostrando competidor #${bibNum}`);
    window.scrollTo({ top: 380, behavior: 'smooth' });
  };

  // Modal handlers
  const handleOpenModal = (athlete?: Athlete) => {
    if (athlete) {
      setEditingAthlete(athlete);
      setFormData({
        num: athlete.num.toString(),
        name: athlete.name,
        paterno: athlete.paterno,
        materno: athlete.materno || '',
        dist: athlete.dist,
        cat: athlete.cat,
        age: athlete.age.toString(),
        team: athlete.team || '',
        city: athlete.city || '',
        emergency: athlete.emergency || '',
        delivered: athlete.delivered,
      });
    } else {
      setEditingAthlete(null);
      const maxNum = athletes.reduce((max, a) => (a.num > max ? a.num : max), 0);
      setFormData({
        num: (maxNum > 0 ? maxNum + 1 : 1).toString(),
        name: '',
        paterno: '',
        materno: '',
        dist: 'Triatlón Individual',
        cat: 'Varonil 30-34',
        age: '30',
        team: '',
        city: '',
        emergency: '',
        delivered: false,
      });
    }
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setEditingAthlete(null);
  };

  const handleSaveAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = parseInt(formData.num, 10);
    const ageVal = parseInt(formData.age, 10);

    if (isNaN(numVal) || !formData.name.trim() || !formData.paterno.trim()) {
      showToast('⚠️ Por favor completa los campos requeridos (Número, Nombre y Paterno).');
      return;
    }

    if (editingAthlete) {
      const updated: Athlete = {
        ...editingAthlete,
        num: numVal,
        name: formData.name.trim(),
        paterno: formData.paterno.trim(),
        materno: formData.materno.trim(),
        dist: formData.dist.trim(),
        cat: formData.cat.trim(),
        age: isNaN(ageVal) ? 0 : ageVal,
        team: formData.team.trim(),
        city: formData.city.trim(),
        emergency: formData.emergency.trim(),
        delivered: formData.delivered,
      };

      setAthletes(prev => prev.map(a => (a.id === editingAthlete.id ? updated : a)));

      try {
        await setDoc(doc(db, 'athletes', String(editingAthlete.id)), {
          id: updated.id,
          num: updated.num,
          name: updated.name,
          paterno: updated.paterno,
          materno: updated.materno || '',
          dist: updated.dist,
          cat: updated.cat,
          age: updated.age,
          team: updated.team || '',
          city: updated.city || '',
          emergency: updated.emergency || '',
          delivered: updated.delivered,
        });
      } catch (err) {
        console.warn('Firestore save notice:', err);
      }
      showToast(`Competidor #${numVal} actualizado con éxito.`);
    } else {
      const newAthlete: Athlete = {
        id: Date.now(),
        num: numVal,
        name: formData.name.trim(),
        paterno: formData.paterno.trim(),
        materno: formData.materno.trim(),
        dist: formData.dist.trim(),
        cat: formData.cat.trim(),
        age: isNaN(ageVal) ? 0 : ageVal,
        team: formData.team.trim(),
        city: formData.city.trim(),
        emergency: formData.emergency.trim(),
        delivered: formData.delivered,
      };

      setAthletes(prev => [...prev, newAthlete]);

      try {
        await setDoc(doc(db, 'athletes', String(newAthlete.id)), {
          id: newAthlete.id,
          num: newAthlete.num,
          name: newAthlete.name,
          paterno: newAthlete.paterno,
          materno: newAthlete.materno || '',
          dist: newAthlete.dist,
          cat: newAthlete.cat,
          age: newAthlete.age,
          team: newAthlete.team || '',
          city: newAthlete.city || '',
          emergency: newAthlete.emergency || '',
          delivered: newAthlete.delivered,
        });
      } catch (err) {
        console.warn('Firestore create notice:', err);
      }
      showToast(`Competidor #${numVal} registrado correctamente.`);
    }
    handleCloseModal();
  };

  const handleDeleteAthlete = async (athlete: Athlete) => {
    if (window.confirm(`¿Deseas eliminar el registro de #${athlete.num} ${athlete.name} ${athlete.paterno}?`)) {
      setAthletes(prev => prev.filter(a => a.id !== athlete.id));

      try {
        await deleteDoc(doc(db, 'athletes', String(athlete.id)));
      } catch (err) {
        console.warn('Firestore delete notice:', err);
      }
      showToast(`Registro #${athlete.num} eliminado.`);
    }
  };

  // Export Official CSV (Excel format)
  const exportCSV = () => {
    let csvContent = 'data:text/csv;charset=utf-8,ID,Numero,Nombre,Paterno,Materno,Distancia,Categoria,Edad,Equipo,Ciudad,ContactoEmergencia,Entregado,HoraEntrega,EntregadoPor\n';
    athletes.forEach(a => {
      const safe = (val: string | number | undefined) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      csvContent += `${a.id},${a.num},${safe(a.name)},${safe(a.paterno)},${safe(a.materno)},${safe(a.dist)},${safe(a.cat)},${a.age},${safe(a.team)},${safe(a.city)},${safe(a.emergency)},${a.delivered},${safe(a.deliveredAt)},${safe(a.deliveredBy)}\n`;
    });
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `inscritos_tt2026_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Exportando archivo CSV...');
  };

  // Import Data
  const importData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
      const content = e.target?.result as string;
      if (!content) return;

      try {
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(content);
          const list = Array.isArray(parsed) ? parsed : parsed.athletes || [];
          if (Array.isArray(list) && list.length > 0) {
            const formatted: Athlete[] = list.map((item, idx) => ({
              id: Number(item.id) || Date.now() + idx,
              num: Number(item.num || item.Numero || item.numero || idx + 1),
              name: String(item.name || item.Nombre || item.nombre || '').trim(),
              paterno: String(item.paterno || item.Paterno || '').trim(),
              materno: String(item.materno || item.Materno || '').trim(),
              dist: String(item.dist || item.Distancia || item.distancia || 'Triatlón Individual').trim(),
              cat: String(item.cat || item.Categoria || item.categoria || 'General').trim(),
              age: Number(item.age || item.Edad || item.edad || 30),
              sex: String(item.sex || item.Sexo || '').trim(),
              team: String(item.team || item.Equipo || item.equipo || '').trim(),
              city: String(item.city || item.Ciudad || item.ciudad || '').trim(),
              emergency: String(item.emergency || item.ContactoEmergencia || item.emergencia || '').trim(),
              delivered: Boolean(item.delivered ?? item.Entregado ?? false),
            }));

            setAthletes(formatted);
            handleSaveCompetitionConfig({
              ...competitionConfig,
              documentName: `${file.name} (${formatted.length} registros)`,
              updatedAt: new Date().toLocaleString('es-MX'),
            });
            showToast(`¡Importación exitosa! Se cargaron ${formatted.length} atletas desde ${file.name}.`);
          } else {
            showToast('⚠️ El archivo JSON no contiene una lista válida de atletas.');
          }
        } else {
          const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
          if (lines.length <= 1) {
            showToast('⚠️ El archivo CSV está vacío.');
            return;
          }

          const headers = lines[0].split(',').map(h => h.replace(/^["']|["']$/g, '').trim().toLowerCase());
          const newAthletes: Athlete[] = [];

          for (let i = 1; i < lines.length; i++) {
            const row: string[] = [];
            let inQuotes = false;
            let currentField = '';
            for (let c = 0; c < lines[i].length; c++) {
              const char = lines[i][c];
              if (char === '"') {
                inQuotes = !inQuotes;
              } else if (char === ',' && !inQuotes) {
                row.push(currentField.trim());
                currentField = '';
              } else {
                currentField += char;
              }
            }
            row.push(currentField.trim());

            if (row.length >= 3) {
              const getCol = (...names: string[]) => {
                for (const name of names) {
                  const idx = headers.findIndex(h => h === name.toLowerCase());
                  if (idx !== -1 && row[idx] !== undefined) {
                    return row[idx].replace(/^["']|["']$/g, '').trim();
                  }
                }
                return '';
              };

              const numStr = getCol('numero', 'num', '#');
              const nameStr = getCol('nombre', 'name');
              const patStr = getCol('paterno', 'apellido paterno');
              const matStr = getCol('materno', 'apellido materno');
              const distStr = getCol('distancia', 'dist', 'evento');
              const catStr = getCol('categoria', 'cat');
              const ageStr = getCol('edad', 'age');
              const teamStr = getCol('equipo', 'team', 'club');
              const cityStr = getCol('ciudad', 'city', 'procedencia');
              const emergStr = getCol('contactoemergencia', 'emergencia', 'emergency', 'contacto');
              const delStr = getCol('entregado', 'delivered');

              if (nameStr || numStr) {
                newAthletes.push({
                  id: Date.now() + i,
                  num: parseInt(numStr, 10) || i,
                  name: nameStr,
                  paterno: patStr,
                  materno: matStr,
                  dist: distStr || 'Triatlón Individual',
                  cat: catStr || 'General',
                  age: parseInt(ageStr, 10) || 30,
                  team: teamStr,
                  city: cityStr,
                  emergency: emergStr,
                  delivered: delStr.toLowerCase() === 'true' || delStr === '1' || delStr.toLowerCase() === 'si',
                });
              }
            }
          }

          if (newAthletes.length > 0) {
            setAthletes(newAthletes);
            handleSaveCompetitionConfig({
              ...competitionConfig,
              documentName: `${file.name} (${newAthletes.length} registros)`,
              updatedAt: new Date().toLocaleString('es-MX'),
            });
            showToast(`¡Se importaron ${newAthletes.length} competidores desde ${file.name}!`);
          } else {
            showToast('⚠️ No se encontraron filas de competidores válidas en el CSV.');
          }
        }
      } catch (err) {
        console.error('Import error:', err);
        showToast('❌ Error al procesar el archivo. Revisa el formato JSON o CSV.');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetSampleData = () => {
    const code = window.prompt(
      '🔒 CANDADO DE SEGURIDAD:\nPara restaurar el padrón oficial y reiniciar las entregas a cero, escribe la palabra "RESTAURAR" en mayúsculas:'
    );
    if (code === 'RESTAURAR') {
      createSnapshot('Antes de restaurar padrón oficial');
      setAthletes(OFFICIAL_ATHLETES);
      handleSaveCompetitionConfig({
        ...DEFAULT_COMPETITION_CONFIG,
        updatedAt: new Date().toLocaleString('es-MX'),
      });
      showToast('Padrón restablecido al estado oficial (se guardó copia en Historial).');
    } else if (code !== null) {
      showToast('Operación cancelada: Código incorrecto. Tu información está intacta.');
    }
  };

  // Phase 1: If Hub View is active, render EventHubPortal with quick access to TRIJEX 2026
  if (activeView === 'hub') {
    return (
      <div className="bg-slate-950 font-sans min-h-screen text-slate-100">
        <EventHubPortal
          currentUser={user}
          stationName={stationName}
          currentDeliveredCount={deliveredCount}
          currentTotalCount={totalCount}
          competitionConfig={competitionConfig}
          onOpenEditCompetition={() => setIsCompetitionModalOpen(true)}
          onSelectEvent={handleSelectEvent}
          onOpenReport={() => setIsReportModalOpen(true)}
          onOpenChat={() => setIsChatOpen(true)}
          onOpenExcelImport={handleOpenExcelModal}
          onOpenManualRegister={handleOpenManualModal}
          onCreateNewEvent={(newEvent) => {
            showToast(`✅ Carrera "${newEvent.name}" registrada con clave TRIJEX.`);
          }}
          onDeleteEvent={(deletedId) => {
            if (selectedEventId === deletedId) {
              setSelectedEventId('trijex-2026');
            }
            showToast('🗑️ Carrera eliminada del sistema con clave TRIJEX.');
          }}
        />

        {/* Phase 2: Excel Import Modal (Accessible from Hub) */}
        <ExcelImportModal
          isOpen={isExcelModalOpen}
          onClose={() => setIsExcelModalOpen(false)}
          eventName={targetEventForModal.name}
          eventId={targetEventForModal.id}
          eventDistances={targetEventForModal.distances}
          existingAthletes={athletes}
          onImportSuccess={handleImportSuccess}
        />

        {/* Phase 2: Manual Athlete Registration Modal (Accessible from Hub) */}
        <ManualAthleteModal
          isOpen={isManualModalOpen}
          onClose={() => setIsManualModalOpen(false)}
          eventName={targetEventForModal.name}
          eventId={targetEventForModal.id}
          eventDistances={targetEventForModal.distances}
          existingAthletes={athletes}
          stationName={stationName}
          onSaveAthlete={handleSaveManualAthlete}
        />

        {/* Official Event Report Modal */}
        <EventReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          athletes={athletes}
          currentUser={user}
          competitionConfig={competitionConfig}
        />

        {/* Competition & Working Document Settings Modal (Directly accessible from Hub) */}
        <CompetitionConfigModal
          isOpen={isCompetitionModalOpen}
          onClose={() => setIsCompetitionModalOpen(false)}
          config={competitionConfig}
          onSave={handleSaveCompetitionConfig}
          totalAthletes={athletes.length}
          deliveredCount={deliveredCount}
          pendingCount={pendingCount}
          userEmail={user?.email}
        />

        {/* Floating Live Chat Bubble */}
        <TeamChatBubble
          currentUser={user}
          onSelectBib={handleSelectBibFromChat}
          deliveredCount={deliveredCount}
          totalAthletes={athletes.length}
          competitionName={competitionConfig.name}
          isOpenControlled={isChatOpen}
          onToggleOpen={(open) => setIsChatOpen(open)}
          stationIdentifier={stationName}
          onUnreadCountChange={setUnreadChatCount}
        />

        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-slate-700 animate-bounce">
            <Sparkles className="w-5 h-5 text-yellow-400 shrink-0" />
            <span className="text-sm font-medium">{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-slate-100 font-sans min-h-screen text-slate-900 pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-slate-700 animate-bounce">
          <Sparkles className="w-5 h-5 text-yellow-400 shrink-0" />
          <span className="text-sm font-medium">{toastMessage}</span>
        </div>
      )}

      {/* Floating Google Docs Peer Notification Toast */}
      {collaboratorToast && (
        <div className="fixed top-18 right-4 z-50 animate-in slide-in-from-top-3 fade-in duration-200">
          <div className={`flex items-center gap-2.5 px-4 py-2.5 rounded-2xl shadow-2xl border text-xs font-semibold ${
            collaboratorToast.type === 'delivered'
              ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/60 shadow-emerald-950/40'
              : 'bg-amber-950/95 text-amber-200 border-amber-500/60 shadow-amber-950/40'
          }`}>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
            <span>{collaboratorToast.message}</span>
          </div>
        </div>
      )}

      {/* Google Docs-Style Initial Cloud Sync Screen */}
      {isInitialCloudLoading && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center p-6 text-white text-center">
          <div className="relative mb-6">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-emerald-500 flex items-center justify-center shadow-2xl animate-pulse">
              <Cloud className="w-10 h-10 text-white animate-bounce" />
            </div>
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-4 border-slate-950 flex items-center justify-center">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white mb-2">
            {competitionConfig.name || 'Triatlón Tepic 2026'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md font-medium mb-6">
            Conectando en vivo con Google Cloud Firestore para sincronizar los 319 atletas y entregas en tiempo real...
          </p>

          <div className="flex items-center gap-3 bg-slate-900/90 border border-slate-800 rounded-2xl px-5 py-3 shadow-lg">
            <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
            <span className="text-xs font-semibold text-emerald-300">
              Sincronizando entregas colaborativas estilo Google Docs...
            </span>
          </div>

          <div className="mt-8 flex items-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Base de datos segura • Multi-usuario en tiempo real</span>
          </div>
        </div>
      )}

      {/* Navigation Header */}
      <nav className="bg-blue-950 text-white shadow-lg sticky top-0 z-40 border-b border-blue-900 w-full overflow-hidden">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap justify-between items-center gap-2.5 sm:gap-3 w-full">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 max-w-full flex-wrap sm:flex-nowrap">
            {/* Return to Event Hub Button */}
            <button
              type="button"
              onClick={handleReturnToHub}
              className="bg-blue-900/90 hover:bg-blue-800 text-blue-200 hover:text-white border border-blue-700/80 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer shrink-0"
              title="Volver a la selección de eventos y carreras"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Todas las Carreras</span>
              <span className="sm:hidden">Carreras</span>
            </button>

            <div
              onClick={() => setIsCompetitionModalOpen(true)}
              className="flex items-center gap-2 sm:gap-3 cursor-pointer group hover:opacity-95 transition min-w-0 flex-1"
              title="Haz clic para ver y editar el nombre de la carrera y el documento oficial"
            >
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-inner group-hover:bg-blue-500 transition shrink-0">
                <Waves className="w-5 h-5 sm:w-6 sm:h-6 animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <span className="truncate max-w-[140px] sm:max-w-[260px] md:max-w-none text-white">{competitionConfig.name}</span>
                  <span className="text-[10px] sm:text-xs uppercase bg-blue-800 text-blue-200 px-1.5 py-0.5 rounded font-mono font-semibold shrink-0">
                    {competitionConfig.shortName || 'Kits'}
                  </span>
                  <span className="text-[10px] sm:text-xs bg-blue-900/80 text-blue-300 px-1.5 py-0.5 rounded border border-blue-700/60 flex items-center gap-1 group-hover:border-blue-400 group-hover:text-white transition shrink-0">
                    <Edit2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-blue-300" />
                    <span>Editar</span>
                  </span>
                </h1>
                <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-blue-300 flex-wrap mt-0.5">
                  <span className="truncate max-w-[130px] sm:max-w-md font-medium text-blue-200" title={competitionConfig.subtitle || competitionConfig.documentName}>
                    {competitionConfig.subtitle || competitionConfig.documentName}
                  </span>
                  <span className="text-blue-400">•</span>
                  <button
                    type="button"
                    onClick={refreshFromCloud}
                    disabled={isCloudSyncing}
                    title="Pulsa para forzar actualización limpia con Firestore"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold border shrink-0 cursor-pointer hover:brightness-125 active:scale-95 transition ${
                      isCloudSyncing
                        ? 'bg-blue-950/80 text-blue-300 border-blue-500/40'
                        : 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isCloudSyncing ? 'bg-blue-400 animate-spin' : 'bg-emerald-400 animate-pulse'}`} />
                    <span>{isCloudSyncing ? 'Sincronizando...' : `En vivo (${deliveredCount}/${totalCount})`}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Action buttons (Streamlined, Low-Noise Hierarchy) */}
          <div className="flex items-center flex-wrap gap-2">
            {/* Station & Capturer Identifier (Table and Name side-by-side) */}
            <div className="flex items-center gap-1.5 bg-blue-900/80 border border-blue-700/70 rounded-lg px-2.5 py-1.5 text-xs text-blue-100 shadow-xs">
              <button
                type="button"
                onClick={() => setStationModalOpen(true)}
                className="flex items-center gap-2 hover:text-white transition cursor-pointer"
                title="Haz clic para cambiar de mesa o nombre de capturador"
              >
                <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-white bg-blue-800 px-2 py-0.5 rounded text-[11px] border border-blue-600/80 shrink-0">
                    {stationTable}
                  </span>
                  {capturerName ? (
                    <span className="font-semibold text-emerald-300 max-w-[130px] truncate text-xs">
                      {capturerName}
                    </span>
                  ) : (
                    <span className="text-blue-300/80 text-[11px] italic">
                      + Capturador
                    </span>
                  )}
                </div>
              </button>
            </div>

            {/* Undo Action (Visible when actions are available) */}
            {history.length > 0 && (
              <button
                onClick={() => handleUndo()}
                className="bg-amber-600 hover:bg-amber-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer"
                title={`Deshacer: ${history[0].description}`}
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Deshacer</span>
              </button>
            )}

            {/* History Modal Trigger with live count */}
            <button
              onClick={() => setHistoryModalOpen(true)}
              className="bg-purple-900/70 hover:bg-purple-800 text-purple-100 hover:text-white border border-purple-700/60 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer"
              title="Historial de entregas, puntos de restauración y candados"
            >
              <History className="w-3.5 h-3.5 text-purple-300" />
              <span className="hidden md:inline">Historial</span>
              {history.length > 0 && (
                <span className="bg-purple-700 text-white text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold">
                  {history.length}
                </span>
              )}
            </button>

            {/* Share Modal Trigger */}
            <button
              onClick={() => setShareModalOpen(true)}
              className="bg-indigo-900/70 hover:bg-indigo-800 text-indigo-100 hover:text-white border border-indigo-700/60 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer"
              title="Compartir enlace o código QR para otros capturadores"
            >
              <Share2 className="w-3.5 h-3.5 text-indigo-300" />
              <span className="hidden lg:inline">Compartir</span>
            </button>

            {/* Quick Manual Cloud Sincronizar Button */}
            <button
              onClick={refreshFromCloud}
              disabled={isCloudSyncing}
              className="bg-blue-900/80 hover:bg-blue-800 text-blue-100 hover:text-white border border-blue-700/60 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer"
              title="Forzar actualización limpia con Firestore (útil para celulares)"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-blue-300 ${isCloudSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>

            {/* Single Unified Live Team Chat Button */}
            <button
              onClick={() => setIsChatOpen(prev => !prev)}
              className="bg-[#00a884] hover:bg-[#008f6f] text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer relative"
              title="Abrir chat en vivo entre capturadores (WhatsApp Style)"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat en Vivo</span>
              {unreadChatCount > 0 && !isChatOpen && (
                <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full border border-white animate-pulse">
                  {unreadChatCount}
                </span>
              )}
            </button>

            {/* Phase 2: Add Athlete Manually Button */}
            <button
              onClick={() => handleOpenManualModal()}
              className="bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer"
              title="Registrar un atleta individual manualmente (extemporáneo)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Atleta</span>
            </button>

            {/* Phase 2: Import Excel / CSV / PDF with AI Button */}
            <button
              onClick={() => handleOpenExcelModal()}
              className="bg-emerald-700/80 hover:bg-emerald-600 text-emerald-100 hover:text-white border border-emerald-500/50 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs active:scale-95 cursor-pointer"
              title="Cargar o actualizar padrón desde Excel, CSV, PDF o Imágenes mediante IA"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cargar Excel / PDF (IA)</span>
            </button>

            {/* Primary Action: Reporte PDF Oficial (Documento Profesional No Editable) */}
            <button
              onClick={() => setIsReportModalOpen(true)}
              className="bg-gradient-to-r from-rose-700 via-rose-600 to-red-600 hover:from-rose-600 hover:to-red-500 text-white px-3.5 py-1.5 rounded-lg text-xs md:text-sm font-bold flex items-center gap-2 transition shadow-md active:scale-95 ring-2 ring-rose-400/40 cursor-pointer"
              title="Generar y descargar reporte oficial en PDF profesional (no editable, con membrete y firmas)"
            >
              <FileDown className="w-4 h-4 text-white" />
              <span>Reporte PDF Oficial</span>
            </button>

            {/* Compact Secondary Tools Dropdown ("⋯ Más") */}
            <div className="relative" ref={toolsMenuRef}>
              <button
                onClick={() => setIsToolsMenuOpen(!isToolsMenuOpen)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 transition shadow-xs cursor-pointer border ${
                  isToolsMenuOpen
                    ? 'bg-blue-800 text-white border-blue-400 ring-2 ring-blue-400/40'
                    : 'bg-blue-900/60 hover:bg-blue-800 text-blue-200 hover:text-white border-blue-700/60'
                }`}
                title="Herramientas secundarias (Ver PDF, Importar, Sonido, Restablecer)"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">Más</span>
              </button>

              {isToolsMenuOpen && (
                <>
                  {/* MOBILE NATIVE BOTTOM SHEET (Full visibility, never cut off on cellphones) */}
                  <div className="sm:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end justify-center p-0 animate-in fade-in duration-150">
                    <div
                      className="fixed inset-0"
                      onClick={() => setIsToolsMenuOpen(false)}
                    />
                    <div className="relative w-full bg-slate-900 border-t border-slate-700 rounded-t-3xl shadow-2xl p-5 text-slate-100 z-10 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-200">
                      {/* Swipe handle indicator */}
                      <div className="w-12 h-1.5 bg-slate-700 rounded-full mx-auto mb-4" />

                      {/* Header */}
                      <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-2">
                        <div className="flex items-center gap-2">
                          <MoreHorizontal className="w-5 h-5 text-blue-400" />
                          <h3 className="font-bold text-white text-base">Herramientas y Opciones</h3>
                        </div>
                        <button
                          onClick={() => setIsToolsMenuOpen(false)}
                          className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      {/* Options list with generous tap targets */}
                      <div className="divide-y divide-slate-800/80 text-sm">
                        <div className="py-2 space-y-1">
                          <a
                            href="/assets/aistudio/Ultima_lista_INSCRITOS_TT2026_IMPRIMIR_c77530b6.pdf"
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsToolsMenuOpen(false)}
                            className="w-full text-left px-3.5 py-3 rounded-xl hover:bg-slate-800 active:bg-slate-800/80 flex items-center gap-3 transition text-slate-200"
                          >
                            <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                              <div className="font-semibold text-white">Ver PDF Original</div>
                              <div className="text-xs text-slate-400">Padrón de inscritos impreso oficial</div>
                            </div>
                          </a>

                          <label
                            onClick={() => setIsToolsMenuOpen(false)}
                            className="w-full text-left px-3.5 py-3 rounded-xl hover:bg-slate-800 active:bg-slate-800/80 flex items-center gap-3 transition text-slate-200 cursor-pointer"
                          >
                            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                              <FileUp className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                              <div className="font-semibold text-white">Importar Padrón (CSV)</div>
                              <div className="text-xs text-slate-400">Cargar archivo de competidores</div>
                            </div>
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".json,.csv"
                              onChange={importData}
                              className="hidden"
                            />
                          </label>

                          <button
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsCompetitionModalOpen(true);
                            }}
                            className="w-full text-left px-3.5 py-3 rounded-xl hover:bg-slate-800 active:bg-slate-800/80 flex items-center gap-3 transition text-slate-200"
                          >
                            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                              <Trophy className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                              <div className="font-semibold text-white">Configurar Carrera</div>
                              <div className="text-xs text-slate-400">Título, documento, fecha y sede</div>
                            </div>
                          </button>

                          <button
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              exportCSV();
                            }}
                            className="w-full text-left px-3.5 py-3 rounded-xl hover:bg-slate-800 active:bg-slate-800/80 flex items-center gap-3 transition text-slate-200"
                          >
                            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                              <FileSpreadsheet className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                              <div className="font-semibold text-white">Exportar Padrón Crudo (CSV)</div>
                              <div className="text-xs text-slate-400">Respaldo técnico en tabla (el reporte oficial es PDF)</div>
                            </div>
                          </button>
                        </div>

                        <div className="py-2">
                          <button
                            onClick={() => setSoundEnabled(!soundEnabled)}
                            className="w-full text-left px-3.5 py-3 rounded-xl hover:bg-slate-800 active:bg-slate-800/80 flex items-center justify-between gap-3 transition text-slate-200"
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${soundEnabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>
                                {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                              </div>
                              <div>
                                <div className="font-semibold text-white">Sonido de Entregas</div>
                                <div className="text-xs text-slate-400">
                                  {soundEnabled ? 'Activado (chime al marcar kit)' : 'Silenciado'}
                                </div>
                              </div>
                            </div>
                            <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${soundEnabled ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60' : 'bg-slate-800 text-slate-400'}`}>
                              {soundEnabled ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        </div>

                        <div className="py-2">
                          <button
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              handleResetSampleData();
                            }}
                            className="w-full text-left px-3.5 py-3 rounded-xl hover:bg-rose-950/40 active:bg-rose-950/60 flex items-center gap-3 transition text-rose-300"
                          >
                            <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                              <RotateCcw className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                              <div className="font-semibold text-rose-300">Restaurar Padrón Oficial</div>
                              <div className="text-xs text-rose-400/80">Reiniciar entregas a cero (con candado)</div>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Close button */}
                      <div className="mt-4 pt-3 border-t border-slate-800">
                        <button
                          onClick={() => setIsToolsMenuOpen(false)}
                          className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-2xl transition text-center active:scale-98"
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* DESKTOP ANCHORED DROPDOWN (Positioned safely on >= sm screens) */}
                  <div className="hidden sm:block absolute right-0 mt-2 w-72 bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl py-2 z-50 text-xs divide-y divide-slate-800 text-slate-200 animate-in fade-in zoom-in-95 duration-100">
                    <div className="py-1">
                      <a
                        href="/assets/aistudio/Ultima_lista_INSCRITOS_TT2026_IMPRIMIR_c77530b6.pdf"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setIsToolsMenuOpen(false)}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-800 flex items-center gap-2.5 transition text-slate-200 hover:text-white"
                      >
                        <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                        <div>
                          <div className="font-semibold">Ver PDF Original</div>
                          <div className="text-[10px] text-slate-400">Padrón de inscritos impreso</div>
                        </div>
                      </a>

                      <label
                        onClick={() => setIsToolsMenuOpen(false)}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-800 flex items-center gap-2.5 transition text-slate-200 hover:text-white cursor-pointer"
                      >
                        <FileUp className="w-4 h-4 text-amber-400 shrink-0" />
                        <div>
                          <div className="font-semibold">Importar Padrón (CSV)</div>
                          <div className="text-[10px] text-slate-400">Cargar archivo de competidores</div>
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".json,.csv"
                          onChange={importData}
                          className="hidden"
                        />
                      </label>

                      <button
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setIsCompetitionModalOpen(true);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-800 flex items-center gap-2.5 transition text-slate-200 hover:text-white"
                      >
                        <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                        <div>
                          <div className="font-semibold">Configurar Carrera</div>
                          <div className="text-[10px] text-slate-400">Título, documento, fecha y sede</div>
                        </div>
                      </button>

                      <button
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          exportCSV();
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-800 flex items-center gap-2.5 transition text-slate-200 hover:text-white"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-semibold">Exportar Padrón Crudo (CSV)</div>
                          <div className="text-[10px] text-slate-400">Respaldo técnico en tabla (el reporte oficial es PDF)</div>
                        </div>
                      </button>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => setSoundEnabled(!soundEnabled)}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-800 flex items-center justify-between gap-2.5 transition text-slate-200 hover:text-white"
                      >
                        <div className="flex items-center gap-2.5">
                          {soundEnabled ? (
                            <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div>
                            <div className="font-semibold">Sonido de Entregas</div>
                            <div className="text-[10px] text-slate-400">
                              {soundEnabled ? 'Activado (chime al marcar kit)' : 'Silenciado'}
                            </div>
                          </div>
                        </div>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${soundEnabled ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60' : 'bg-slate-800 text-slate-400'}`}>
                          {soundEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleResetSampleData();
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-rose-950/40 flex items-center gap-2.5 transition text-rose-300 hover:text-rose-200"
                      >
                        <RotateCcw className="w-4 h-4 text-rose-400 shrink-0" />
                        <div>
                          <div className="font-semibold">Restaurar Padrón Oficial</div>
                          <div className="text-[10px] text-rose-400/80">Reiniciar entregas a cero (con candado)</div>
                        </div>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>
 
      {/* Alert Banner for Mobile Devices with Stale Local Memory */}
      {deliveredCount === 0 && !isInitialCloudLoading && (
        <div className="bg-amber-600 text-white px-4 py-3 text-xs font-bold flex flex-col sm:flex-row items-center justify-between gap-2 shadow-lg animate-in slide-in-from-top duration-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-200 animate-pulse" />
            <span>¿Tu celular muestra 0 paquetes entregados? Pulsa aquí para descargar las 145 entregas en vivo desde la base de datos:</span>
          </div>
          <button
            onClick={refreshFromCloud}
            className="w-full sm:w-auto bg-white text-slate-900 hover:bg-amber-50 px-4 py-1.5 rounded-xl text-xs font-extrabold transition shadow-md cursor-pointer shrink-0 active:scale-95"
          >
            🔄 Descargar 145 Entregas Ahora
          </button>
        </div>
      )}

      {/* Active Competition, Document & Database Status Bar (Clean, Non-Redundant) */}
      <div className="bg-slate-900 border-b border-slate-800 text-white shadow-xs w-full overflow-hidden">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs w-full">
          {/* Left: Competition & Document Badges */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
            <button
              onClick={() => setIsCompetitionModalOpen(true)}
              className="inline-flex items-center gap-1.5 bg-gradient-to-r from-amber-500/20 to-amber-600/10 hover:from-amber-500/30 hover:to-amber-600/20 text-amber-300 border border-amber-500/40 px-2.5 py-1 rounded-lg font-bold transition group cursor-pointer max-w-[calc(100vw-28px)]"
              title="Haz clic para ver o cambiar el nombre de la carrera"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Carrera:</span>
              <span className="text-white underline decoration-amber-400/60 underline-offset-2 max-w-[140px] sm:max-w-xs truncate">
                {competitionConfig.name}
              </span>
              <Edit2 className="w-3 h-3 text-amber-300/70 group-hover:text-amber-200 ml-0.5 shrink-0" />
            </button>

            <button
              onClick={() => setIsCompetitionModalOpen(true)}
              className="inline-flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80 px-2.5 py-1 rounded-lg transition cursor-pointer max-w-[calc(100vw-28px)]"
              title="Haz clic para ver detalles del documento activo"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-400">Doc:</span>
              <span className="font-semibold text-emerald-300 max-w-[130px] sm:max-w-[280px] truncate">
                {competitionConfig.documentName}
              </span>
            </button>

            <div className="hidden lg:inline-flex items-center gap-1.5 bg-blue-950/80 text-blue-200 border border-blue-800/70 px-2.5 py-1 rounded-lg font-mono text-[11px]">
              <Database className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Base de Datos:</span>
              <strong className="text-blue-300">Firestore ({athletes.length} atletas en vivo)</strong>
            </div>
          </div>

          {/* Right: Real-time sync badge with live counts */}
          <div className="flex items-center gap-2 text-[11px] flex-wrap">
            <span className="inline-flex items-center gap-1.5 bg-emerald-950/90 text-emerald-300 px-2.5 py-1 rounded-full font-semibold border border-emerald-600/60 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>En vivo: <strong>{deliveredCount}/{totalCount}</strong> ({overallPercent}%)</span>
            </span>

            <button
              onClick={() => setIsCompetitionModalOpen(true)}
              className="bg-slate-800 hover:bg-slate-700/90 text-slate-200 px-2.5 py-1 rounded-lg transition border border-slate-700 flex items-center gap-1 font-medium cursor-pointer"
              title="Configurar carrera, sede, fecha y documento"
            >
              <Settings className="w-3.5 h-3.5 text-slate-300" />
              <span>Configuración</span>
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Device Cloud Seed Banner (Only if database were completely empty) */}
      {user && cloudCount === 0 && (
        <div className="bg-gradient-to-r from-blue-700 to-indigo-700 text-white p-4 shadow-md">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/10 rounded-lg">
                <UploadCloud className="w-6 h-6 text-yellow-300" />
              </div>
              <div>
                <p className="font-bold text-sm md:text-base">¡Tu base de datos en la nube está lista!</p>
                <p className="text-xs text-blue-100">
                  Para que todos los dispositivos compartan la misma información al instante, sube los 319 competidores a Firestore.
                </p>
              </div>
            </div>
            <button
              onClick={handleSeedCloudDatabase}
              disabled={isUploadingToCloud}
              className="bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold px-4 py-2 rounded-lg text-xs md:text-sm flex items-center gap-2 shadow-lg transition active:scale-95 disabled:opacity-50"
            >
              {isUploadingToCloud ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Subiendo a Firestore...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  <span>Subir 319 atletas a Firestore</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Registrados */}
          <div
            onClick={() => {
              setFilterDelivery('');
              setFilterCategory('');
              setFilterDistance('');
              setSearchQuery('');
              showToast('Mostrando los 319 competidores registrados.');
            }}
            className={`bg-white p-4 rounded-xl shadow-sm border-l-4 border-blue-600 cursor-pointer transition hover:shadow-md ${
              !filterDelivery && !filterCategory && !filterDistance && !searchQuery ? 'ring-2 ring-blue-500' : ''
            }`}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Total Registrados</p>
                <p className="text-3xl font-extrabold text-slate-900 mt-1">{totalCount}</p>
              </div>
              <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
                <Package className="w-5 h-5" />
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-2 font-medium">Padrón oficial: 319 atletas (Click para ver todos)</p>
          </div>

          {/* Kits Entregados */}
          <div
            onClick={() => {
              const next = filterDelivery === 'delivered' ? '' : 'delivered';
              setFilterDelivery(next);
              showToast(next ? `Filtrando: Solo ${deliveredCount} kits entregados` : 'Mostrando todos los competidores');
            }}
            className={`bg-white p-4 rounded-xl shadow-sm border-l-4 border-emerald-600 cursor-pointer transition hover:shadow-md ${
              filterDelivery === 'delivered' ? 'ring-2 ring-emerald-500 bg-emerald-50/20' : ''
            }`}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Kits Entregados</p>
                <p className="text-3xl font-extrabold text-emerald-600 mt-1">
                  {deliveredCount} <span className="text-lg font-medium text-slate-400">/ {totalCount}</span>
                </p>
              </div>
              <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-lg">
                <PackageCheck className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-700">{overallPercent}% completado</span>
              <span className="text-slate-400">{filterDelivery === 'delivered' ? '✓ Activo (click p/quitar)' : 'Click para filtrar'}</span>
            </div>
            <div className="w-full bg-slate-200 rounded-full h-1.5 mt-1.5 overflow-hidden">
              <div
                className="bg-emerald-600 h-1.5 rounded-full transition-all duration-500"
                style={{ width: `${overallPercent}%` }}
              />
            </div>
          </div>

          {/* Kits Pendientes */}
          <div
            onClick={() => {
              const next = filterDelivery === 'pending' ? '' : 'pending';
              setFilterDelivery(next);
              showToast(next ? `Filtrando: Solo ${pendingCount} kits pendientes` : 'Mostrando todos los competidores');
            }}
            className={`bg-white p-4 rounded-xl shadow-sm border-l-4 border-amber-500 cursor-pointer transition hover:shadow-md ${
              filterDelivery === 'pending' ? 'ring-2 ring-amber-500 bg-amber-50/20' : ''
            }`}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Kits Pendientes</p>
                <p className="text-3xl font-extrabold text-amber-600 mt-1">{pendingCount}</p>
              </div>
              <div className="p-2.5 bg-amber-50 text-amber-600 rounded-lg">
                <Clock className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="text-slate-500">Por entregar en mesa</span>
              <span className="text-slate-400">{filterDelivery === 'pending' ? '✓ Activo (click p/quitar)' : 'Click para filtrar'}</span>
            </div>
          </div>

          {/* Quick Action */}
          <div className="bg-white p-4 rounded-xl shadow-sm border-l-4 border-indigo-600 flex flex-col justify-between">
            <div>
              <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Acción Rápida</p>
              <p className="text-xs text-slate-500 mt-1">Registrar competidor o emitir reporte</p>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => handleOpenModal()}
                className="flex-1 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white py-2 px-2.5 rounded-lg text-xs md:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo</span>
              </button>
              <button
                onClick={() => setIsReportModalOpen(true)}
                className="flex-1 bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white py-2 px-2.5 rounded-lg text-xs md:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
                title="Generar reporte analítico con encabezado de la carrera y corte a la fecha"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Reporte</span>
              </button>
            </div>
          </div>
        </div>

        {/* Categories Progress Section */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 flex justify-between items-center bg-slate-50 border-b border-slate-200">
            <h2 className="text-sm md:text-base font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
              Contador de Entregas por Categoría
              <span className="text-xs font-normal text-slate-500">({categoryMetrics.length} categorías)</span>
            </h2>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowCatPanel(!showCatPanel)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 transition"
              >
                {showCatPanel ? (
                  <>
                    <span>Ocultar</span>
                    <ChevronUp className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Mostrar</span>
                    <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showCatPanel && (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-64 overflow-y-auto">
              {categoryMetrics.map(([cat, data]) => {
                const pct = data.total > 0 ? Math.round((data.delivered / data.total) * 100) : 0;
                const isSelected = filterCategory === cat;
                return (
                  <div
                    key={cat}
                    onClick={() => setFilterCategory(isSelected ? '' : cat)}
                    className={`border rounded-lg p-2.5 text-xs transition cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-slate-800 truncate" title={cat}>
                        {cat}
                      </span>
                      {pct === 100 && (
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded">
                          100%
                        </span>
                      )}
                    </div>
                    <div className="flex justify-between items-center mt-1.5 text-slate-600">
                      <span>
                        {data.delivered} / {data.total}
                      </span>
                      <span className={`font-bold ${pct === 100 ? 'text-emerald-600' : 'text-blue-600'}`}>
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-1.5 mt-1 overflow-hidden">
                      <div
                        className={`h-1.5 rounded-full ${pct === 100 ? 'bg-emerald-500' : 'bg-blue-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Filter and Search Bar */}
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
            {/* Search Input (spans 2 columns on larger screens) */}
            <div className="relative sm:col-span-2 md:col-span-1 lg:col-span-2 xl:col-span-2">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar #, nombre, club o ciudad..."
                className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Borrar búsqueda"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Delivery Filter */}
            <div>
              <select
                value={filterDelivery}
                onChange={e => setFilterDelivery(e.target.value as '' | 'delivered' | 'pending')}
                className={`w-full py-2 px-3 text-sm bg-slate-50 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition cursor-pointer ${
                  filterDelivery ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900' : 'border-slate-300 text-slate-700'
                }`}
              >
                <option value="">Estatus de Entrega (Todos)</option>
                <option value="delivered">🟢 Solo Entregados</option>
                <option value="pending">🟠 Solo Pendientes</option>
              </select>
            </div>

            {/* NUEVO FILTRO: Ciudad */}
            <div>
              <select
                value={filterCity}
                onChange={e => setFilterCity(e.target.value)}
                className={`w-full py-2 px-3 text-sm bg-slate-50 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition cursor-pointer ${
                  filterCity ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900' : 'border-slate-300 text-slate-700'
                }`}
                title="Filtrar por ciudad de procedencia"
              >
                <option value="">📍 Todas las Ciudades ({availableCities.length})</option>
                {availableCities.map(c => (
                  <option key={c} value={c}>
                    {c} ({cityCounts[c]})
                  </option>
                ))}
              </select>
            </div>

            {/* Category Filter */}
            <div>
              <select
                value={filterCategory}
                onChange={e => setFilterCategory(e.target.value)}
                className={`w-full py-2 px-3 text-sm bg-slate-50 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition cursor-pointer ${
                  filterCategory ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900' : 'border-slate-300 text-slate-700'
                }`}
              >
                <option value="">Todas las Categorías ({availableCategories.length})</option>
                {availableCategories.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Distance Filter */}
            <div>
              <select
                value={filterDistance}
                onChange={e => setFilterDistance(e.target.value)}
                className={`w-full py-2 px-3 text-sm bg-slate-50 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition cursor-pointer ${
                  filterDistance ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900' : 'border-slate-300 text-slate-700'
                }`}
              >
                <option value="">Todas las Distancias ({availableDistances.length})</option>
                {availableDistances.map(d => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            {/* NUEVO FILTRO: Club / Equipo */}
            <div>
              <select
                value={filterTeam}
                onChange={e => setFilterTeam(e.target.value)}
                className={`w-full py-2 px-3 text-sm bg-slate-50 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition cursor-pointer ${
                  filterTeam ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900' : 'border-slate-300 text-slate-700'
                }`}
                title="Filtrar por club o equipo"
              >
                <option value="">👥 Todos los Clubes ({availableTeams.length})</option>
                {availableTeams.map(t => (
                  <option key={t} value={t}>
                    {t} ({teamCounts[t]})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Active Filters bar & Reset Button */}
          {(searchQuery || filterDelivery || filterCity || filterCategory || filterDistance || filterTeam || filterSex) && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-500">Filtros aplicados:</span>
                {filterCity && (
                  <span className="inline-flex items-center gap-1 bg-blue-50 border border-blue-200 text-blue-800 px-2 py-0.5 rounded-full font-medium">
                    📍 {filterCity}
                    <button onClick={() => setFilterCity('')} className="hover:text-blue-950 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filterDelivery && (
                  <span className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded-full font-medium">
                    {filterDelivery === 'delivered' ? '🟢 Entregados' : '🟠 Pendientes'}
                    <button onClick={() => setFilterDelivery('')} className="hover:text-emerald-950 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filterCategory && (
                  <span className="inline-flex items-center gap-1 bg-purple-50 border border-purple-200 text-purple-800 px-2 py-0.5 rounded-full font-medium">
                    {filterCategory}
                    <button onClick={() => setFilterCategory('')} className="hover:text-purple-950 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filterDistance && (
                  <span className="inline-flex items-center gap-1 bg-cyan-50 border border-cyan-200 text-cyan-800 px-2 py-0.5 rounded-full font-medium">
                    {filterDistance}
                    <button onClick={() => setFilterDistance('')} className="hover:text-cyan-950 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filterTeam && (
                  <span className="inline-flex items-center gap-1 bg-indigo-50 border border-indigo-200 text-indigo-800 px-2 py-0.5 rounded-full font-medium">
                    👥 {filterTeam}
                    <button onClick={() => setFilterTeam('')} className="hover:text-indigo-950 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
                {searchQuery && (
                  <span className="inline-flex items-center gap-1 bg-slate-100 border border-slate-300 text-slate-800 px-2 py-0.5 rounded-full font-medium">
                    "{searchQuery}"
                    <button onClick={() => setSearchQuery('')} className="hover:text-slate-950 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
              </div>
              <button
                onClick={handleResetFilters}
                className="text-xs font-semibold text-rose-600 hover:text-rose-800 flex items-center gap-1 transition cursor-pointer active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar todos los filtros</span>
              </button>
            </div>
          )}
        </div>

        {/* Active Filter Notice Banner (When showing filtered results) */}
        {(searchQuery || filterDelivery || filterCity || filterCategory || filterDistance || filterTeam || filterSex) && (
          <div className="bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-300 text-amber-950 p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-200/70 rounded-lg text-amber-800 shrink-0">
                <Filter className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs md:text-sm font-bold text-amber-950 flex items-center gap-2">
                  <span>Filtro activo: Mostrando {filteredAthletes.length} de los {athletes.length} competidores registrados</span>
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Filtros:{' '}
                  <strong>
                    {[
                      filterDelivery === 'delivered' ? 'Solo Kits Entregados' : filterDelivery === 'pending' ? 'Solo Kits Pendientes' : '',
                      filterCity ? `Ciudad: ${filterCity}` : '',
                      filterCategory ? `Categoría: ${filterCategory}` : '',
                      filterDistance ? `Distancia: ${filterDistance}` : '',
                      filterTeam ? `Club: ${filterTeam}` : '',
                      searchQuery ? `Búsqueda: "${searchQuery}"` : '',
                    ].filter(Boolean).join(' • ')}
                  </strong>
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                handleResetFilters();
                showToast(`Mostrando los ${athletes.length} competidores registrados.`);
              }}
              className="bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white font-bold px-4 py-2 rounded-lg text-xs md:text-sm flex items-center gap-1.5 transition shadow-sm cursor-pointer active:scale-95 shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Mostrar los {athletes.length} competidores</span>
            </button>
          </div>
        )}

        {/* Results summary & Active filter badges */}
        <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 px-1 gap-2">
          <div className="flex items-center gap-2">
            <span>
              Mostrando <strong className="text-slate-800">{filteredAthletes.length}</strong> de <strong className="text-blue-900">{athletes.length}</strong> atletas oficiales
            </span>
            {(searchQuery || filterDelivery || filterCategory || filterDistance) ? (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setFilterDelivery('');
                  setFilterCategory('');
                  setFilterDistance('');
                  showToast('Filtros eliminados: Mostrando los 319 competidores.');
                }}
                className="bg-blue-100 hover:bg-blue-200 text-blue-800 font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ml-2 transition"
              >
                <X className="w-3 h-3" /> Ver todos (319)
              </button>
            ) : (
              <span className="bg-emerald-100 text-emerald-800 font-bold text-[10px] px-2 py-0.5 rounded-full ml-1">
                ✓ Padrón completo visible
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={refreshFromCloud}
              disabled={isCloudSyncing}
              className="bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              title="Recargar capturas y entregas más recientes de la nube"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCloudSyncing ? 'animate-spin' : ''}`} />
              <span>Actualizar capturas en vivo</span>
            </button>

            <button
              onClick={() => createSnapshot()}
              className="text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition"
              title="Guardar un punto de restauración con las capturas actuales"
            >
              <Save className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">Guardar Punto</span>
            </button>

            <button
              onClick={() => {
                const next = !unmarkLockActive;
                setUnmarkLockActive(next);
                try {
                  localStorage.setItem('tt2026_lock_unmark', String(next));
                } catch {}
                showToast(next ? '🔒 Candado activado: Se pedirá confirmación para desmarcar.' : '🔓 Candado desactivado.');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition border ${
                unmarkLockActive
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
              }`}
              title="Candado de seguridad: Evita desmarcar paquetes por toques accidentales"
            >
              {unmarkLockActive ? <Lock className="w-3.5 h-3.5 text-emerald-600" /> : <Unlock className="w-3.5 h-3.5 text-slate-400" />}
              <span>{unmarkLockActive ? 'Candado Activo' : 'Candado Desactivado'}</span>
            </button>

            <button
              onClick={handleResetSampleData}
              className="text-slate-400 hover:text-slate-700 flex items-center gap-1 font-medium transition"
              title="Restablecer base de datos original (319 atletas)"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restaurar padrón (319)
            </button>
          </div>
        </div>

        {/* Athletes Table */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-900 text-white uppercase text-xs tracking-wider">
                <tr>
                  <th className="p-3 text-center w-20">Entregado</th>
                  <th className="p-3 text-center w-16">#</th>
                  <th className="p-3">Nombre Competidor</th>
                  <th className="p-3">Distancia</th>
                  <th className="p-3">Categoría</th>
                  <th className="p-3">Equipo</th>
                  <th className="p-3">Ciudad</th>
                  <th className="p-3 text-center">Emergencia</th>
                  <th className="p-3 text-center w-24">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAthletes.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-slate-400">
                      <AlertTriangle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <p className="font-medium text-slate-600">No se encontraron competidores</p>
                      <p className="text-xs text-slate-400 mt-1">Prueba ajustando el texto de búsqueda o los filtros</p>
                    </td>
                  </tr>
                ) : (
                  filteredAthletes.map(a => (
                    <tr
                      key={a.id}
                      className={`transition-colors hover:bg-slate-50 ${
                        a.delivered ? 'bg-emerald-50/40' : ''
                      }`}
                    >
                      {/* Checkbox Delivery */}
                      <td className="p-3 text-center">
                        <label className="inline-flex items-center justify-center cursor-pointer p-1">
                          <input
                            type="checkbox"
                            checked={a.delivered}
                            onChange={() => toggleDelivery(a.id)}
                            className="w-5 h-5 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                          />
                        </label>
                      </td>

                      {/* Number */}
                      <td className="p-3 text-center font-mono font-bold text-slate-900 text-base">
                        <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200">
                          {a.num}
                        </span>
                      </td>

                      {/* Competitor Name */}
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">
                          {a.name} {a.paterno} {a.materno || ''}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>{a.age} años</span>
                          {a.sex && <span>• {a.sex === 'M' ? 'Masculino' : 'Femenino'}</span>}
                          {a.delivered && (
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                              • <CheckCircle2 className="w-3 h-3" /> Kit Entregado
                              {a.deliveredAt && ` (${a.deliveredAt})`}
                              {a.deliveredBy && (
                                <span className="bg-emerald-100 text-emerald-900 text-[10px] px-1.5 py-0.2 rounded font-semibold ml-0.5">
                                  {a.deliveredBy}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Distance */}
                      <td className="p-3">
                        <span className="inline-block bg-blue-100 text-blue-800 text-xs px-2.5 py-1 rounded-full font-medium">
                          {a.dist}
                        </span>
                      </td>

                      {/* Category */}
                      <td className="p-3 text-xs font-medium text-slate-700">
                        {a.cat}
                      </td>

                      {/* Team */}
                      <td className="p-3 text-xs text-slate-600">
                        {a.team && a.team !== 'No' && a.team !== '-' ? (
                          <span className="font-medium text-slate-800">{a.team}</span>
                        ) : (
                          <span className="text-slate-400 italic">Individual</span>
                        )}
                      </td>

                      {/* City */}
                      <td className="p-3 text-xs text-slate-600">
                        {a.city || <span className="text-slate-400">-</span>}
                      </td>

                      {/* Emergency Contact */}
                      <td className="p-3 text-center">
                        {a.emergency ? (
                          <button
                            onClick={() =>
                              setSelectedEmergency({
                                name: `${a.name} ${a.paterno}`,
                                contact: a.emergency,
                                team: a.team,
                              })
                            }
                            title={a.emergency}
                            className="inline-flex items-center gap-1 text-xs text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2 py-1 rounded-lg transition"
                          >
                            <Phone className="w-3 h-3" />
                            <span className="max-w-[110px] truncate">{a.emergency}</span>
                          </button>
                        ) : (
                          <span className="text-slate-300 text-xs">-</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => handleOpenModal(a)}
                            title="Editar competidor"
                            className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded transition"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteAthlete(a)}
                            title="Eliminar competidor"
                            className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Emergency Contact Modal */}
      {selectedEmergency && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-2 text-rose-600 font-bold">
                <Phone className="w-5 h-5" />
                <span>Contacto de Emergencia</span>
              </div>
              <button
                onClick={() => setSelectedEmergency(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <p className="text-xs text-slate-500 font-semibold uppercase">Atleta</p>
              <p className="text-base font-bold text-slate-800">{selectedEmergency.name}</p>
              {selectedEmergency.team && <p className="text-xs text-slate-500">Equipo: {selectedEmergency.team}</p>}
            </div>
            <div className="bg-rose-50 p-3 rounded-xl border border-rose-100">
              <p className="text-xs font-medium text-rose-900 mb-1">Datos registrados:</p>
              <p className="text-sm font-semibold text-rose-950 break-words">{selectedEmergency.contact}</p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(selectedEmergency.contact);
                  showToast('Contacto copiado al portapapeles');
                }}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-2 rounded-lg text-xs font-semibold"
              >
                Copiar número
              </button>
              <button
                onClick={() => setSelectedEmergency(null)}
                className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-2 rounded-lg text-xs font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Athlete Registration & Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-5 h-5 text-blue-600" />
                {editingAthlete ? 'Editar Competidor' : 'Registrar Nuevo Competidor'}
              </h3>
              <button
                onClick={handleCloseModal}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAthlete} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Número de Competidor (#) *
                  </label>
                  <input
                    type="number"
                    required
                    value={formData.num}
                    onChange={e => setFormData({ ...formData, num: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Ej. 101"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Edad *</label>
                  <input
                    type="number"
                    required
                    value={formData.age}
                    onChange={e => setFormData({ ...formData, age: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Ej. 32"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Nombre *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Nombre(s)"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Paterno *</label>
                  <input
                    type="text"
                    required
                    value={formData.paterno}
                    onChange={e => setFormData({ ...formData, paterno: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Apellido"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Materno</label>
                  <input
                    type="text"
                    value={formData.materno}
                    onChange={e => setFormData({ ...formData, materno: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Opcional"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Distancia / Modalidad</label>
                  <input
                    type="text"
                    required
                    list="distanceOptions"
                    value={formData.dist}
                    onChange={e => setFormData({ ...formData, dist: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Ej. Triatlón Individual"
                  />
                  <datalist id="distanceOptions">
                    <option value="Triatlón Individual" />
                    <option value="Duatlón" />
                    <option value="Relevos Triatlón" />
                    <option value="Acuatlón" />
                  </datalist>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Categoría</label>
                  <input
                    type="text"
                    required
                    list="categoryOptions"
                    value={formData.cat}
                    onChange={e => setFormData({ ...formData, cat: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Ej. Varonil 30-34"
                  />
                  <datalist id="categoryOptions">
                    {availableCategories.map(c => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Equipo / Club</label>
                  <input
                    type="text"
                    value={formData.team}
                    onChange={e => setFormData({ ...formData, team: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Ej. Op Training / No"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Ciudad</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={e => setFormData({ ...formData, city: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                    placeholder="Ej. Ensenada, Tijuana"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Contacto de Emergencia (Nombre y Teléfono)
                </label>
                <input
                  type="text"
                  value={formData.emergency}
                  onChange={e => setFormData({ ...formData, emergency: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                  placeholder="Ej. Juan Pérez (646-123-4567)"
                />
              </div>

              {/* Delivery Toggle inside form */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex items-center gap-3">
                <input
                  type="checkbox"
                  id="formDelivered"
                  checked={formData.delivered}
                  onChange={e => setFormData({ ...formData, delivered: e.target.checked })}
                  className="w-5 h-5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                />
                <label htmlFor="formDelivered" className="font-bold text-slate-800 text-sm cursor-pointer select-none">
                  📦 Paquete / Kit Ya Entregado al atleta
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-4 py-2 rounded-lg text-sm font-semibold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg text-sm font-semibold transition shadow-sm"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Share & Mobile QR Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex justify-between items-center border-b pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Compartir con el Equipo</h3>
                  <p className="text-xs text-slate-500">Abre la app en cualquier dispositivo</p>
                </div>
              </div>
              <button
                onClick={() => setShareModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* QR Code */}
            <div className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-xl border border-slate-200">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                  typeof window !== 'undefined' && !window.location.hostname.includes('ais-dev-')
                    ? window.location.origin
                    : 'https://trijex.ai.studio'
                )}`}
                alt="Código QR de la app"
                className="w-48 h-48 rounded-lg shadow-sm border border-slate-200 bg-white p-2"
              />
              <p className="text-xs font-semibold text-slate-700 mt-3 flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-indigo-600" />
                Escanea con la cámara de tu celular (Android o iPhone)
              </p>
              <p className="text-[11px] text-slate-500 text-center mt-1">
                Conecta al instante con el registro oficial y las 145 entregas en vivo estilo Google Docs
              </p>
            </div>

            {/* Activation Alert */}
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                Enlace público de colaboración:
              </p>
              <p className="text-[11px] leading-relaxed text-amber-800">
                Cualquier capturador que abra <strong>https://trijex.ai.studio</strong> puede entregar paquetes y chatear en tiempo real. No requiere registro ni contraseña de Google.
              </p>
            </div>

            {/* Copy Link Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Enlace público oficial para capturadores:</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={typeof window !== 'undefined' && !window.location.hostname.includes('ais-dev-') ? window.location.origin : 'https://trijex.ai.studio'}
                  className="flex-1 text-xs bg-slate-100 border border-slate-300 rounded-lg p-2.5 font-mono text-slate-700 select-all"
                />
                <button
                  onClick={() => {
                    const url = typeof window !== 'undefined' && !window.location.hostname.includes('ais-dev-') ? window.location.origin : 'https://trijex.ai.studio';
                    navigator.clipboard.writeText(url);
                    setCopiedLink(true);
                    showToast('¡Enlace público copiado al portapapeles!');
                    setTimeout(() => setCopiedLink(false), 2500);
                  }}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shrink-0 shadow-sm"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-300" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Install as app instructions */}
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-1">
              <p className="font-bold flex items-center gap-1 text-blue-950">
                <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                ¿Cómo usarla como app en el celular?
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-blue-800">
                <li>
                  <strong>En Android (Chrome):</strong> Abre el enlace &gt; toca los 3 puntos (⋮) &gt; <em>"Instalar aplicación"</em> o <em>"Agregar a pantalla principal"</em>.
                </li>
                <li>
                  <strong>En iPhone (Safari):</strong> Abre el enlace &gt; toca Compartir (<span className="font-mono">⎋</span>) &gt; <em>"Agregar a inicio"</em>.
                </li>
              </ul>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                onClick={() => setShareModalOpen(false)}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white py-2 rounded-lg text-xs font-semibold transition"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Undo Notification */}
      {undoToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-4 border border-slate-700">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs md:text-sm font-medium">{undoToast.message}</span>
          </div>
          <button
            onClick={() => handleUndo(undoToast.entry)}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1 rounded-lg text-xs flex items-center gap-1 shadow transition active:scale-95 shrink-0 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Deshacer</span>
          </button>
          <button
            onClick={() => setUndoToast(null)}
            className="text-slate-400 hover:text-white p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Candado: Confirmación para desmarcar kit entregado */}
      {unmarkConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 text-amber-600">
              <div className="p-2.5 bg-amber-100 rounded-xl">
                <Lock className="w-6 h-6 text-amber-700" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-base">¿Desmarcar entrega?</h4>
                <p className="text-xs text-slate-500">Candado de seguridad activo</p>
              </div>
            </div>

            <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 text-xs text-amber-950 space-y-1">
              <p className="font-bold text-sm">
                #{unmarkConfirm.num} {unmarkConfirm.name} {unmarkConfirm.paterno}
              </p>
              <p className="text-amber-800">
                Este paquete ya figura como <strong>ENTREGADO</strong>
                {unmarkConfirm.deliveredAt ? ` (marcado a las ${unmarkConfirm.deliveredAt})` : ''}.
              </p>
              <p className="text-[11px] text-amber-700 mt-1">
                Para evitar errores por toques accidentales en el celular, confirma si deseas regresarlo a <strong>PENDIENTE</strong>.
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setUnmarkConfirm(null)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2.5 rounded-xl text-xs transition"
              >
                Mantener Entregado
              </button>
              <button
                onClick={() => {
                  const target = unmarkConfirm;
                  setUnmarkConfirm(null);
                  executeToggleDelivery(target, false);
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold py-2.5 rounded-xl text-xs transition shadow-sm"
              >
                Sí, Desmarcar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Historial, Puntos de Restauración y Candados */}
      {historyModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex justify-between items-center border-b pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-100 text-purple-700 rounded-xl">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Historial y Candados de Seguridad</h3>
                  <p className="text-xs text-slate-500">Control de auditoría, deshacer y puntos de restauración</p>
                </div>
              </div>
              <button
                onClick={() => setHistoryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200 text-xs font-semibold shrink-0 gap-2">
              <button
                onClick={() => setHistoryTab('log')}
                className={`py-2 px-3 border-b-2 transition flex items-center gap-1.5 ${
                  historyTab === 'log'
                    ? 'border-purple-600 text-purple-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>Actividad Reciente ({history.length})</span>
              </button>
              <button
                onClick={() => setHistoryTab('snapshots')}
                className={`py-2 px-3 border-b-2 transition flex items-center gap-1.5 ${
                  historyTab === 'snapshots'
                    ? 'border-purple-600 text-purple-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Save className="w-4 h-4" />
                <span>Puntos de Restauración ({snapshots.length})</span>
              </button>
              <button
                onClick={() => setHistoryTab('locks')}
                className={`py-2 px-3 border-b-2 transition flex items-center gap-1.5 ${
                  historyTab === 'locks'
                    ? 'border-purple-600 text-purple-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Candados Activos</span>
              </button>
            </div>

            {/* Tab 1: Log */}
            {historyTab === 'log' && (
              <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[250px]">
                {history.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <History className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600 text-sm">Sin acciones registradas aún</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Cada kit entregado, cambio de estatus o edición aparecerá aquí con la opción de revertirlo.
                    </p>
                  </div>
                ) : (
                  history.map(entry => {
                    const isMilestone = entry.id === 'milestone_trijex_its_alive';
                    return (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between p-2.5 rounded-xl border text-xs transition ${
                          isMilestone
                            ? 'bg-amber-500/10 border-amber-400 text-slate-900 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              isMilestone
                                ? 'bg-amber-500 ring-2 ring-amber-300'
                                : entry.action === 'delivered'
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                            }`}
                          />
                          <div>
                            <p className={`font-semibold ${isMilestone ? 'text-amber-950 font-bold' : 'text-slate-800'}`}>
                              {entry.description}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                              <span>{entry.timeLabel}</span>
                              {entry.operator && <span>• {entry.operator}</span>}
                            </p>
                          </div>
                        </div>
                        {!isMilestone ? (
                          <button
                            onClick={() => handleUndo(entry)}
                            className="bg-white hover:bg-slate-200 border border-slate-300 text-slate-700 font-semibold px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 transition shadow-2xs"
                            title="Revertir este cambio específico"
                          >
                            <Undo2 className="w-3 h-3 text-purple-600" />
                            <span>Revertir</span>
                          </button>
                        ) : (
                          <span className="bg-amber-400 text-black text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                            Guardado
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Tab 2: Snapshots */}
            {historyTab === 'snapshots' && (
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-[250px]">
                <div className="bg-purple-50 p-3 rounded-xl border border-purple-100 space-y-2">
                  <div className="flex justify-between items-center">
                    <div>
                      <p className="text-xs font-bold text-purple-950">Crear punto de restauración</p>
                      <p className="text-[11px] text-purple-700">Guarda una copia congelada con nombre personalizado</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customSnapshotInput}
                      onChange={e => setCustomSnapshotInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && createSnapshot()}
                      placeholder="Ej. TRIJEX ITS ALIVE / Respaldo Turno 1..."
                      className="flex-1 bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-600"
                    />
                    <button
                      onClick={() => createSnapshot()}
                      className="bg-purple-700 hover:bg-purple-800 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition shrink-0 active:scale-95"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Guardar Punto</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {snapshots.length === 0 ? (
                    <div className="text-center py-8 text-slate-400">
                      <Save className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <p className="font-semibold text-slate-600 text-sm">No hay puntos de restauración guardados</p>
                    </div>
                  ) : (
                    snapshots.map(point => {
                      const isMilestone =
                        point.id === 'snapshot_trijex_its_alive' ||
                        point.timeLabel.includes('TRIJEX ITS ALIVE');

                      return (
                        <div
                          key={point.id}
                          className={`p-3 rounded-xl border text-xs transition ${
                            isMilestone
                              ? 'bg-gradient-to-r from-amber-500/10 via-amber-50/80 to-emerald-500/10 border-2 border-amber-400 shadow-xs'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              {isMilestone && (
                                <div className="flex items-center gap-1.5 mb-1">
                                  <span className="bg-amber-500 text-black font-extrabold text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider shadow-2xs">
                                    🏆 VERSIÓN GOLDEN
                                  </span>
                                  <span className="font-bold text-slate-900 text-sm">TRIJEX ITS ALIVE</span>
                                </div>
                              )}
                              <p className={`font-bold ${isMilestone ? 'text-slate-800 text-xs' : 'text-slate-800'}`}>
                                {isMilestone
                                  ? 'Versión más funcional en código: Chat OK, capturas en vivo OK.'
                                  : point.timeLabel}
                              </p>
                              <p className="text-[11px] text-slate-500 flex items-center gap-2">
                                <span className="font-semibold text-emerald-700">
                                  📦 {point.deliveredCount} entregas de {point.totalCount} atletas
                                </span>
                                <span>•</span>
                                <span className="font-mono text-[10px]">
                                  {new Date(point.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </p>
                            </div>
                            <button
                              onClick={() => restoreSnapshot(point)}
                              className={`${
                                isMilestone
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-emerald-600 hover:bg-emerald-700'
                              } text-white font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition shadow-sm shrink-0 active:scale-95`}
                              title="Restaurar base de datos a este punto"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restaurar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Security Locks */}
            {historyTab === 'locks' && (
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs text-slate-700 min-h-[250px]">
                {/* Lock 1: Unmark prevention */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                      <Lock className="w-4 h-4 text-emerald-600" />
                      Candado de Desmarcado Accidental
                    </p>
                    <p className="text-slate-600 text-[11px] leading-relaxed">
                      Cuando este candado está activo, si un voluntario toca por error una casilla verde de un kit ya entregado, el sistema no la desmarcará de inmediato; solicitará confirmación previa.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      const next = !unmarkLockActive;
                      setUnmarkLockActive(next);
                      try {
                        localStorage.setItem('tt2026_lock_unmark', String(next));
                      } catch {}
                    }}
                    className={`px-3 py-1.5 rounded-lg font-bold text-xs transition shrink-0 ${
                      unmarkLockActive
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    {unmarkLockActive ? 'ACTIVADO' : 'DESACTIVADO'}
                  </button>
                </div>

                {/* Lock 2: Reset lock */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    Candado de Padrón y Borrado Masivo
                  </p>
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    El botón de "Restaurar padrón oficial" está protegido por una clave de seguridad textual (<span className="font-mono font-bold">RESTAURAR</span>). Es imposible borrar la información por un simple clic accidental.
                  </p>
                </div>

                {/* Lock 3: True-wins cloud merge */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                    <Cloud className="w-4 h-4 text-indigo-600" />
                    Protección "True-Wins" de Sincronización
                  </p>
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    Si abres la aplicación en cualquier teléfono o pantalla, la nube nunca sobreescribirá una entrega existente con un estatus falso. Cualquier paquete entregado prevalece y se propaga automáticamente a todos los dispositivos.
                  </p>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="pt-2 border-t flex justify-end shrink-0">
              <button
                onClick={() => setHistoryModalOpen(false)}
                className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2 rounded-xl text-xs font-semibold transition"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official Event Report Modal */}
      <EventReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        athletes={athletes}
        currentUser={user}
        competitionConfig={competitionConfig}
      />

      {/* Competition & Working Document Settings Modal */}
      <CompetitionConfigModal
        isOpen={isCompetitionModalOpen}
        onClose={() => setIsCompetitionModalOpen(false)}
        config={competitionConfig}
        onSave={handleSaveCompetitionConfig}
        totalAthletes={athletes.length}
        deliveredCount={deliveredCount}
        pendingCount={pendingCount}
        userEmail={user?.email}
      />

      {/* Station & Capturer Identification / Login Modal */}
      <StationLoginModal
        isOpen={stationModalOpen}
        onClose={() => setStationModalOpen(false)}
        competitionName={competitionConfig.name}
        documentName={competitionConfig.documentName}
        currentUser={user}
        currentTable={stationTable}
        currentCapturer={capturerName}
        onSaveStation={handleSaveStation}
      />

      {/* Floating Live Chat Bubble for Capturers and Registration Desk (WhatsApp Style, Single Table) */}
      <TeamChatBubble
        currentUser={user}
        onSelectBib={handleSelectBibFromChat}
        deliveredCount={deliveredCount}
        totalAthletes={athletes.length}
        competitionName={competitionConfig.name}
        isOpenControlled={isChatOpen}
        onToggleOpen={(open) => setIsChatOpen(open)}
        stationIdentifier={stationName}
        onUnreadCountChange={setUnreadChatCount}
      />
      {/* Phase 2: Excel Import Modal */}
      <ExcelImportModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        eventName={targetEventForModal.name}
        eventId={targetEventForModal.id}
        eventDistances={targetEventForModal.distances}
        existingAthletes={athletes}
        onImportSuccess={handleImportSuccess}
      />

      {/* Phase 2: Manual Athlete Registration Modal */}
      <ManualAthleteModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        eventName={targetEventForModal.name}
        eventId={targetEventForModal.id}
        eventDistances={targetEventForModal.distances}
        existingAthletes={athletes}
        stationName={stationName}
        onSaveAthlete={handleSaveManualAthlete}
      />
    </div>
  );
}
