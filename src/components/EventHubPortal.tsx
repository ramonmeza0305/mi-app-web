import React, { useState, useEffect } from 'react';
import {
  Trophy,
  Plus,
  Search,
  Calendar,
  MapPin,
  CheckCircle2,
  Clock,
  ChevronRight,
  Sparkles,
  ArrowRight,
  BarChart3,
  MessageSquare,
  Users,
  ShieldCheck,
  Package,
  Layers,
  Flame,
  FileSpreadsheet,
  X,
  Lock,
  Trash2,
  AlertTriangle,
  Settings,
  FileDown,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { CompetitionConfig } from './CompetitionConfigModal';

export interface ManagedEvent {
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  date: string;
  location: string;
  status: 'live' | 'upcoming' | 'completed';
  totalAthletes: number;
  deliveredCount: number;
  distances: string[];
  bannerGradient: string;
  badgeText: string;
  isFounder?: boolean;
}

interface EventHubPortalProps {
  currentUser?: User | null;
  stationName: string;
  currentDeliveredCount: number;
  currentTotalCount: number;
  onSelectEvent: (eventId: string) => void;
  onOpenReport?: () => void;
  onOpenChat?: () => void;
  onCreateNewEvent?: (newEvent: ManagedEvent) => void;
  onDeleteEvent?: (eventId: string) => void;
  onOpenExcelImport?: (event: ManagedEvent) => void;
  onOpenManualRegister?: (event: ManagedEvent) => void;
  competitionConfig?: CompetitionConfig;
  onOpenEditCompetition?: (event?: ManagedEvent) => void;
}

export const EventHubPortal: React.FC<EventHubPortalProps> = ({
  currentUser,
  stationName,
  currentDeliveredCount,
  currentTotalCount,
  onSelectEvent,
  onOpenReport,
  onOpenChat,
  onCreateNewEvent,
  onDeleteEvent,
  onOpenExcelImport,
  onOpenManualRegister,
  competitionConfig,
  onOpenEditCompetition,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'live' | 'upcoming'>('all');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // New event form state with TRIJEX password requirement
  const [newName, setNewName] = useState('');
  const [newShortName, setNewShortName] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newDistances, setNewDistances] = useState('5K, 10K');
  const [createPassword, setCreatePassword] = useState('');
  const [createPasswordError, setCreatePasswordError] = useState<string | null>(null);

  // Delete event modal state with TRIJEX password requirement
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [eventToDelete, setEventToDelete] = useState<ManagedEvent | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePasswordError, setDeletePasswordError] = useState<string | null>(null);
  const [hubNotice, setHubNotice] = useState<string | null>(null);

  // List of events (with active competition dynamically bound to competitionConfig and live stats)
  const [eventsList, setEventsList] = useState<ManagedEvent[]>(() => {
    let baseEvents: ManagedEvent[] = [
      {
        id: 'trijex-2026',
        name: competitionConfig?.name || 'Triatlón TRIJEX 2026',
        shortName: competitionConfig?.shortName || 'TRIJEX',
        subtitle: competitionConfig?.subtitle || 'Entrega Oficial de Kits, Dorsales y Chips',
        date: competitionConfig?.eventDate || '15 de Marzo, 2026',
        location: competitionConfig?.location || 'Ensenada BC Mexico',
        status: 'live',
        totalAthletes: currentTotalCount || 319,
        deliveredCount: currentDeliveredCount || 145,
        distances: ['Triatlón Sprint', 'Triatlón Olímpico', 'Relevos'],
        bannerGradient: 'from-blue-900 via-indigo-900 to-slate-900',
        badgeText: '🟢 En Operación en Vivo',
        isFounder: true,
      },
      {
        id: 'arbol-trail-2026',
        name: '3ra Carrera del Árbol & Trail Running 2026',
        shortName: 'CATR26',
        subtitle: 'Trail 5K, 10K & 21K Campo Traviesa',
        date: 'Próxima Edición 2026',
        location: 'Circuito Los Sabinos, Nayarit',
        status: 'upcoming',
        totalAthletes: 0,
        deliveredCount: 0,
        distances: ['5K Recreativa', '10K Competitiva', '21K Trail'],
        bannerGradient: 'from-emerald-950 via-teal-950 to-slate-900',
        badgeText: '📅 Próxima Carrera',
      },
    ];

    try {
      const saved = localStorage.getItem('tt2026_managed_events');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          baseEvents = parsed;
        }
      }
    } catch {}

    // Check if there is saved competition config in local storage to overlay immediately
    try {
      const savedConfig = localStorage.getItem('tt2026_competition_config');
      if (savedConfig) {
        const cfg = JSON.parse(savedConfig);
        baseEvents = baseEvents.map(ev => {
          if (ev.isFounder || ev.id === 'trijex-2026') {
            return {
              ...ev,
              name: cfg.name || ev.name,
              shortName: cfg.shortName || ev.shortName,
              subtitle: cfg.subtitle !== undefined ? cfg.subtitle : ev.subtitle,
              date: cfg.eventDate || ev.date,
              location: cfg.location || ev.location,
            };
          }
          return ev;
        });
      }
    } catch {}

    return baseEvents;
  });

  // Reactive listener: Keep eventsList 100% updated with competitionConfig and live counts
  useEffect(() => {
    if (competitionConfig) {
      setEventsList(prev => {
        let changed = false;
        const next = prev.map(ev => {
          if (ev.isFounder || ev.id === 'trijex-2026') {
            const nextName = competitionConfig.name || ev.name;
            const nextShort = competitionConfig.shortName || ev.shortName;
            const nextSub = competitionConfig.subtitle !== undefined ? competitionConfig.subtitle : ev.subtitle;
            const nextDate = competitionConfig.eventDate || ev.date;
            const nextLoc = competitionConfig.location || ev.location;
            const nextDel = currentDeliveredCount;
            const nextTot = currentTotalCount || ev.totalAthletes;

            if (
              ev.name !== nextName ||
              ev.shortName !== nextShort ||
              ev.subtitle !== nextSub ||
              ev.date !== nextDate ||
              ev.location !== nextLoc ||
              ev.deliveredCount !== nextDel ||
              ev.totalAthletes !== nextTot
            ) {
              changed = true;
              return {
                ...ev,
                name: nextName,
                shortName: nextShort,
                subtitle: nextSub,
                date: nextDate,
                location: nextLoc,
                deliveredCount: nextDel,
                totalAthletes: nextTot,
              };
            }
          }
          return ev;
        });

        if (changed) {
          try {
            localStorage.setItem('tt2026_managed_events', JSON.stringify(next));
          } catch {}
          return next;
        }
        return prev;
      });
    }
  }, [competitionConfig, currentDeliveredCount, currentTotalCount]);

  // Calculate dynamic stats for founder event
  const founderDelivered = currentDeliveredCount;
  const founderTotal = currentTotalCount || 319;
  const founderPct = founderTotal > 0 ? Math.round((founderDelivered / founderTotal) * 100) : 0;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    // Strict Password Validation for creating new events
    if (createPassword.trim() !== 'TRIJEX') {
      setCreatePasswordError('Contraseña incorrecta. Se requiere la clave de autorización TRIJEX en mayúsculas.');
      return;
    }

    const newEvent: ManagedEvent = {
      id: `event_${Date.now()}`,
      name: newName.trim(),
      shortName: newShortName.trim() || newName.trim().substring(0, 6).toUpperCase(),
      subtitle: newSubtitle.trim() || 'Entrega Oficial de Paquetes',
      date: newDate.trim() || 'Fecha por confirmar',
      location: newLocation.trim() || 'Sede por definir',
      status: 'upcoming',
      totalAthletes: 0,
      deliveredCount: 0,
      distances: newDistances.split(',').map((d) => d.trim()).filter(Boolean),
      bannerGradient: 'from-purple-950 via-indigo-950 to-slate-900',
      badgeText: '📝 Nueva Carrera Creada',
    };

    const updated = [...eventsList, newEvent];
    setEventsList(updated);
    try {
      localStorage.setItem('tt2026_managed_events', JSON.stringify(updated));
    } catch {}

    if (onCreateNewEvent) onCreateNewEvent(newEvent);

    // Reset & close
    setNewName('');
    setNewShortName('');
    setNewSubtitle('');
    setNewDate('');
    setNewLocation('');
    setNewDistances('5K, 10K');
    setCreatePassword('');
    setCreatePasswordError(null);
    setIsCreateModalOpen(false);

    setHubNotice(`✅ Carrera "${newEvent.name}" creada con éxito.`);
    setTimeout(() => setHubNotice(null), 4000);
  };

  const handlePromptDelete = (event: ManagedEvent) => {
    setEventToDelete(event);
    setDeletePassword('');
    setDeletePasswordError(null);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventToDelete) return;

    // Strict Password Validation for deleting events
    if (deletePassword.trim() !== 'TRIJEX') {
      setDeletePasswordError('Contraseña incorrecta. Escribe TRIJEX en mayúsculas para autorizar la eliminación.');
      return;
    }

    const eventNameRemoved = eventToDelete.name;
    const updated = eventsList.filter((ev) => ev.id !== eventToDelete.id);
    setEventsList(updated);

    try {
      localStorage.setItem('tt2026_managed_events', JSON.stringify(updated));
      localStorage.removeItem(`tt2026_athletes_${eventToDelete.id}`);
    } catch {}

    if (onDeleteEvent) {
      onDeleteEvent(eventToDelete.id);
    }

    setIsDeleteModalOpen(false);
    setEventToDelete(null);
    setDeletePassword('');

    setHubNotice(`🗑️ Evento "${eventNameRemoved}" eliminado.`);
    setTimeout(() => setHubNotice(null), 4000);
  };

  const filteredEvents = eventsList.filter((ev) => {
    const matchesSearch =
      ev.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ev.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ev.shortName.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;
    if (filterTab === 'live') return ev.status === 'live';
    if (filterTab === 'upcoming') return ev.status === 'upcoming';
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans flex flex-col selection:bg-blue-600 selection:text-white">
      {/* TOP BRAND BAR */}
      <header className="bg-slate-900/90 border-b border-slate-800 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/20 ring-1 ring-white/20">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black tracking-wider text-base sm:text-lg text-white">
                  TRIJEX
                </span>
                <span className="text-[10px] font-bold uppercase tracking-widest bg-blue-500/20 text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded-full">
                  Race Control Hub
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                Plataforma Multi-Carrera de Entrega de Kits & Cronometraje
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Station indicator */}
            <div className="bg-slate-800/80 border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs text-slate-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-semibold text-white">{stationName || 'Coordinación'}</span>
            </div>

            {/* Direct Create Event button */}
            <button
              onClick={() => {
                setCreatePassword('');
                setCreatePasswordError(null);
                setIsCreateModalOpen(true);
              }}
              className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs px-3.5 py-2 rounded-lg transition shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Nueva Carrera</span>
            </button>
          </div>
        </div>
      </header>

      {/* HERO BANNER */}
      <section className="relative overflow-hidden bg-gradient-to-b from-slate-900 via-slate-900/80 to-slate-950 border-b border-slate-800/80 py-8 sm:py-12 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Módulo Central de Carreras & Entrega de Kits</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            Selecciona la Carrera a Gestionar
          </h1>
          <p className="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Ingresa a la mesa de captura en tiempo real, carga bases de datos de competidores por Excel/PDF o registra nuevos eventos protegidos con clave maestra.
          </p>

          {/* Quick Stats Badges */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <div className="bg-slate-800/70 border border-slate-700/80 rounded-xl px-4 py-2 text-xs flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-blue-400" />
              <span className="text-slate-300">
                Carreras Registradas: <strong className="text-white">{eventsList.length}</strong>
              </span>
            </div>

            <div className="bg-slate-800/70 border border-slate-700/80 rounded-xl px-4 py-2 text-xs flex items-center gap-2.5">
              <Package className="w-4 h-4 text-emerald-400" />
              <span className="text-slate-300">
                {(competitionConfig?.shortName || competitionConfig?.name || 'TRIJEX 2026')}: <strong className="text-emerald-400">{founderDelivered} kits entregados</strong> ({founderPct}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* TOAST NOTICE */}
      {hubNotice && (
        <div className="fixed top-20 right-4 z-50 bg-slate-900 border border-slate-700 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-in slide-in-from-top-2 duration-200">
          <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
          <span>{hubNotice}</span>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full space-y-6">
        {/* FILTERS & SEARCH BAR */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-900 border border-slate-800 rounded-xl self-start">
            <button
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                filterTab === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Todas ({eventsList.length})
            </button>
            <button
              onClick={() => setFilterTab('live')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterTab === 'live'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              En Vivo
            </button>
            <button
              onClick={() => setFilterTab('upcoming')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                filterTab === 'upcoming'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Próximas
            </button>
          </div>

          {/* Search box & create button */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar carrera, sede o código..."
                className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>

            <button
              onClick={() => {
                setCreatePassword('');
                setCreatePasswordError(null);
                setIsCreateModalOpen(true);
              }}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition shadow-md active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer"
              title="Registrar nueva carrera (Requiere contraseña TRIJEX)"
            >
              <Plus className="w-4 h-4" />
              <span>+ Carrera</span>
            </button>
          </div>
        </div>

        {/* EVENTS GRID */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
          {filteredEvents.map((event) => {
            const isFounder = event.isFounder || event.id === 'trijex-2026';
            const displayEventName = isFounder && competitionConfig?.name ? competitionConfig.name : event.name;
            const displayShortName = isFounder && competitionConfig?.shortName ? competitionConfig.shortName : event.shortName;
            const displaySubtitle = isFounder && competitionConfig?.subtitle !== undefined ? competitionConfig.subtitle : event.subtitle;
            const displayDate = isFounder && competitionConfig?.eventDate ? competitionConfig.eventDate : event.date;
            const displayLocation = isFounder && competitionConfig?.location ? competitionConfig.location : event.location;
            const displayDoc = isFounder && competitionConfig?.documentName ? competitionConfig.documentName : (event as any).documentName;
            const delivered = isFounder ? founderDelivered : event.deliveredCount;
            const total = isFounder ? founderTotal : event.totalAthletes;
            const pct = total > 0 ? Math.round((delivered / total) * 100) : 0;

            return (
              <div
                key={event.id}
                className={`relative rounded-2xl border transition-all duration-200 flex flex-col justify-between overflow-hidden shadow-xl ${
                  isFounder
                    ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950/60 border-blue-500/50 hover:border-blue-400 ring-1 ring-blue-500/20'
                    : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Header ribbon */}
                <div
                  className={`p-5 sm:p-6 border-b ${
                    isFounder
                      ? 'border-blue-900/60 bg-gradient-to-r from-blue-950/60 to-slate-900'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${
                          event.status === 'live'
                            ? 'bg-emerald-950/80 text-emerald-400 border-emerald-500/40 animate-pulse'
                            : 'bg-purple-950/80 text-purple-300 border-purple-500/40'
                        }`}
                      >
                        {event.status === 'live' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        )}
                        {event.badgeText}
                      </span>

                      {isFounder && (
                        <span className="text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full">
                          ⭐ TRIJEX ITS ALIVE
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold bg-slate-800 text-slate-300 px-2.5 py-0.5 rounded border border-slate-700">
                        {displayShortName}
                      </span>

                      {/* Direct Configurar / Editar Button from Event Hub */}
                      {onOpenEditCompetition && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenEditCompetition(event);
                          }}
                          className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-900/70 hover:bg-blue-800 text-blue-200 hover:text-white border border-blue-600/50 flex items-center gap-1 transition cursor-pointer"
                          title={`Configurar ${displayEventName} (fecha, sede, padrón y código)`}
                        >
                          <Settings className="w-3 h-3 text-blue-300" />
                          <span>Configurar</span>
                        </button>
                      )}

                      {/* Delete Event Button with TRIJEX Password */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePromptDelete(event);
                        }}
                        className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition cursor-pointer"
                        title={`Eliminar evento ${displayEventName} (Requiere contraseña TRIJEX)`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {displayEventName}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">{displaySubtitle}</p>

                  <div className="flex flex-wrap items-center gap-4 mt-3 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <Calendar className="w-3.5 h-3.5 text-blue-400" />
                      {displayDate}
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <MapPin className="w-3.5 h-3.5 text-rose-400" />
                      {displayLocation}
                    </span>
                  </div>

                  {displayDoc && (
                    <div className="mt-2.5 text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">Documento Oficial: <span className="text-slate-300 font-mono">{displayDoc}</span></span>
                    </div>
                  )}
                </div>

                {/* Progress & metrics */}
                <div className="p-5 sm:p-6 space-y-4">
                  {total > 0 ? (
                    <div>
                      <div className="flex justify-between items-center text-xs mb-1.5">
                        <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                          <Package className="w-4 h-4 text-emerald-400" />
                          Progreso de Entrega de Kits:
                        </span>
                        <span className="font-mono font-bold text-emerald-400">
                          {delivered} de {total} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-emerald-500 to-teal-400 h-2.5 rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-800/50 rounded-xl border border-slate-700/60 text-xs text-slate-400 flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-purple-400 shrink-0" />
                      <span>Padrón de inscritos en preparación (Carga de Excel / PDF con IA)</span>
                    </div>
                  )}

                  {/* Distances / Categories chips */}
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1.5">
                      Distancias Oficiales:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {event.distances.map((dist, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-md"
                        >
                          {dist}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Action footer */}
                <div className="p-4 sm:p-5 bg-slate-900/60 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Cargar Excel button */}
                    {onOpenExcelImport && (
                      <button
                        type="button"
                        onClick={() => onOpenExcelImport(event)}
                        className="bg-emerald-950/70 hover:bg-emerald-900/90 text-emerald-300 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-emerald-500/40 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                        title="Subir archivo de Excel, CSV o PDF con IA"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Cargar Excel / PDF (IA)</span>
                      </button>
                    )}

                    {/* Registro Manual button */}
                    {onOpenManualRegister && (
                      <button
                        type="button"
                        onClick={() => onOpenManualRegister(event)}
                        className="bg-blue-950/70 hover:bg-blue-900/90 text-blue-300 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-blue-500/40 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                        title="Registrar un atleta individual manualmente"
                      >
                        <Plus className="w-3.5 h-3.5 text-blue-400" />
                        <span>+ Atleta</span>
                      </button>
                    )}

                    {isFounder && onOpenReport && (
                      <button
                        type="button"
                        onClick={onOpenReport}
                        className="bg-rose-950/70 hover:bg-rose-900/90 text-rose-300 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-rose-500/40 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                        title="Generar y descargar reporte oficial en PDF profesional"
                      >
                        <FileDown className="w-3.5 h-3.5 text-rose-400" />
                        <span className="hidden sm:inline">Reporte PDF</span>
                      </button>
                    )}

                    {isFounder && onOpenChat && (
                      <button
                        type="button"
                        onClick={onOpenChat}
                        className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-700 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                        title="Abrir chat de la mesa"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="hidden sm:inline">Chat</span>
                      </button>
                    )}

                    {onOpenEditCompetition && (
                      <button
                        type="button"
                        onClick={() => onOpenEditCompetition(event)}
                        className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-700 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                        title="Configurar fecha, sede, código y documento oficial"
                      >
                        <Settings className="w-3.5 h-3.5 text-blue-400" />
                        <span className="hidden sm:inline">Configurar</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectEvent(event.id)}
                    className={`font-bold text-xs sm:text-sm px-4 py-2 rounded-xl flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer ${
                      isFounder
                        ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-900/30 ring-1 ring-blue-400/40'
                        : 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-900/30'
                    }`}
                  >
                    <span>{isFounder ? 'Entrar a Mesa' : 'Abrir Evento'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* ADD NEW RACE CARD */}
          <div
            onClick={() => {
              setCreatePassword('');
              setCreatePasswordError(null);
              setIsCreateModalOpen(true);
            }}
            className="border-2 border-dashed border-slate-800 hover:border-blue-500/60 rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer group transition-all duration-200 bg-slate-900/40 hover:bg-slate-900/70 min-h-[300px]"
          >
            <div className="w-14 h-14 rounded-2xl bg-slate-800 group-hover:bg-blue-600 text-slate-400 group-hover:text-white flex items-center justify-center transition-all duration-200 shadow-inner mb-4">
              <Plus className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-white text-base sm:text-lg group-hover:text-blue-400 transition-colors">
              Registrar Nueva Carrera o Evento
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 max-w-sm mt-1 leading-relaxed">
              Configura nombre, fecha, distancias y padrón oficial. Requiere contraseña de autorización.
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 group-hover:underline">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Configurar evento protegido</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </main>

      {/* CREATE NEW EVENT MODAL PROTECTED WITH TRIJEX PASSWORD */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 text-slate-100 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Nueva Carrera / Evento</h3>
                  <p className="text-xs text-slate-400">Registra las características generales</p>
                </div>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-300 block mb-1">
                  Nombre oficial de la carrera *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Medio Maratón de la Ciudad 2026"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-300 block mb-1">
                    Código corto (Siglas)
                  </label>
                  <input
                    type="text"
                    value={newShortName}
                    onChange={(e) => setNewShortName(e.target.value)}
                    placeholder="Ej. MMC26"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white uppercase focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-300 block mb-1">Fecha del evento</label>
                  <input
                    type="text"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    placeholder="Ej. 15 de Diciembre 2026"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">
                  Subtítulo / Documento de trabajo
                </label>
                <input
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="Ej. Entrega Oficial de Kits, Dorsales y Chips"
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-300 block mb-1">Ciudad / Sede</label>
                  <input
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="Ej. Tepic, Nayarit"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-300 block mb-1">
                    Distancias (separadas por coma)
                  </label>
                  <input
                    type="text"
                    value={newDistances}
                    onChange={(e) => setNewDistances(e.target.value)}
                    placeholder="Ej. 5K, 10K, 21K"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Password Authorization Box */}
              <div className="p-3.5 bg-amber-950/40 border border-amber-500/50 rounded-xl space-y-1.5 mt-2">
                <label className="font-bold text-amber-300 block text-xs flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  Contraseña de Autorización (requerida para registrar) *
                </label>
                <input
                  type="password"
                  required
                  value={createPassword}
                  onChange={(e) => {
                    setCreatePassword(e.target.value);
                    setCreatePasswordError(null);
                  }}
                  placeholder="Escribe TRIJEX en mayúsculas"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-mono tracking-wider text-xs"
                />
                <span className="text-[10px] text-amber-200/80 block">
                  Debes ingresar la contraseña maestra para crear nuevas carreras en el sistema.
                </span>
              </div>

              {createPasswordError && (
                <div className="p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/60 text-rose-200 text-xs flex items-center gap-2 animate-in slide-in-from-top-1">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{createPasswordError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg font-semibold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-lg transition shadow-md active:scale-95 flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Guardar Carrera</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE EVENT CONFIRMATION MODAL PROTECTED WITH TRIJEX PASSWORD */}
      {isDeleteModalOpen && eventToDelete && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-rose-700/80 rounded-2xl max-w-md w-full p-6 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Eliminar Carrera / Evento</h3>
                  <p className="text-xs text-rose-300">Acción protegida con contraseña</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsDeleteModalOpen(false);
                  setEventToDelete(null);
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-800/60 border border-slate-700/80 p-3.5 rounded-xl space-y-1">
              <span className="text-[11px] text-slate-400 block">Evento a eliminar:</span>
              <span className="font-bold text-white text-sm block">{eventToDelete.name}</span>
              <span className="text-[11px] text-slate-400 block">
                {eventToDelete.location} • {eventToDelete.date}
              </span>
            </div>

            {eventToDelete.isFounder && (
              <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/60 text-amber-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Aviso Importante:</strong> Estás por eliminar el evento fundacional TRIJEX 2026. Si confirmas, se borrarán sus datos locales.
                </span>
              </div>
            )}

            <p className="text-xs text-slate-300 leading-relaxed">
              Esta acción eliminará la configuración y el padrón de atletas asociado a esta carrera. Para confirmar, ingresa la contraseña de autorización:
            </p>

            <form onSubmit={handleConfirmDelete} className="space-y-3.5">
              <div>
                <label className="font-bold text-rose-300 block mb-1 text-xs flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-rose-400" />
                  Contraseña de Confirmación *
                </label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeletePasswordError(null);
                  }}
                  placeholder="Escribe TRIJEX en mayúsculas"
                  className="w-full bg-slate-950 border border-rose-500/60 rounded-xl px-3 py-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-rose-400 font-mono tracking-wider text-xs"
                />
              </div>

              {deletePasswordError && (
                <div className="p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/60 text-rose-200 text-xs flex items-center gap-2 animate-in slide-in-from-top-1">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{deletePasswordError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsDeleteModalOpen(false);
                    setEventToDelete(null);
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-lg shadow-rose-900/30 active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar Carrera</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
