import React, { useState } from 'react';
import {
  UserPlus,
  X,
  PackageCheck,
  Check,
  Sparkles,
  Phone,
  ShieldCheck,
  Save,
} from 'lucide-react';
import { Athlete } from '../App';

interface ManualAthleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventName: string;
  eventId: string;
  eventDistances?: string[];
  existingAthletes?: Athlete[];
  stationName: string;
  onSaveAthlete: (newAthlete: Athlete) => void;
}

const DEFAULT_CATEGORIES = [
  'Varonil 18-24',
  'Femenil 18-24',
  'Varonil 25-29',
  'Femenil 25-29',
  'Varonil 30-34',
  'Femenil 30-34',
  'Varonil 35-39',
  'Femenil 35-39',
  'Varonil 40-44',
  'Femenil 40-44',
  'Varonil 45-49',
  'Femenil 45-49',
  'Varonil 50-54',
  'Femenil 50-54',
  'Varonil 55 y más',
  'Femenil 55 y más',
  'Relevos Mixtos',
  'Infantil',
  'Libre General',
];

export const ManualAthleteModal: React.FC<ManualAthleteModalProps> = ({
  isOpen,
  onClose,
  eventName,
  eventId,
  eventDistances = ['Triatlón Sprint', 'Triatlón Olímpico', 'Relevos'],
  existingAthletes = [],
  stationName,
  onSaveAthlete,
}) => {
  // Suggest next dorsal number
  const nextSuggestedNum =
    existingAthletes.length > 0
      ? Math.max(...existingAthletes.map((a) => a.num || 0)) + 1
      : 1;

  const [num, setNum] = useState<number | string>(nextSuggestedNum);
  const [name, setName] = useState('');
  const [paterno, setPaterno] = useState('');
  const [materno, setMaterno] = useState('');
  const [dist, setDist] = useState(eventDistances[0] || 'Triatlón Individual');
  const [cat, setCat] = useState('Varonil 25-29');
  const [age, setAge] = useState<number | string>('28');
  const [sex, setSex] = useState<'M' | 'F'>('M');
  const [team, setTeam] = useState('');
  const [city, setCity] = useState('Tepic');
  const [emergency, setEmergency] = useState('');
  const [markAsDeliveredNow, setMarkAsDeliveredNow] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsedNum = typeof num === 'number' ? num : parseInt(num, 10);
    if (isNaN(parsedNum) || parsedNum <= 0) {
      setErrorMsg('Ingresa un número de dorsal válido mayor a 0.');
      return;
    }

    if (!name.trim() || !paterno.trim()) {
      setErrorMsg('Ingresa al menos el nombre y apellido paterno del atleta.');
      return;
    }

    // Check dorsal uniqueness
    const duplicate = existingAthletes.find((a) => a.num === parsedNum);
    if (duplicate) {
      const confirmDup = window.confirm(
        `⚠️ El dorsal #${parsedNum} ya está asignado a ${duplicate.name} ${duplicate.paterno}. ¿Deseas reemplazarlo con este nuevo registro?`
      );
      if (!confirmDup) return;
    }

    const timeStr = markAsDeliveredNow
      ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : undefined;

    const newAthlete: Athlete = {
      id: parsedNum,
      num: parsedNum,
      name: name.trim(),
      paterno: paterno.trim(),
      materno: materno.trim(),
      dist: dist.trim() || 'General',
      cat: cat.trim() || 'General',
      age: typeof age === 'number' ? age : parseInt(age, 10) || 0,
      sex,
      team: team.trim(),
      city: city.trim(),
      emergency: emergency.trim(),
      delivered: markAsDeliveredNow,
      deliveredAt: timeStr,
      deliveredBy: markAsDeliveredNow ? stationName : undefined,
    };

    onSaveAthlete(newAthlete);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-3 sm:p-5 z-50 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl text-slate-100 overflow-hidden font-sans">
        {/* HEADER */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 px-6 py-4 border-b border-slate-700 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-white tracking-tight">
                  Registro Manual de Atleta
                </h3>
                <span className="text-[10px] bg-blue-500/20 text-blue-300 font-bold px-2 py-0.5 rounded-full border border-blue-500/30">
                  Extemporáneo
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Evento: <span className="font-semibold text-white">{eventName}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* FORM BODY */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/60 text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}

          {/* DORSAL & CATEGORY ROW */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="col-span-1">
              <label className="font-bold text-amber-300 block mb-1">
                * # Dorsal (Número):
              </label>
              <input
                type="number"
                required
                min={1}
                max={9999}
                value={num}
                onChange={(e) => setNum(e.target.value)}
                className="w-full bg-slate-800 border border-amber-500/50 rounded-xl px-3 py-2 text-white font-mono font-bold text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="col-span-1">
              <label className="font-semibold text-slate-300 block mb-1">Rama / Sexo:</label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setSex('M')}
                  className={`flex-1 py-2 rounded-xl font-bold transition ${
                    sex === 'M'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  M (Varonil)
                </button>
                <button
                  type="button"
                  onClick={() => setSex('F')}
                  className={`flex-1 py-2 rounded-xl font-bold transition ${
                    sex === 'F'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  F (Femenil)
                </button>
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="font-semibold text-slate-300 block mb-1">Edad:</label>
              <input
                type="number"
                min={5}
                max={99}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* ATHLETE NAMES */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="font-bold text-emerald-300 block mb-1">* Nombre(s):</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Juan Carlos"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500 font-medium"
              />
            </div>

            <div>
              <label className="font-bold text-emerald-300 block mb-1">
                * Apellido Paterno:
              </label>
              <input
                type="text"
                required
                value={paterno}
                onChange={(e) => setPaterno(e.target.value)}
                placeholder="Ej. Gómez"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500 font-medium"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-300 block mb-1">Apellido Materno:</label>
              <input
                type="text"
                value={materno}
                onChange={(e) => setMaterno(e.target.value)}
                placeholder="Ej. Pérez"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* DISTANCE & CATEGORY */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-300 block mb-1">
                Distancia / Modalidad:
              </label>
              <input
                type="text"
                list="modalDistanceList"
                value={dist}
                onChange={(e) => setDist(e.target.value)}
                placeholder="Ej. Triatlón Sprint"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
              <datalist id="modalDistanceList">
                {eventDistances.map((d, i) => (
                  <option key={i} value={d} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="font-semibold text-slate-300 block mb-1">Categoría:</label>
              <input
                type="text"
                list="modalCategoryList"
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                placeholder="Ej. Varonil 25-29"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
              <datalist id="modalCategoryList">
                {DEFAULT_CATEGORIES.map((c, i) => (
                  <option key={i} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          {/* TEAM & CITY */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-300 block mb-1">Equipo / Club:</label>
              <input
                type="text"
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                placeholder="Ej. Club TRIJEX"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-300 block mb-1">Ciudad / Estado:</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ej. Tepic, Nayarit"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* EMERGENCY CONTACT */}
          <div>
            <label className="font-semibold text-slate-300 block mb-1 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-rose-400" />
              Contacto de Emergencia (Nombre y Teléfono):
            </label>
            <input
              type="text"
              value={emergency}
              onChange={(e) => setEmergency(e.target.value)}
              placeholder="Ej. María Gómez (311-123-4567)"
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* DELIVER IMMEDIATELY TOGGLE */}
          <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/40 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-bold text-white text-xs flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4 text-emerald-400" />
                ¿Entregar kit inmediatamente?
              </p>
              <p className="text-[11px] text-slate-400">
                Marca este kit como entregado ahora mismo a nombre de{' '}
                <span className="text-emerald-300 font-semibold">{stationName}</span>.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={markAsDeliveredNow}
                onChange={(e) => setMarkAsDeliveredNow(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>

          {/* FOOTER */}
          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl font-semibold transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-xl transition shadow-lg shadow-blue-900/40 flex items-center gap-2 active:scale-95 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Guardar Atleta en Padrón</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
