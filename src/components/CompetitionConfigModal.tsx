import React, { useState } from 'react';
import {
  X,
  Trophy,
  FileText,
  Database,
  Calendar,
  MapPin,
  Building,
  Save,
  RotateCcw,
  CheckCircle2,
  FileSpreadsheet,
  Cloud,
  Layers,
  ExternalLink,
  Edit3,
  ShieldCheck,
  Info,
} from 'lucide-react';

export interface CompetitionConfig {
  name: string;
  shortName: string;
  subtitle: string;
  documentName: string;
  eventDate: string;
  location: string;
  organizer: string;
  firestoreCollection: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_COMPETITION_CONFIG: CompetitionConfig = {
  name: 'Triatlón Tepic 2026',
  shortName: 'TT2026',
  subtitle: 'Entrega Oficial de Kits, Dorsales y Chips de Cronometraje',
  documentName: 'Ultima_lista_INSCRITOS_TT2026_IMPRIMIR.pdf (Padrón Oficial)',
  eventDate: '15 de Marzo, 2026',
  location: 'Tepic, Nayarit - Parque Metropolitano & Bahía de Matanchén',
  organizer: 'Asociación de Triatlón de Nayarit / Cronometraje Oficial',
  firestoreCollection: 'athletes',
};

interface CompetitionConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: CompetitionConfig;
  onSave: (newConfig: CompetitionConfig) => void;
  totalAthletes: number;
  deliveredCount: number;
  pendingCount: number;
  userEmail?: string | null;
}

export function CompetitionConfigModal({
  isOpen,
  onClose,
  config,
  onSave,
  totalAthletes,
  deliveredCount,
  pendingCount,
  userEmail,
}: CompetitionConfigModalProps) {
  const [formData, setFormData] = useState<CompetitionConfig>(config);
  const [isSavedRecently, setIsSavedRecently] = useState(false);

  // Synchronize internal form data whenever config changes globally
  React.useEffect(() => {
    setFormData(config);
  }, [config]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: CompetitionConfig = {
      ...formData,
      name: formData.name.trim() || DEFAULT_COMPETITION_CONFIG.name,
      shortName: formData.shortName.trim() || DEFAULT_COMPETITION_CONFIG.shortName,
      subtitle: formData.subtitle.trim(),
      documentName: formData.documentName.trim() || DEFAULT_COMPETITION_CONFIG.documentName,
      eventDate: formData.eventDate.trim(),
      location: formData.location.trim(),
      organizer: formData.organizer.trim(),
      updatedAt: new Date().toLocaleString('es-MX'),
      updatedBy: userEmail || 'Mesa de Control Local',
    };
    onSave(updated);
    setIsSavedRecently(true);
    setTimeout(() => {
      setIsSavedRecently(false);
      onClose();
    }, 1200);
  };

  const handleReset = () => {
    if (
      window.confirm(
        '¿Restablecer los datos de la competencia a los valores predeterminados del Triatlón Tepic 2026?'
      )
    ) {
      setFormData(DEFAULT_COMPETITION_CONFIG);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm overflow-y-auto flex items-center justify-center p-3 sm:p-4 md:p-6 animate-fade-in">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-4 flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-blue-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/80 border border-blue-400/40 flex items-center justify-center shadow-inner">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                Datos de la Carrera y Documento Activo
              </h2>
              <p className="text-xs text-blue-200">
                Visualización y edición de la competencia en captura y base de datos
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition"
            title="Cerrar ventana"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informative Diagnostic Banner */}
        <div className="bg-blue-50/80 border-b border-blue-200/80 px-6 py-3 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Info className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              Aquí puedes ver y editar el <strong>nombre de la carrera</strong> y el{' '}
              <strong>documento de trabajo</strong>. Los cambios se reflejan al instante en las
              tarjetas, la barra superior y los reportes oficiales.
            </span>
          </div>
          <a
            href="/assets/aistudio/Ultima_lista_INSCRITOS_TT2026_IMPRIMIR_c77530b6.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 bg-white text-blue-700 hover:text-blue-900 font-semibold px-2.5 py-1 rounded-md border border-blue-200 shadow-xs transition hover:bg-blue-50 text-[11px]"
          >
            <FileText className="w-3.5 h-3.5 text-rose-500" />
            Ver PDF Original de Padrón
            <ExternalLink className="w-3 h-3 text-slate-400" />
          </a>
        </div>

        {/* Database Live Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-6 py-4 bg-slate-50 border-b border-slate-200 text-xs">
          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center gap-1.5 text-slate-500 font-bold uppercase text-[10px]">
              <Database className="w-3.5 h-3.5 text-blue-600" />
              Base de Datos
            </div>
            <div className="text-base font-extrabold text-slate-900 mt-1">Firestore</div>
            <div className="text-[11px] text-slate-500 font-mono">colección: athletes</div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center gap-1.5 text-slate-500 font-bold uppercase text-[10px]">
              <Layers className="w-3.5 h-3.5 text-purple-600" />
              Padrón de Atletas
            </div>
            <div className="text-base font-extrabold text-purple-900 mt-1">
              {totalAthletes} <span className="text-xs font-normal text-slate-500">registros</span>
            </div>
            <div className="text-[11px] text-slate-500">100% cargados</div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 font-bold uppercase text-[10px]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Kits Entregados
            </div>
            <div className="text-base font-extrabold text-emerald-700 mt-1">{deliveredCount}</div>
            <div className="text-[11px] text-emerald-600 font-medium">
              {totalAthletes > 0 ? Math.round((deliveredCount / totalAthletes) * 100) : 0}% avance
            </div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="flex items-center gap-1.5 text-amber-700 font-bold uppercase text-[10px]">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
              Kits Pendientes
            </div>
            <div className="text-base font-extrabold text-amber-800 mt-1">{pendingCount}</div>
            <div className="text-[11px] text-slate-500">Por entregar en mesa</div>
          </div>
        </div>

        {/* Edit Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-blue-600" />
                Nombre Oficial de la Carrera / Competencia
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                placeholder="Ej. Triatlón Tepic 2026"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-semibold"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                Código / Abreviatura
              </label>
              <input
                type="text"
                value={formData.shortName}
                onChange={e => setFormData({ ...formData, shortName: e.target.value })}
                placeholder="Ej. TT2026"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Documento Oficial de Trabajo / Archivo de Base de Datos
            </label>
            <input
              type="text"
              required
              value={formData.documentName}
              onChange={e => setFormData({ ...formData, documentName: e.target.value })}
              placeholder="Ej. Ultima_lista_INSCRITOS_TT2026_IMPRIMIR.pdf o padrón importado"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-medium"
            />
            <p className="text-[11px] text-slate-500">
              Este es el nombre del documento con el que están capturando y cotejando la base de
              datos.
            </p>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700">Subtítulo o Módulo del Evento</label>
            <input
              type="text"
              value={formData.subtitle}
              onChange={e => setFormData({ ...formData, subtitle: e.target.value })}
              placeholder="Ej. Entrega Oficial de Kits, Dorsales y Chips de Cronometraje"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Fecha del Evento / Jornada
              </label>
              <input
                type="text"
                value={formData.eventDate}
                onChange={e => setFormData({ ...formData, eventDate: e.target.value })}
                placeholder="Ej. 15 de Marzo, 2026"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                Sede / Locación
              </label>
              <input
                type="text"
                value={formData.location}
                onChange={e => setFormData({ ...formData, location: e.target.value })}
                placeholder="Ej. Tepic, Nayarit - Parque Metropolitano"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Building className="w-3.5 h-3.5 text-slate-600" />
              Organizador / Cronometraje Oficial
            </label>
            <input
              type="text"
              value={formData.organizer}
              onChange={e => setFormData({ ...formData, organizer: e.target.value })}
              placeholder="Ej. Asociación de Triatlón de Nayarit / Cronometraje Oficial"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          {config.updatedAt && (
            <p className="text-[11px] text-slate-400 italic">
              Última actualización: {config.updatedAt} por {config.updatedBy || 'Mesa de Control'}
            </p>
          )}

          {/* Action Buttons */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              Restablecer Predeterminados (TT2026)
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition border border-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition shadow-sm flex items-center gap-2 active:scale-95"
              >
                {isSavedRecently ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    <span>¡Guardado y Sincronizado!</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Guardar y Aplicar Cambios</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
