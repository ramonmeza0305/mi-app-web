import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { initializeApp } from 'firebase/app';
import {
  initializeFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  onSnapshot
} from 'firebase/firestore';

import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Support large PDF and image uploads for AI extraction
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Initialize Google Gemini AI client
const geminiApiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;
if (geminiApiKey) {
  aiClient = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
} else {
  console.warn('[Server] GEMINI_API_KEY is not defined. AI document parsing will be unavailable.');
}

// Initialize server-side Firebase connection
const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const fbApp = initializeApp(firebaseConfig, 'server-firestore-app');
const fbDb = initializeFirestore(
  fbApp,
  { experimentalForceLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);

// High-speed in-memory cache directly synced on Google Cloud
let cachedAthletes: any[] = [];
let cachedChat: any[] = [];
let cachedMeta: any = null;

async function startServerSync() {
  try {
    const snap = await getDocs(collection(fbDb, 'athletes'));
    if (snap.docs.length > 0) {
      cachedAthletes = snap.docs.map(d => ({ ...d.data(), id: Number(d.data().id ?? d.id) }));
      cachedAthletes.sort((a, b) => a.num - b.num);
      console.log(`[Server] Synced ${cachedAthletes.length} athletes (${cachedAthletes.filter(a => a.delivered).length} delivered)`);
    }
  } catch (err) {
    console.error('[Server] Init athletes error:', err);
  }

  // Live onSnapshot listener on the server
  onSnapshot(collection(fbDb, 'athletes'), snap => {
    cachedAthletes = snap.docs.map(d => ({ ...d.data(), id: Number(d.data().id ?? d.id) }));
    cachedAthletes.sort((a, b) => a.num - b.num);
  }, err => console.error('[Server] onSnapshot athletes error:', err));

  onSnapshot(collection(fbDb, 'chat_messages'), snap => {
    const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    msgs.sort((a: any, b: any) => (a.timestampMs || 0) - (b.timestampMs || 0));
    cachedChat = msgs;
  }, err => console.error('[Server] onSnapshot chat error:', err));

  onSnapshot(doc(fbDb, 'competition_meta', 'active_competition'), snap => {
    if (snap.exists()) {
      cachedMeta = snap.data();
    }
  }, err => console.error('[Server] onSnapshot meta error:', err));
}

startServerSync();

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// Cache control headers: prevent mobile Safari, Chrome, and WhatsApp webviews from caching HTML
app.use((req, res, next) => {
  if (req.path === '/' || req.path.endsWith('.html') || !path.extname(req.path)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  }
  next();
});

// API: Get live competition config
app.get('/api/competition-config', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (cachedMeta) {
    return res.json({ success: true, config: cachedMeta });
  }
  try {
    const snap = await getDoc(doc(fbDb, 'competition_meta', 'active_competition'));
    if (snap.exists()) {
      cachedMeta = snap.data();
      return res.json({ success: true, config: cachedMeta });
    }
    res.json({ success: true, config: null });
  } catch (err: any) {
    console.error('[Server] API /api/competition-config error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Error fetching meta' });
  }
});

// API: Save competition config
app.post('/api/competition-config', async (req, res) => {
  const newConfig = req.body;
  if (!newConfig || !newConfig.name) {
    return res.status(400).json({ error: 'Missing competition config' });
  }
  cachedMeta = { ...cachedMeta, ...newConfig, updatedAt: new Date().toISOString() };
  try {
    await setDoc(doc(fbDb, 'competition_meta', 'active_competition'), cachedMeta, { merge: true });
    res.json({ success: true, config: cachedMeta });
  } catch (err: any) {
    console.error('[Server] API /api/competition-config POST error:', err);
    res.status(500).json({ error: err?.message || 'Error saving competition meta' });
  }
});

// API: Get all athletes (instant response, zero-CORS, reliable across all mobile networks)
app.get('/api/athletes', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (cachedAthletes.length > 0) {
    const deliveredCount = cachedAthletes.filter(a => a.delivered).length;
    return res.json({ success: true, count: cachedAthletes.length, deliveredCount, athletes: cachedAthletes });
  }

  try {
    const snap = await getDocs(collection(fbDb, 'athletes'));
    cachedAthletes = snap.docs.map(d => ({ ...d.data(), id: Number(d.data().id ?? d.id) }));
    cachedAthletes.sort((a, b) => a.num - b.num);
    const deliveredCount = cachedAthletes.filter(a => a.delivered).length;
    res.json({ success: true, count: cachedAthletes.length, deliveredCount, athletes: cachedAthletes });
  } catch (err: any) {
    console.error('[Server] API /api/athletes error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Error fetching athletes' });
  }
});

// API: Toggle kit delivery
app.post('/api/delivery', async (req, res) => {
  const { id, delivered, deliveredAt, deliveredBy } = req.body;
  if (id === undefined) {
    return res.status(400).json({ error: 'Missing athlete id' });
  }

  // Update in-memory cache immediately
  const athlete = cachedAthletes.find(a => a.id === Number(id));
  if (athlete) {
    athlete.delivered = Boolean(delivered);
    athlete.deliveredAt = deliveredAt || '';
    athlete.deliveredBy = deliveredBy || '';
  }

  try {
    const ref = doc(fbDb, 'athletes', String(id));
    await setDoc(ref, {
      delivered: Boolean(delivered),
      deliveredAt: deliveredAt || '',
      deliveredBy: deliveredBy || '',
    }, { merge: true });

    const deliveredCount = cachedAthletes.filter(a => a.delivered).length;
    res.json({ success: true, id, delivered: Boolean(delivered), deliveredCount });
  } catch (err: any) {
    console.error('[Server] API /api/delivery error:', err);
    res.status(500).json({ error: err?.message || 'Error saving delivery' });
  }
});

// API: Get live chat messages
app.get('/api/chat', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({ success: true, messages: cachedChat });
});

// API: Post chat message
app.post('/api/chat', async (req, res) => {
  const { id, text, senderName, senderRole, senderId, bibNum } = req.body;
  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: 'Missing message text' });
  }

  const msgId = id || `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const payload = {
    text: String(text).trim(),
    senderName: senderName || 'Mesa',
    senderRole: senderRole || 'Entrega',
    senderId: senderId || 'client',
    bibNum: bibNum ?? null,
    timestampMs: Date.now(),
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(fbDb, 'chat_messages', msgId), payload);
    res.json({ success: true, message: { id: msgId, ...payload } });
  } catch (err: any) {
    console.error('[Server] API /api/chat error:', err);
    res.status(500).json({ error: err?.message || 'Error sending chat message' });
  }
});

// API: Parse documents (PDF, images, text) using Gemini 3.8 Flash
app.post('/api/ai/parse-document', async (req, res) => {
  if (!aiClient) {
    return res.status(503).json({
      success: false,
      error: 'Servicio de Inteligencia Artificial no configurado (falta GEMINI_API_KEY).',
    });
  }

  const { base64Data, mimeType, textContent, promptContext } = req.body;
  if (!base64Data && !textContent) {
    return res.status(400).json({ success: false, error: 'Se requiere base64Data o textContent para analizar.' });
  }

  try {
    const parts: any[] = [];

    if (base64Data) {
      // Strip potential data URL prefix (e.g. data:application/pdf;base64,...)
      const cleanedBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, '');
      const validMime = mimeType || 'application/pdf';
      parts.push({
        inlineData: {
          mimeType: validMime,
          data: cleanedBase64,
        },
      });
    }

    if (textContent) {
      parts.push({
        text: `Texto o contenido extraído del documento:\n${textContent}`,
      });
    }

    parts.push({
      text: `Eres un asistente de cronometraje deportivo experto en México y Latinoamérica. Analiza este documento oficial (PDF, imagen, captura o listado de atletas) y extrae TODOS los atletas o participantes inscritos en un arreglo JSON estructurado.
${promptContext ? `Contexto del evento o carrera: ${promptContext}` : ''}

REGLAS DE EXTRACCIÓN:
1. Extrae absolutamente a TODOS los participantes listados en el documento sin omitir a ninguno.
2. Si el número/dorsal ("num") no viene explícito, asígnales números correlativos comenzando en 1 o continuando la secuencia evidente.
3. Separa el nombre propio ("name"), apellido paterno ("paterno") y apellido materno ("materno"). Si vienen juntos en un solo campo (ej: "LÓPEZ QUINTERO JOSÉ MANUEL" o "JOSÉ MANUEL LÓPEZ QUINTERO"), detecta cuál es nombre y cuáles son apellidos correctamente.
4. "dist": Distancia o modalidad (ej. "Triatlón Sprint", "Triatlón Olímpico", "5K", "10K", "21K", "Relevos", "Infantil", etc.).
5. "cat": Categoría (ej. "Varonil 25-29", "Femenil 30-34", "Libre Varonil", "Relevo Mixto", etc.).
6. "age": Edad en número entero. Si no viene especificada, usa 0.
7. "sex": "M" para masculino/hombre/varonil o "F" para femenino/mujer.
8. "team": Nombre del club, equipo deportivo o patrocinador (o cadena vacía "" si no hay).
9. "city": Ciudad, municipio o estado de origen (o cadena vacía "" si no hay).
10. "emergency": Contacto de emergencia con teléfono si está en el documento (o cadena vacía "" si no hay).
Devuelve el JSON con la lista completa de atletas.`
    });

    const response = await aiClient.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: [
        {
          role: 'user',
          parts,
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          description: 'Lista completa de atletas extraídos del documento',
          items: {
            type: Type.OBJECT,
            properties: {
              num: { type: Type.INTEGER, description: 'Número de dorsal o número de participante' },
              name: { type: Type.STRING, description: 'Nombre o nombres de pila' },
              paterno: { type: Type.STRING, description: 'Apellido paterno o primer apellido' },
              materno: { type: Type.STRING, description: 'Apellido materno o segundo apellido (o vacío)' },
              dist: { type: Type.STRING, description: 'Modalidad o distancia de la competencia' },
              cat: { type: Type.STRING, description: 'Categoría oficial' },
              age: { type: Type.INTEGER, description: 'Edad en años' },
              sex: { type: Type.STRING, description: 'M o F' },
              team: { type: Type.STRING, description: 'Club, equipo o patrocinador' },
              city: { type: Type.STRING, description: 'Ciudad o procedencia' },
              emergency: { type: Type.STRING, description: 'Contacto de emergencia y teléfono' },
            },
            required: ['num', 'name', 'dist', 'cat'],
          },
        },
      },
    });

    const rawResponseText = response.text || '[]';
    let extractedAthletes: any[] = [];
    try {
      extractedAthletes = JSON.parse(rawResponseText);
    } catch (parseErr) {
      console.error('[Server] JSON parse error from Gemini response:', parseErr, rawResponseText);
      return res.status(500).json({ success: false, error: 'Error al interpretar la respuesta estructurada de la IA.' });
    }

    const cleanedList = (Array.isArray(extractedAthletes) ? extractedAthletes : []).map((a, idx) => ({
      num: Number(a.num) || (idx + 1),
      name: String(a.name || '').trim(),
      paterno: String(a.paterno || '').trim(),
      materno: String(a.materno || '').trim(),
      dist: String(a.dist || 'General').trim(),
      cat: String(a.cat || 'General').trim(),
      age: Number(a.age) || 0,
      sex: a.sex ? String(a.sex).toUpperCase().charAt(0) : 'M',
      team: String(a.team || '').trim(),
      city: String(a.city || '').trim(),
      emergency: String(a.emergency || '').trim(),
    }));

    res.json({
      success: true,
      count: cleanedList.length,
      athletes: cleanedList,
    });
  } catch (err: any) {
    console.error('[Server] API /api/ai/parse-document error:', err);
    res.status(500).json({
      success: false,
      error: err?.message || 'Error procesando el documento con Inteligencia Artificial.',
    });
  }
});

// Dev vs Prod serving
if (!isProduction) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});
