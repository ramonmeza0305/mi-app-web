import React, { useState, useRef } from 'react';
import {
  FileSpreadsheet,
  FileText,
  UploadCloud,
  FileDown,
  CheckCircle2,
  AlertTriangle,
  X,
  ArrowRight,
  Sparkles,
  Info,
  Check,
  RefreshCw,
  Bot,
  Loader2,
  Image as ImageIcon,
  Trash2,
  Edit2,
  ClipboardPaste,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Athlete } from '../App';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventName: string;
  eventId: string;
  eventDistances?: string[];
  existingAthletes?: Athlete[];
  onImportSuccess: (importedAthletes: Athlete[], mode: 'replace' | 'append') => void;
}

interface ColumnMapping {
  num: string;
  name: string;
  paterno: string;
  materno: string;
  dist: string;
  cat: string;
  age: string;
  sex: string;
  team: string;
  city: string;
  emergency: string;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  eventName,
  eventId,
  eventDistances = ['5K', '10K'],
  existingAthletes = [],
  onImportSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState<'excel' | 'pdf' | 'image' | null>(null);
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiStatusText, setAiStatusText] = useState('');
  const [aiExtractedAthletes, setAiExtractedAthletes] = useState<Athlete[]>([]);

  // Text paste state
  const [pastedText, setPastedText] = useState('');

  // Excel / CSV fallback mapping states
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawData, setRawData] = useState<any[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    num: '',
    name: '',
    paterno: '',
    materno: '',
    dist: '',
    cat: '',
    age: '',
    sex: '',
    team: '',
    city: '',
    emergency: '',
  });

  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Auto-detect columns based on common patterns in sports timing spreadsheets
  const autoDetectMapping = (headers: string[]): ColumnMapping => {
    const map: ColumnMapping = {
      num: '',
      name: '',
      paterno: '',
      materno: '',
      dist: '',
      cat: '',
      age: '',
      sex: '',
      team: '',
      city: '',
      emergency: '',
    };

    const findMatch = (regexList: RegExp[]) => {
      for (const rx of regexList) {
        const found = headers.find((h) => rx.test(h.trim().toLowerCase()));
        if (found) return found;
      }
      return '';
    };

    map.num = findMatch([
      /^(?:num|numero|número|dorsal|bib|id|no)$/i,
      /(?:numero|número|dorsal|bib)/i,
    ]);

    map.name = findMatch([
      /^(?:nombre|nombres|atleta|corredor|participante|name|first\s*name)$/i,
      /(?:nombre|atleta)/i,
    ]);

    map.paterno = findMatch([
      /^(?:paterno|apellido\s*paterno|apellidos|apellido|primer\s*apellido|last\s*name)$/i,
      /(?:paterno|apellido)/i,
    ]);

    map.materno = findMatch([
      /^(?:materno|apellido\s*materno|segundo\s*apellido)$/i,
      /(?:materno)/i,
    ]);

    map.dist = findMatch([
      /^(?:dist|distancia|modalidad|prueba|evento|carrera)$/i,
      /(?:distancia|modalidad)/i,
    ]);

    map.cat = findMatch([
      /^(?:cat|categoria|categoría|division|división|grupo)$/i,
      /(?:categoria|categoría)/i,
    ]);

    map.age = findMatch([/^(?:edad|age|años)$/i]);

    map.sex = findMatch([/^(?:sexo|rama|genero|género|sex|gender)$/i]);

    map.team = findMatch([/^(?:equipo|club|team|patrocinio)$/i]);

    map.city = findMatch([/^(?:ciudad|municipio|origen|estado|city)$/i]);

    map.emergency = findMatch([
      /^(?:emergencia|contacto|contacto\s*emergencia|telefono|teléfono|emergency)$/i,
      /(?:emergencia|contacto)/i,
    ]);

    return map;
  };

  // Convert File to Base64
  const fileToBase64 = (fileObj: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(fileObj);
    });
  };

  // Process selected file (Excel, CSV, PDF, Image)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setErrorMsg(null);
    setSuccessNotice(null);
    setFile(selected);
    setFileName(selected.name);
    setAiExtractedAthletes([]);
    setRawHeaders([]);
    setRawData([]);

    const lowerName = selected.name.toLowerCase();
    const isPdf = selected.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isImage = selected.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(lowerName);
    const isExcelOrCsv = /\.(xlsx|xls|csv)$/i.test(lowerName);

    if (isPdf || isImage) {
      setFileType(isPdf ? 'pdf' : 'image');
      await processDocumentWithAi(selected, isPdf ? 'application/pdf' : selected.type || 'image/jpeg');
    } else if (isExcelOrCsv) {
      setFileType('excel');
      processExcelOrCsv(selected);
    } else {
      setErrorMsg('Formato no reconocido. Sube archivos .xlsx, .xls, .csv, .pdf o imágenes (.png, .jpg).');
    }
  };

  // Process PDF or Image with Gemini AI
  const processDocumentWithAi = async (fileObj: File, mimeType: string) => {
    setIsAiProcessing(true);
    setAiStatusText(
      mimeType.includes('pdf')
        ? '🤖 Analizando documento PDF con Gemini 3.8 Flash...'
        : '🤖 Extrayendo atletas de imagen con Visión Artificial...'
    );

    try {
      const base64Data = await fileToBase64(fileObj);
      setAiStatusText('✨ Extrayendo dorsales, nombres, distancias y categorías...');

      const response = await fetch('/api/ai/parse-document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          base64Data,
          mimeType,
          fileName: fileObj.name,
          promptContext: `Evento: ${eventName}. Distancias del evento: ${eventDistances.join(', ')}`,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'No se pudo procesar el documento con IA.');
      }

      if (!result.athletes || result.athletes.length === 0) {
        throw new Error('La IA no encontró registros de atletas en el documento.');
      }

      const parsed: Athlete[] = result.athletes.map((a: any, idx: number) => ({
        id: a.num || (idx + 1),
        num: a.num || (idx + 1),
        name: a.name || '',
        paterno: a.paterno || '',
        materno: a.materno || '',
        dist: a.dist || eventDistances[0] || 'General',
        cat: a.cat || 'General',
        age: a.age || 0,
        sex: a.sex || '',
        team: a.team || '',
        city: a.city || '',
        emergency: a.emergency || '',
        delivered: false,
      }));

      setAiExtractedAthletes(parsed);
      setSuccessNotice(`¡Éxito! Gemini IA extrajo ${parsed.length} atletas del documento.`);
    } catch (err: any) {
      console.error('AI document parsing error:', err);
      setErrorMsg(err?.message || 'Error al procesar el archivo con IA.');
    } finally {
      setIsAiProcessing(false);
      setAiStatusText('');
    }
  };

  // Process text pasted directly (PDF text / plain list)
  const handleParsePastedText = async () => {
    if (!pastedText.trim()) {
      setErrorMsg('Ingresa o pega el texto o listado para analizar.');
      return;
    }

    setErrorMsg(null);
    setSuccessNotice(null);
    setIsAiProcessing(true);
    setAiStatusText('🤖 Gemini 3.8 Flash analizando texto estructurado / no estructurado...');

    try {
      const response = await fetch('/api/ai/parse-document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          textContent: pastedText,
          promptContext: `Evento: ${eventName}. Distancias del evento: ${eventDistances.join(', ')}`,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || 'No se pudo interpretar el texto con IA.');
      }

      if (!result.athletes || result.athletes.length === 0) {
        throw new Error('La IA no detectó atletas válidos en el texto ingresado.');
      }

      const parsed: Athlete[] = result.athletes.map((a: any, idx: number) => ({
        id: a.num || (idx + 1),
        num: a.num || (idx + 1),
        name: a.name || '',
        paterno: a.paterno || '',
        materno: a.materno || '',
        dist: a.dist || eventDistances[0] || 'General',
        cat: a.cat || 'General',
        age: a.age || 0,
        sex: a.sex || '',
        team: a.team || '',
        city: a.city || '',
        emergency: a.emergency || '',
        delivered: false,
      }));

      setAiExtractedAthletes(parsed);
      setFileName('Texto copiado / Lista pegada');
      setFileType('pdf');
      setSuccessNotice(`¡Éxito! Gemini IA identificó y estructuró ${parsed.length} atletas.`);
    } catch (err: any) {
      console.error('Text parsing error:', err);
      setErrorMsg(err?.message || 'Error interpretando el texto.');
    } finally {
      setIsAiProcessing(false);
      setAiStatusText('');
    }
  };

  // Parse Excel or CSV locally
  const processExcelOrCsv = (selected: File) => {
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json: any[] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (!json || json.length < 2) {
          setErrorMsg('El archivo no contiene filas de datos suficientes.');
          return;
        }

        const headers: string[] = json[0].map((h: any) => String(h || '').trim());
        const rows = json.slice(1).filter((r) => r.some((c: any) => c != null && c !== ''));

        setRawHeaders(headers);
        setRawData(rows);

        const detected = autoDetectMapping(headers);
        setMapping(detected);
      } catch (err: any) {
        console.error('Error parsing Excel:', err);
        setErrorMsg('Error al leer el archivo. Asegúrate de que sea un archivo Excel (.xlsx, .xls) o .csv válido.');
      }
    };

    reader.readAsBinaryString(selected);
  };

  // Generate and download template
  const downloadTemplate = () => {
    const templateContent = [
      'Dorsal,Nombre,Apellido Paterno,Apellido Materno,Distancia,Categoría,Edad,Sexo,Equipo,Ciudad,Contacto Emergencia',
      '1,Axel Abraham,Flores,González,Triatlón Individual,Varonil 18-24,24,M,Op Training,Tepic,Ivette Gonzalez 3111234567',
      '2,José Miguel,Maciel,Santos,Triatlón Individual,Varonil 18-24,23,M,Club TRIJEX,Xalisco,Pedro Maciel 3119876543',
      '3,María Fernanda,López,Díaz,Triatlón Sprint,Femenil 25-29,27,F,Titanes,Guadalajara,Rosa Díaz 3312345678',
      '4,Roberto Carlos,Vega,Pérez,Triatlón Olímpico,Varonil 30-34,32,M,Corredores Nayarit,Tepic,Laura Vega 3115556677',
    ].join('\n');

    const blob = new Blob([templateContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Plantilla_Oficial_Inscritos_${eventName.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Confirm import from Excel Mapping
  const handleConfirmExcelImport = () => {
    if (!mapping.num || !mapping.name) {
      setErrorMsg('Debes asignar al menos las columnas de "Dorsal / Número" y "Nombre".');
      return;
    }

    setIsProcessing(true);

    try {
      const numIdx = rawHeaders.indexOf(mapping.num);
      const nameIdx = rawHeaders.indexOf(mapping.name);
      const patIdx = mapping.paterno ? rawHeaders.indexOf(mapping.paterno) : -1;
      const matIdx = mapping.materno ? rawHeaders.indexOf(mapping.materno) : -1;
      const distIdx = mapping.dist ? rawHeaders.indexOf(mapping.dist) : -1;
      const catIdx = mapping.cat ? rawHeaders.indexOf(mapping.cat) : -1;
      const ageIdx = mapping.age ? rawHeaders.indexOf(mapping.age) : -1;
      const sexIdx = mapping.sex ? rawHeaders.indexOf(mapping.sex) : -1;
      const teamIdx = mapping.team ? rawHeaders.indexOf(mapping.team) : -1;
      const cityIdx = mapping.city ? rawHeaders.indexOf(mapping.city) : -1;
      const emIdx = mapping.emergency ? rawHeaders.indexOf(mapping.emergency) : -1;

      const baseStartId = importMode === 'append' ? existingAthletes.length + 1 : 1;
      const imported: Athlete[] = [];

      rawData.forEach((row, idx) => {
        const rawNum = row[numIdx];
        const parsedNum = parseInt(String(rawNum || '').replace(/\D/g, ''), 10) || baseStartId + idx;

        if (isNaN(parsedNum) && !row[nameIdx]) return;

        const athleteName = String(row[nameIdx] || '').trim();
        if (!athleteName) return;

        const pat = patIdx !== -1 ? String(row[patIdx] || '').trim() : '';
        const mat = matIdx !== -1 ? String(row[matIdx] || '').trim() : '';
        const dist = distIdx !== -1 ? String(row[distIdx] || '').trim() : eventDistances[0] || 'General';
        const cat = catIdx !== -1 ? String(row[catIdx] || '').trim() : 'General';
        const age = ageIdx !== -1 ? parseInt(String(row[ageIdx] || '0'), 10) || 0 : 0;
        const sex = sexIdx !== -1 ? String(row[sexIdx] || '').trim().substring(0, 1).toUpperCase() : '';
        const team = teamIdx !== -1 ? String(row[teamIdx] || '').trim() : '';
        const city = cityIdx !== -1 ? String(row[cityIdx] || '').trim() : '';
        const emergency = emIdx !== -1 ? String(row[emIdx] || '').trim() : '';

        imported.push({
          id: parsedNum,
          num: parsedNum,
          name: athleteName,
          paterno: pat,
          materno: mat,
          dist: dist || 'General',
          cat: cat || 'General',
          age: age || 0,
          sex: sex || '',
          team: team || '',
          city: city || '',
          emergency: emergency || '',
          delivered: false,
        });
      });

      if (imported.length === 0) {
        setErrorMsg('No se detectaron registros válidos en las columnas seleccionadas.');
        setIsProcessing(false);
        return;
      }

      imported.sort((a, b) => a.num - b.num);
      onImportSuccess(imported, importMode);
      onClose();
    } catch (err: any) {
      console.error('Import confirmation error:', err);
      setErrorMsg('Ocurrió un error al procesar los datos: ' + (err?.message || 'Revisa el archivo'));
    } finally {
      setIsProcessing(false);
    }
  };

  // Confirm import from AI Extracted Athletes
  const handleConfirmAiImport = () => {
    if (aiExtractedAthletes.length === 0) {
      setErrorMsg('No hay atletas extraídos para guardar.');
      return;
    }

    setIsProcessing(true);
    try {
      const sorted = [...aiExtractedAthletes].sort((a, b) => a.num - b.num);
      onImportSuccess(sorted, importMode);
      onClose();
    } catch (err: any) {
      setErrorMsg('Error al guardar atletas: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const removeAiAthlete = (index: number) => {
    setAiExtractedAthletes((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-3 sm:p-5 z-50 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl text-slate-100 overflow-hidden font-sans">
        {/* HEADER */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 px-6 py-4 border-b border-slate-700 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 via-teal-500 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-teal-500/20">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-white tracking-tight">
                  Carga Inteligente de Base de Datos
                </h3>
                <span className="text-[10px] bg-gradient-to-r from-teal-500/20 to-indigo-500/20 text-teal-300 font-bold px-2 py-0.5 rounded-full border border-teal-500/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-teal-400" /> Excel • CSV • PDF • IA
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Evento de destino: <span className="font-semibold text-white">{eventName}</span>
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

        {/* TABS SELECTOR */}
        <div className="flex items-center gap-2 px-6 pt-4 border-b border-slate-800 bg-slate-900/60">
          <button
            onClick={() => setActiveTab('file')}
            className={`pb-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition ${
              activeTab === 'file'
                ? 'border-teal-500 text-teal-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UploadCloud className="w-4 h-4" />
            Subir Archivo (Excel, CSV, PDF, Imagen)
          </button>
          <button
            onClick={() => setActiveTab('text')}
            className={`pb-3 px-3 text-xs font-bold border-b-2 flex items-center gap-2 transition ${
              activeTab === 'text'
                ? 'border-indigo-500 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ClipboardPaste className="w-4 h-4" />
            Pegar Texto / Lista con IA
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs">
          {/* TAB 1: FILE UPLOAD */}
          {activeTab === 'file' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Download Template Card */}
                <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700 flex flex-col justify-between space-y-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1">
                      <FileSpreadsheet className="w-3.5 h-3.5" /> Plantilla Rápida
                    </span>
                    <h4 className="font-bold text-white text-sm mt-1">¿Prefieres formato Excel listo?</h4>
                    <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                      Descarga nuestra plantilla oficial con columnas predefinidas de triatlón y carreras.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={downloadTemplate}
                    className="bg-teal-600/30 hover:bg-teal-600/50 text-teal-300 border border-teal-500/50 font-bold py-2 px-3 rounded-xl transition flex items-center justify-center gap-2 active:scale-95"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>Descargar Plantilla Oficial</span>
                  </button>
                </div>

                {/* Upload Drag & Drop Area */}
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="p-4 rounded-2xl border-2 border-dashed border-slate-700 hover:border-teal-500/80 bg-slate-800/40 hover:bg-slate-800/70 transition cursor-pointer flex flex-col items-center justify-center text-center space-y-2 group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.pdf,image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-10 h-10 rounded-xl bg-slate-800 group-hover:bg-teal-600 text-slate-400 group-hover:text-white flex items-center justify-center transition shadow-inner">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-white group-hover:text-teal-400 transition">
                      {fileName ? fileName : 'Selecciona o arrastra tu archivo'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Formatos: <span className="text-emerald-400 font-semibold">.xlsx, .xls, .csv</span> o detección por IA en <span className="text-indigo-400 font-semibold">.pdf, .jpg, .png</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TEXT PASTE */}
          {activeTab === 'text' && (
            <div className="space-y-3 bg-slate-800/40 p-4 rounded-2xl border border-slate-700">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-white text-sm flex items-center gap-2">
                    <Bot className="w-4 h-4 text-indigo-400" />
                    Pega cualquier lista o texto copiado de un PDF o web
                  </h4>
                  <p className="text-slate-400 text-xs">
                    Gemini 3.8 Flash extraerá nombres, números, distancias y categorías automáticamente.
                  </p>
                </div>
              </div>
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Ejemplo:
101 | CARLOS ALBERTO RAMIREZ | SPRINT | VARONIL 30-34 | TEPIC RUNNERS
102 | MARIA FERNANDA LOPEZ | OLIMPICO | FEMENIL LIBRE | TITANES CLUB
..."
                rows={6}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-slate-200 font-mono text-xs focus:outline-none focus:border-indigo-500 placeholder-slate-600 resize-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isAiProcessing || !pastedText.trim()}
                  onClick={handleParsePastedText}
                  className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold py-2 px-4 rounded-xl flex items-center gap-2 transition active:scale-95 shadow-lg shadow-indigo-600/30"
                >
                  {isAiProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Analizando con IA...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-indigo-300" />
                      <span>Extraer Atletas con IA</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* AI PROCESSING SPINNER */}
          {isAiProcessing && (
            <div className="p-6 rounded-2xl bg-indigo-950/40 border border-indigo-500/40 flex flex-col items-center justify-center space-y-3 animate-pulse">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600/30 flex items-center justify-center text-indigo-400">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <div className="text-center">
                <p className="font-bold text-white text-sm">{aiStatusText || 'Procesando documento con IA...'}</p>
                <p className="text-indigo-300/80 text-xs mt-1">
                  Gemini 3.8 Flash está leyendo el contenido del documento y mapeando los atletas...
                </p>
              </div>
            </div>
          )}

          {/* SUCCESS NOTICE */}
          {successNotice && (
            <div className="p-3 rounded-xl bg-teal-950/80 border border-teal-500/60 text-teal-200 text-xs flex items-center gap-2.5 animate-in slide-in-from-top-1">
              <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
              <span>{successNotice}</span>
            </div>
          )}

          {/* ERROR ALERT */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/60 text-rose-200 text-xs flex items-center gap-2.5 animate-in slide-in-from-top-1">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* AI EXTRACTED ATHLETES PREVIEW TABLE (FOR PDF / IMAGE / TEXT) */}
          {aiExtractedAthletes.length > 0 && (
            <div className="space-y-3.5 bg-slate-800/60 p-4 sm:p-5 rounded-2xl border border-indigo-500/30 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-black text-white text-sm flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-400" />
                    Padrón Extraído por IA ({aiExtractedAthletes.length} atletas)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Verifica la lista detectada. Puedes eliminar registros o confirmar la importación directa:
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] bg-indigo-500/20 text-indigo-300 font-bold px-2.5 py-1 rounded-lg border border-indigo-500/40">
                    PDF / Visión AI
                  </span>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto border border-slate-700/80 rounded-xl max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-900/90 text-slate-300 sticky top-0 border-b border-slate-700 z-10 font-bold">
                    <tr>
                      <th className="py-2 px-3 w-14"># Dorsal</th>
                      <th className="py-2 px-3">Atleta Completo</th>
                      <th className="py-2 px-3">Distancia</th>
                      <th className="py-2 px-3">Categoría</th>
                      <th className="py-2 px-3">Equipo</th>
                      <th className="py-2 px-3">Ciudad</th>
                      <th className="py-2 px-3 w-10 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium">
                    {aiExtractedAthletes.map((a, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-2 px-3 font-mono font-bold text-amber-400">{a.num}</td>
                        <td className="py-2 px-3 text-white font-semibold">
                          {a.name} {a.paterno} {a.materno}
                        </td>
                        <td className="py-2 px-3 text-cyan-300">{a.dist}</td>
                        <td className="py-2 px-3 text-slate-300">{a.cat}</td>
                        <td className="py-2 px-3 text-slate-400">{a.team || '-'}</td>
                        <td className="py-2 px-3 text-slate-400">{a.city || '-'}</td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => removeAiAthlete(idx)}
                            className="text-slate-500 hover:text-rose-400 p-1 rounded transition"
                            title="Quitar de la lista"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* EXCEL / CSV COLUMN MAPPING (IF EXCEL LOADED) */}
          {rawHeaders.length > 0 && (
            <div className="space-y-3.5 bg-slate-800/50 p-4 sm:p-5 rounded-2xl border border-slate-700">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-white text-sm flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Asignación Inteligente de Columnas ({rawData.length} atletas detectados)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Verifica que las columnas de tu Excel coincidan con los campos de la app:
                  </p>
                </div>
                <span className="font-mono text-[11px] bg-slate-800 text-slate-300 px-2.5 py-1 rounded-lg border border-slate-700">
                  {rawHeaders.length} columnas en archivo
                </span>
              </div>

              {/* Grid of mapping dropdowns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {/* Dorsal / Num */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-amber-300 block">
                    * Dorsal / Número (#):
                  </label>
                  <select
                    value={mapping.num}
                    onChange={(e) => setMapping({ ...mapping, num: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500 font-medium"
                  >
                    <option value="">-- Seleccionar --</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Nombre */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-emerald-300 block">
                    * Nombre(s):
                  </label>
                  <select
                    value={mapping.name}
                    onChange={(e) => setMapping({ ...mapping, name: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500 font-medium"
                  >
                    <option value="">-- Seleccionar --</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Apellido Paterno */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">
                    Apellido Paterno:
                  </label>
                  <select
                    value={mapping.paterno}
                    onChange={(e) => setMapping({ ...mapping, paterno: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Opcional / Incluido en nombre)</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Apellido Materno */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">
                    Apellido Materno:
                  </label>
                  <select
                    value={mapping.materno}
                    onChange={(e) => setMapping({ ...mapping, materno: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Opcional / Vacío)</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Distancia / Modalidad */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">
                    Distancia / Prueba:
                  </label>
                  <select
                    value={mapping.dist}
                    onChange={(e) => setMapping({ ...mapping, dist: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Predeterminada: {eventDistances[0] || 'General'})</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Categoría */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">
                    Categoría:
                  </label>
                  <select
                    value={mapping.cat}
                    onChange={(e) => setMapping({ ...mapping, cat: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Predeterminada: General)</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Edad */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">Edad:</label>
                  <select
                    value={mapping.age}
                    onChange={(e) => setMapping({ ...mapping, age: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Opcional)</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sexo */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">Sexo / Rama:</label>
                  <select
                    value={mapping.sex}
                    onChange={(e) => setMapping({ ...mapping, sex: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Opcional)</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Equipo */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-300 block">Club / Equipo:</label>
                  <select
                    value={mapping.team}
                    onChange={(e) => setMapping({ ...mapping, team: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="">(Opcional)</option>
                    {rawHeaders.map((h, i) => (
                      <option key={i} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: MODE SELECTOR (Only when data is ready) */}
          {(rawHeaders.length > 0 || aiExtractedAthletes.length > 0) && (
            <div className="p-4 rounded-2xl bg-slate-800/40 border border-slate-700 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Modo de Inserción en {eventName}
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  onClick={() => setImportMode('replace')}
                  className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition ${
                    importMode === 'replace'
                      ? 'bg-amber-500/10 border-amber-500/50 text-amber-200'
                      : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name="importMode"
                    value="replace"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="mt-1 text-amber-500 focus:ring-amber-400"
                  />
                  <div>
                    <span className="font-bold text-white block">Reemplazar Padrón Completo</span>
                    <span className="text-[11px] text-slate-400 leading-tight block mt-0.5">
                      Borra los inscritos anteriores de esta carrera y carga exclusivamente los nuevos.
                    </span>
                  </div>
                </label>

                <label
                  onClick={() => setImportMode('append')}
                  className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition ${
                    importMode === 'append'
                      ? 'bg-teal-500/10 border-teal-500/50 text-teal-200'
                      : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <input
                    type="radio"
                    name="importMode"
                    value="append"
                    checked={importMode === 'append'}
                    onChange={() => setImportMode('append')}
                    className="mt-1 text-teal-500 focus:ring-teal-400"
                  />
                  <div>
                    <span className="font-bold text-white block">Agregar a los Existentes</span>
                    <span className="text-[11px] text-slate-400 leading-tight block mt-0.5">
                      Conserva los atletas ya registrados y añade estos nuevos dorsales al final.
                    </span>
                  </div>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="bg-slate-900 border-t border-slate-800 px-6 py-4 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition font-medium"
          >
            Cancelar
          </button>

          {aiExtractedAthletes.length > 0 ? (
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleConfirmAiImport}
              className="bg-gradient-to-r from-teal-500 to-indigo-600 hover:from-teal-400 hover:to-indigo-500 disabled:opacity-50 text-white font-black py-2.5 px-6 rounded-xl shadow-lg shadow-indigo-600/30 flex items-center gap-2 transition active:scale-95"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Guardando Atletas...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Guardar {aiExtractedAthletes.length} Atletas Extraídos por IA</span>
                </>
              )}
            </button>
          ) : rawHeaders.length > 0 ? (
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleConfirmExcelImport}
              className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 disabled:opacity-50 text-white font-black py-2.5 px-6 rounded-xl shadow-lg shadow-teal-600/30 flex items-center gap-2 transition active:scale-95"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Importando Atletas...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Confirmar e Importar Excel ({rawData.length})</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-xs text-slate-500">Selecciona un archivo o pega el listado para continuar</span>
          )}
        </div>
      </div>
    </div>
  );
};
