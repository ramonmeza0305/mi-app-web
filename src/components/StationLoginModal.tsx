import React, { useState } from 'react';
import {
  Users,
  CheckCircle2,
  LogIn,
  Trophy,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  User,
  Package,
  Layers,
  Edit3,
  X,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';

interface StationLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  competitionName: string;
  documentName: string;
  currentUser?: FirebaseUser | null;
  currentTable: string;
  currentCapturer: string;
  onSaveStation: (table: string, capturer: string, role: string) => void;
}

const PRESET_TABLES = [
  { table: 'Mesa 1', detail: 'Dorsales 1 - 100', role: 'Entrega de Kits', icon: '📦' },
  { table: 'Mesa 2', detail: 'Dorsales 101 - 200', role: 'Entrega de Kits', icon: '📦' },
  { table: 'Mesa 3', detail: 'Dorsales 201 - 300', role: 'Entrega de Kits', icon: '📦' },
  { table: 'Mesa 4', detail: 'Dorsales 301+', role: 'Entrega de Kits', icon: '📦' },
  { table: 'Mesa Incidencias', detail: 'Cambios y Pagos', role: 'Incidencias', icon: '🔄' },
  { table: 'Módulo Cronometraje', detail: 'Asignación de Chips', role: 'Cronometraje', icon: '⏱️' },
  { table: 'Coordinación', detail: 'Dirección de Carrera', role: 'Coordinación', icon: '🎖️' },
];

export const StationLoginModal: React.FC<StationLoginModalProps> = ({
  isOpen,
  onClose,
  competitionName,
  documentName,
  currentUser,
  currentTable,
  currentCapturer,
  onSaveStation,
}) => {
  const [selectedTable, setSelectedTable] = useState<string>(() => {
    return currentTable || 'Mesa 1';
  });
  const [capturerName, setCapturerName] = useState<string>(() => {
    return currentCapturer || currentUser?.displayName || '';
  });
  const [customTable, setCustomTable] = useState<string>('');
  const [isCustomTable, setIsCustomTable] = useState<boolean>(false);

  if (!isOpen) return null;

  const activeTable = isCustomTable && customTable.trim() ? customTable.trim() : selectedTable;
  const activeCapturer = capturerName.trim();
  const fullPreview = activeCapturer ? `${activeTable} • ${activeCapturer}` : activeTable;

  const handleConfirm = () => {
    let finalTable = selectedTable;
    let finalRole = 'Entrega de Kits';

    if (isCustomTable && customTable.trim()) {
      finalTable = customTable.trim();
      finalRole = 'Captura';
    } else {
      const match = PRESET_TABLES.find((p) => p.table === selectedTable);
      if (match) finalRole = match.role;
    }

    onSaveStation(finalTable, activeCapturer, finalRole);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white text-slate-900 rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col my-auto">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-emerald-950 text-white p-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 text-slate-300 hover:text-white bg-white/10 hover:bg-white/20 p-1.5 rounded-full transition cursor-pointer z-10"
            title="Cerrar y consultar entregas"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-white shadow-lg shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full inline-block mb-1">
                Identificación de Captura
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Mesa y Nombre del Capturador
              </h2>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-white/10 text-xs text-slate-300 space-y-0.5">
            <p className="flex items-center gap-1.5 font-medium text-white truncate">
              <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{competitionName}</span>
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              Documento: {documentName}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-xs">
          
          {/* PASO 1: NÚMERO DE MESA */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                <span>1. Selecciona tu Mesa:</span>
              </label>
              <span className="text-[10px] text-slate-500">Número de puesto o función</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 gap-2">
              {PRESET_TABLES.map((t) => {
                const isSelected = !isCustomTable && selectedTable === t.table;
                return (
                  <button
                    type="button"
                    key={t.table}
                    onClick={() => {
                      setSelectedTable(t.table);
                      setIsCustomTable(false);
                    }}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950 font-bold ring-2 ring-emerald-500/30 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-base shrink-0">{t.icon}</span>
                    <div className="truncate">
                      <div className="font-bold text-xs truncate">{t.table}</div>
                      <div className="text-[10px] text-slate-500 font-normal truncate">{t.detail}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom Table Input */}
            <div className="pt-1">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="custom_table_check"
                  checked={isCustomTable}
                  onChange={(e) => setIsCustomTable(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label
                  htmlFor="custom_table_check"
                  className="font-medium text-slate-700 cursor-pointer text-xs"
                >
                  Escribir otro número de mesa personalizado
                </label>
              </div>

              {isCustomTable && (
                <div className="mt-2 animate-in fade-in duration-150">
                  <input
                    type="text"
                    value={customTable}
                    onChange={(e) => setCustomTable(e.target.value)}
                    placeholder="Ej. Mesa 5, Mesa VIP, Módulo Salida..."
                    className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
                    autoFocus
                  />
                </div>
              )}
            </div>
          </div>

          {/* PASO 2: NOMBRE DEL CAPTURADOR (AL LADO DE LA MESA) */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-emerald-600" />
                <span>2. Nombre del Capturador:</span>
              </label>
              {currentUser?.displayName && (
                <button
                  type="button"
                  onClick={() => setCapturerName(currentUser.displayName || '')}
                  className="text-[11px] text-blue-600 hover:underline font-semibold"
                >
                  Usar: {currentUser.displayName}
                </button>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                value={capturerName}
                onChange={(e) => setCapturerName(e.target.value)}
                placeholder="Ej. Ramón Meza"
                maxLength={40}
                className="w-full bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:bg-white rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 font-semibold focus:outline-none transition shadow-inner"
              />
              <Edit3 className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            </div>
            <p className="text-[11px] text-slate-500">
              Tu nombre se mostrará junto al número de mesa para saber quién está entregando cada kit y en el chat en vivo.
            </p>
          </div>

          {/* VISTA PREVIA RESULTANTE */}
          <div className="bg-gradient-to-r from-slate-900 to-blue-950 text-white rounded-2xl p-3.5 border border-slate-800 shadow-md">
            <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
              Vista previa de tu identificación:
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="bg-emerald-500 text-slate-950 font-black px-2.5 py-0.5 rounded-lg text-xs uppercase tracking-wider">
                {activeTable}
              </span>
              <span className="text-sm font-bold text-white">
                {activeCapturer || <span className="text-slate-400 italic font-normal">Sin nombre asignado</span>}
              </span>
            </div>
            <p className="text-[10px] text-emerald-400/90 mt-1.5">
              ✓ Visible en el menú superior, en cada entrega del historial y en el chat.
            </p>
          </div>

          {/* Direct Access Notification */}
          <div className="pt-1 flex items-center justify-between text-slate-600 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <span className="flex items-center gap-1.5 text-slate-700 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Acceso directo colaborativo activo (Sin necesidad de cuenta Google)</span>
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto text-slate-600 hover:text-slate-900 font-semibold py-2 px-3 text-xs cursor-pointer order-2 sm:order-1 text-center"
          >
            Solo ver datos (sin registrar nombre)
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="w-full sm:w-auto bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-bold py-2.5 px-6 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-700/20 active:scale-95 transition cursor-pointer order-1 sm:order-2"
          >
            <span>Confirmar Identificación y Entrar</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
