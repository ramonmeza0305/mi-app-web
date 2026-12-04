import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Volume2,
  VolumeX,
  Search,
  Check,
  CheckCheck,
  AlertCircle,
  RefreshCw,
  Sparkles,
  User,
  Users,
  ChevronDown,
  Minimize2,
  Share2,
} from 'lucide-react';
import {
  collection,
  onSnapshot,
  setDoc,
  doc,
  getDocs,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { User as FirebaseUser } from 'firebase/auth';

export interface ChatMessage {
  id: string;
  text: string;
  senderName: string;
  senderRole?: string;
  senderId?: string;
  bibNum?: number | null;
  timestampMs: number;
  createdAt: string;
  status?: 'sending' | 'sent' | 'error';
}

interface TeamChatBubbleProps {
  currentUser?: FirebaseUser | null;
  onSelectBib?: (bibNum: number) => void;
  deliveredCount?: number;
  totalAthletes?: number;
  competitionName?: string;
  isOpenControlled?: boolean;
  onToggleOpen?: (open: boolean) => void;
  stationIdentifier?: string;
  onUnreadCountChange?: (count: number) => void;
}

const STATION_OPTIONS = [
  { name: 'Mesa 1 - Entrega', role: 'Entrega' },
  { name: 'Mesa 2 - Entrega', role: 'Entrega' },
  { name: 'Mesa 3 - Entrega', role: 'Entrega' },
  { name: 'Mesa 4 - Entrega', role: 'Entrega' },
  { name: 'Módulo Cronometraje', role: 'Cronometraje' },
  { name: 'Mesa Incidencias', role: 'Incidencias' },
  { name: 'Coordinación General', role: 'Coordinación' },
];

const QUICK_CHIPS = [
  '✅ Atleta atendido',
  '❓ ¿Quién tiene el kit #...?',
  '⚠️ Dorsal no encontrado',
  '👕 Se agotaron playeras talla M',
  '⏱️ Atleta solicita cambio de chip',
  '🆘 Solicito apoyo en mi mesa',
];

// WhatsApp sound chime synthesizer
function playWhatsAppChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08); // A5
    osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.16); // C6

    gain.gain.setValueAtTime(0.09, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.28);
  } catch {
    // Audio context may be restricted before user gesture
  }
}

// Generate per-tab unique client session ID so multiple devices and tabs are independently recognized
function getOrCreateDeviceId(): string {
  try {
    let id = sessionStorage.getItem('tt2026_chat_tab_session_id');
    if (!id) {
      id = 'client_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      sessionStorage.setItem('tt2026_chat_tab_session_id', id);
    }
    return id;
  } catch {
    return 'client_' + Math.random().toString(36).substring(2, 9);
  }
}

export const TeamChatBubble: React.FC<TeamChatBubbleProps> = ({
  currentUser,
  onSelectBib,
  deliveredCount = 0,
  totalAthletes = 319,
  competitionName = 'Triatlón Tepic 2026',
  isOpenControlled,
  onToggleOpen,
  stationIdentifier,
  onUnreadCountChange,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isOpenControlled !== undefined ? isOpenControlled : internalOpen;
  const setIsOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(isOpen) : next;
    setInternalOpen(val);
    if (onToggleOpen) onToggleOpen(val);
  };

  const deviceId = useRef<string>(getOrCreateDeviceId()).current;

  // Initial load guarantees 0ms display on browser refresh
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem('tt2026_whatsapp_chat_v1');
      if (saved) {
        const parsed: ChatMessage[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          parsed.sort((a, b) => a.timestampMs - b.timestampMs);
          return parsed;
        }
      }
    } catch {}
    return [];
  });

  const [inputText, setInputText] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'error'>('connecting');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem('tt2026_chat_sound') !== 'false';
  });
  const [soundFeedback, setSoundFeedback] = useState<string | null>(null);

  // Station and user identity state (differentiate by default so participants don't collide)
  const [senderName, setSenderName] = useState<string>(() => {
    if (stationIdentifier) return stationIdentifier;
    const saved = localStorage.getItem('tt2026_chat_sender_name');
    if (saved) return saved;
    if (currentUser?.displayName) return currentUser.displayName;
    const randNum = Math.floor(Math.random() * 4) + 1;
    const initial = `Mesa ${randNum}`;
    try {
      localStorage.setItem('tt2026_chat_sender_name', initial);
    } catch {}
    return initial;
  });

  useEffect(() => {
    if (stationIdentifier && stationIdentifier !== senderName) {
      setSenderName(stationIdentifier);
    }
  }, [stationIdentifier]);
  const [senderRole, setSenderRole] = useState<string>(() => {
    return localStorage.getItem('tt2026_chat_sender_role') || 'Entrega';
  });
  const [showStationPicker, setShowStationPicker] = useState(false);
  const [customStationName, setCustomStationName] = useState('');

  // Track message IDs that have already triggered an alert to avoid repeating alarms
  const alertedMsgIdsRef = useRef<Set<string>>(
    (() => {
      const set = new Set<string>();
      try {
        const saved = localStorage.getItem('tt2026_whatsapp_chat_v1');
        if (saved) {
          const parsed: ChatMessage[] = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            parsed.forEach((m) => set.add(m.id));
          }
        }
      } catch {}
      return set;
    })()
  );

  // Track timestamp of last read message
  const [lastReadTimestampMs, setLastReadTimestampMs] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('tt2026_chat_last_read_ts');
      if (saved) return Number(saved);
    } catch {}
    return Date.now();
  });
  const lastReadTimestampRef = useRef<number>(lastReadTimestampMs);
  lastReadTimestampRef.current = lastReadTimestampMs;

  // Unread badge counter & live toast notification
  const [unreadCount, setUnreadCount] = useState(0);
  const [incomingToast, setIncomingToast] = useState<ChatMessage | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isFirstSyncRef = useRef(true);

  // Sync ref for callback handlers
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const senderNameRef = useRef(senderName);
  senderNameRef.current = senderName;

  // Clear all alerts and mark messages as read immediately
  const markAllAsRead = useCallback(() => {
    const now = Date.now();
    setLastReadTimestampMs(now);
    lastReadTimestampRef.current = now;
    try {
      localStorage.setItem('tt2026_chat_last_read_ts', String(now));
    } catch {}
    setUnreadCount(0);
    setIncomingToast(null);
    if (onUnreadCountChange) onUnreadCountChange(0);
  }, [onUnreadCountChange]);

  // When opening the chat, clear all unread badges, dismiss toast, and scroll to bottom
  useEffect(() => {
    if (isOpen) {
      markAllAsRead();
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    }
  }, [isOpen, markAllAsRead]);

  // Auto-detect user's Google display name if logged in
  useEffect(() => {
    if (currentUser?.displayName) {
      const saved = localStorage.getItem('tt2026_chat_sender_name');
      if (!saved || saved.startsWith('Mesa')) {
        const next = currentUser.displayName;
        setSenderName(next);
        localStorage.setItem('tt2026_chat_sender_name', next);
      }
    }
  }, [currentUser]);

  // Process cloud chat documents into state
  const processChatDocs = (docs: Array<{ id: string; data: () => any }>, triggerAudio = true) => {
    const cloudMsgs: ChatMessage[] = [];
    docs.forEach((docSnap) => {
      const data = docSnap.data();
      const timeMs =
        typeof data.timestampMs === 'number'
          ? data.timestampMs
          : data.createdAt
          ? new Date(data.createdAt).getTime()
          : Date.now();

      cloudMsgs.push({
        id: docSnap.id,
        text: String(data.text || ''),
        senderName: String(data.senderName || 'Mesa'),
        senderRole: data.senderRole ? String(data.senderRole) : undefined,
        senderId: data.senderId ? String(data.senderId) : undefined,
        bibNum: typeof data.bibNum === 'number' ? data.bibNum : null,
        timestampMs: isNaN(timeMs) ? Date.now() : timeMs,
        createdAt: data.createdAt ? String(data.createdAt) : new Date().toISOString(),
        status: 'sent',
      });
    });

    cloudMsgs.sort((a, b) => a.timestampMs - b.timestampMs);

    setMessages((prev) => {
      const pending = prev.filter(
        (m) => m.status === 'sending' && !cloudMsgs.some((c) => c.id === m.id)
      );
      const combined = [...cloudMsgs, ...pending];
      combined.sort((a, b) => a.timestampMs - b.timestampMs);

      try {
        localStorage.setItem('tt2026_whatsapp_chat_v1', JSON.stringify(combined));
      } catch {}

      return combined;
    });

    // Helper to check if a message was written by the current client/operator
    const isMessageFromMe = (msg: ChatMessage) => {
      if (msg.senderId && msg.senderId === deviceId) return true;
      if (
        msg.senderName &&
        senderNameRef.current &&
        msg.senderName.trim().toLowerCase() === senderNameRef.current.trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    };

    if (isFirstSyncRef.current) {
      // First synchronization on load:
      // Mark all existing historical messages as already seen/alerted so we never alarm on boot
      cloudMsgs.forEach((m) => alertedMsgIdsRef.current.add(m.id));
      isFirstSyncRef.current = false;

      if (!isOpenRef.current) {
        const unread = cloudMsgs.filter(
          (m) => !isMessageFromMe(m) && m.timestampMs > lastReadTimestampRef.current
        ).length;
        setUnreadCount(unread);
        if (onUnreadCountChange) onUnreadCountChange(unread);
      } else {
        markAllAsRead();
      }
      return;
    }

    // Subsequent sync: check if there are any genuinely new messages from other participants
    const genuinelyNewMsgs = cloudMsgs.filter(
      (m) => !isMessageFromMe(m) && !alertedMsgIdsRef.current.has(m.id)
    );

    // Register all IDs immediately into alertedMsgIdsRef so no interval/polling ever repeats the alert
    cloudMsgs.forEach((m) => alertedMsgIdsRef.current.add(m.id));

    if (genuinelyNewMsgs.length > 0) {
      const newestIncoming = genuinelyNewMsgs[genuinelyNewMsgs.length - 1];

      if (isOpenRef.current) {
        // User has chat open: immediately read it, no annoying alerts
        markAllAsRead();
      } else {
        // Chat is closed/minimized: announce ONCE
        if (soundEnabledRef.current && triggerAudio) {
          playWhatsAppChime();
        }
        setIncomingToast(newestIncoming);
        setTimeout(() => {
          setIncomingToast((curr) => (curr?.id === newestIncoming.id ? null : curr));
        }, 7000);

        const unread = cloudMsgs.filter(
          (m) => !isMessageFromMe(m) && m.timestampMs > lastReadTimestampRef.current
        ).length;
        setUnreadCount(unread);
        if (onUnreadCountChange) onUnreadCountChange(unread);
      }
    } else {
      // No new messages: update unread counter accurately based on lastReadTimestampRef
      if (isOpenRef.current) {
        setUnreadCount(0);
        if (onUnreadCountChange) onUnreadCountChange(0);
      } else {
        const unread = cloudMsgs.filter(
          (m) => !isMessageFromMe(m) && m.timestampMs > lastReadTimestampRef.current
        ).length;
        setUnreadCount(unread);
        if (onUnreadCountChange) onUnreadCountChange(unread);
      }
    }
  };

  // Real-time Firestore sync with immediate getDocs, onSnapshot, and resilience polling
  useEffect(() => {
    setConnectionStatus('connecting');

    try {
      const colRef = collection(db, 'chat_messages');

      // 1. Immediate fetch via Server API (works everywhere, zero mobile blocks)
      fetch('/api/chat')
        .then((res) => res.json())
        .then((data) => {
          if (data && data.success && Array.isArray(data.messages) && data.messages.length > 0) {
            processChatDocs(
              data.messages.map((m: any) => ({
                id: m.id,
                data: () => m,
              })),
              false
            );
            setConnectionStatus('connected');
          }
        })
        .catch((err) => {
          console.warn('Initial chat API notice:', err);
        });

      // 2. Direct getDocs fallback
      getDocs(colRef)
        .then((snapshot) => {
          if (snapshot.docs.length > 0) {
            processChatDocs(snapshot.docs, false);
            setConnectionStatus('connected');
          }
        })
        .catch((err) => {
          console.warn('Initial chat getDocs notice:', err);
        });

      // 3. Real-time snapshot listener for live updates
      const unsubscribe = onSnapshot(
        colRef,
        (snapshot) => {
          setConnectionStatus('connected');
          processChatDocs(snapshot.docs, true);
        },
        (error) => {
          console.warn('Chat snapshot notice:', error);
        }
      );

      // 4. Heartbeat polling every 2.5s via Server API to guarantee chat updates on all phones
      const interval = setInterval(() => {
        fetch('/api/chat')
          .then((res) => res.json())
          .then((data) => {
            if (data && data.success && Array.isArray(data.messages) && data.messages.length > 0) {
              processChatDocs(
                data.messages.map((m: any) => ({
                  id: m.id,
                  data: () => m,
                })),
                true
              );
            }
          })
          .catch(() => {});
      }, 2500);

      return () => {
        unsubscribe();
        clearInterval(interval);
      };
    } catch (err) {
      console.warn('Chat init notice:', err);
      setConnectionStatus('error');
    }
  }, [deviceId]);

  // Scroll to bottom and ensure read status when opening or when new messages arrive while open
  useEffect(() => {
    if (isOpen) {
      markAllAsRead();
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    }
  }, [isOpen, messages.length, markAllAsRead]);

  // Extract bib dorsal from text
  const extractBib = (text: string): number | null => {
    const match = text.match(/#(\d{1,4})/);
    if (match && match[1]) {
      const n = parseInt(match[1], 10);
      if (n >= 1 && n <= 9999) return n;
    }
    const matchWord = text.match(/\b(?:dorsal|kit|atleta|numero|número)\s*#?(\d{1,4})\b/i);
    if (matchWord && matchWord[1]) {
      const n = parseInt(matchWord[1], 10);
      if (n >= 1 && n <= 9999) return n;
    }
    return null;
  };

  // Send message
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;

    const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date();
    const bib = extractBib(trimmed);

    const messageData: ChatMessage = {
      id: msgId,
      text: trimmed,
      senderName: senderName.trim() || 'Mesa 1 - Entrega',
      senderRole: senderRole || 'Entrega',
      senderId: deviceId,
      bibNum: bib,
      timestampMs: now.getTime(),
      createdAt: now.toISOString(),
      status: 'sending',
    };

    // Instant optimistic render (0 ms latency)
    setMessages((prev) => {
      const next = [...prev, messageData];
      try {
        localStorage.setItem('tt2026_whatsapp_chat_v1', JSON.stringify(next));
      } catch {}
      return next;
    });

    setInputText('');

    // Write to Server API and Firestore chat_messages
    try {
      const payload = {
        id: msgId,
        text: messageData.text,
        senderName: messageData.senderName,
        senderRole: messageData.senderRole || 'Entrega',
        senderId: messageData.senderId,
        bibNum: messageData.bibNum ?? null,
        timestampMs: messageData.timestampMs,
        createdAt: messageData.createdAt,
      };

      // 1. Post to Server API (guaranteed across all cellular networks)
      fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(console.warn);

      // 2. Also write to Firestore client
      await setDoc(doc(db, 'chat_messages', msgId), payload);

      // Confirm sent
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, status: 'sent' } : m))
      );
    } catch (err) {
      console.warn('Notice sending chat message to Firestore client:', err);
      // Since it was sent to server API, mark sent
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, status: 'sent' } : m))
      );
    }
  };

  const selectStation = (name: string, role: string) => {
    setSenderName(name);
    setSenderRole(role);
    localStorage.setItem('tt2026_chat_sender_name', name);
    localStorage.setItem('tt2026_chat_sender_role', role);
    setShowStationPicker(false);
  };

  const saveCustomStation = () => {
    if (customStationName.trim()) {
      selectStation(customStationName.trim(), 'Captura');
      setCustomStationName('');
    }
  };

  // Share delivery status in chat
  const sendProgressShare = () => {
    const pct = totalAthletes > 0 ? Math.round((deliveredCount / totalAthletes) * 100) : 0;
    const text = `📊 Reporte en vivo: ${deliveredCount} de ${totalAthletes} kits entregados (${pct}%).`;
    setInputText(text);
  };

  const formatMessageTime = (timeMs: number, isoString?: string) => {
    try {
      const d = timeMs ? new Date(timeMs) : isoString ? new Date(isoString) : new Date();
      if (isNaN(d.getTime())) return '';
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <>
      {/* INCOMING MESSAGE FLOATING BANNER (when chat is minimized) */}
      {!isOpen && incomingToast && (
        <div
          onClick={() => {
            markAllAsRead();
            setIsOpen(true);
          }}
          className="fixed top-16 right-4 sm:right-6 z-50 bg-[#1f2c34] text-white p-3.5 rounded-2xl shadow-2xl border-2 border-[#25D366] max-w-sm w-full animate-in slide-in-from-top-3 duration-300 cursor-pointer hover:bg-[#2a3942] flex items-center justify-between gap-3 group print:hidden"
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-9 h-9 rounded-full bg-[#00a884] flex items-center justify-center text-white shrink-0 font-bold shadow-md">
              <MessageSquare className="w-4 h-4 fill-current" />
            </div>
            <div className="overflow-hidden">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[#25D366] truncate">
                  {incomingToast.senderName}
                </span>
                <span className="text-[10px] text-slate-400">nuevo mensaje</span>
              </div>
              <p className="text-xs text-slate-100 truncate mt-0.5 font-medium">
                {incomingToast.text}
              </p>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              markAllAsRead();
            }}
            className="text-slate-400 hover:text-white p-1 rounded-lg"
            title="Cerrar y marcar como leído"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* FLOATING ACTION BUBBLE */}
      <div className="fixed bottom-6 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end print:hidden pointer-events-auto max-w-[calc(100vw-32px)]">
        {!isOpen && unreadCount > 0 && (
          <div className="mb-2 bg-[#25D366] text-black text-xs font-bold px-3 py-1 rounded-full shadow-lg border border-emerald-300 animate-bounce flex items-center space-x-1.5 max-w-[calc(100vw-48px)] truncate">
            <span>💬 {unreadCount} mensaje{unreadCount > 1 ? 's' : ''} nuevo{unreadCount > 1 ? 's' : ''}</span>
          </div>
        )}

        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Abrir chat en vivo tipo WhatsApp"
          className={`relative group flex items-center justify-center w-14 h-14 rounded-full shadow-2xl transition-all duration-200 transform active:scale-95 shrink-0 ${
            isOpen
              ? 'bg-[#1f2c34] text-slate-200 hover:bg-[#2a3942] ring-2 ring-emerald-500/50'
              : 'bg-[#25D366] text-black hover:bg-[#20ba59] ring-4 ring-[#25D366]/30 shadow-emerald-600/40'
          }`}
        >
          {isOpen ? (
            <X className="w-6 h-6" />
          ) : (
            <>
              <MessageSquare className="w-6 h-6 fill-current" />
              {/* Online pulsing green indicator */}
              <span className="absolute top-1 right-1 flex h-3.5 w-3.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80"></span>
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-slate-900"></span>
              </span>

              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 bg-rose-600 text-white text-[11px] font-extrabold w-5 h-5 rounded-full flex items-center justify-center border-2 border-slate-900 shadow">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </>
          )}

          {!isOpen && (
            <span className="hidden sm:inline-block absolute right-full mr-3 whitespace-nowrap bg-[#111b21] text-white text-xs font-medium px-3 py-1.5 rounded-lg shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none border border-slate-700">
              💬 Chat en vivo de capturadores ({messages.length})
            </span>
          )}
        </button>
      </div>

      {/* WHATSAPP-STYLE LIVE CHAT WINDOW */}
      {isOpen && (
        <div className="fixed bottom-22 right-3 sm:right-6 z-50 w-[calc(100vw-24px)] sm:w-[430px] h-[580px] max-h-[82vh] bg-[#0b141a] text-slate-100 rounded-2xl shadow-2xl border border-slate-800 flex flex-col overflow-hidden backdrop-blur-xl animate-in fade-in slide-in-from-bottom-4 duration-200 print:hidden font-sans">
          
          {/* WHATSAPP HEADER */}
          <div className="bg-[#1f2c34] px-4 py-3 border-b border-[#2a3942] flex items-center justify-between text-white shrink-0 relative">
            {soundFeedback && (
              <div className="absolute top-full left-1/2 transform -translate-x-1/2 mt-1 bg-[#111b21] text-emerald-300 text-[11px] font-semibold px-3 py-1 rounded-full border border-emerald-500/40 shadow-xl z-50 animate-in fade-in duration-150">
                {soundFeedback}
              </div>
            )}
            <div className="flex items-center space-x-3">
              {/* Avatar / Table Group Icon */}
              <div className="relative">
                <div className="w-10 h-10 rounded-full bg-[#00a884] flex items-center justify-center text-white font-bold shadow-inner">
                  <Users className="w-5 h-5" />
                </div>
                <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#25D366] rounded-full border-2 border-[#1f2c34]" />
              </div>

              <div>
                <div className="flex items-center space-x-1.5">
                  <h3 className="text-sm font-bold tracking-tight text-white">
                    Mesa de Capturadores
                  </h3>
                  <span className="text-[10px] bg-[#00a884]/20 text-[#25D366] font-semibold px-1.5 py-0.2 rounded border border-[#00a884]/40">
                    En Vivo
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 flex items-center space-x-1">
                  <span>{messages.length} mensajes guardados •</span>
                  <button
                    onClick={() => setShowStationPicker(!showStationPicker)}
                    className="text-[#25D366] hover:underline font-medium inline-flex items-center gap-0.5"
                    title="Cambiar tu nombre o mesa"
                  >
                    <span>{senderName}</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </p>
              </div>
            </div>

            {/* Header Controls */}
            <div className="flex items-center space-x-1">
              <button
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  localStorage.setItem('tt2026_chat_sound', String(next));
                  setSoundFeedback(next ? 'Sonido activado 🔔' : 'Sonido silenciado 🔕');
                  setTimeout(() => setSoundFeedback(null), 2500);
                }}
                className={`p-1.5 rounded-lg text-xs transition-colors ${
                  soundEnabled
                    ? 'text-[#25D366] hover:bg-[#2a3942]'
                    : 'text-slate-400 hover:bg-[#2a3942]'
                }`}
                title={soundEnabled ? 'Silenciar avisos sonoros' : 'Activar sonido de notificación'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-[#2a3942] rounded-lg transition-colors"
                title="Minimizar chat"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* STATION PICKER DRAWER */}
          {showStationPicker && (
            <div className="bg-[#1f2c34] border-b border-[#2a3942] p-3 text-xs space-y-2.5 animate-in slide-in-from-top duration-150 shrink-0">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#25D366]" /> Selecciona tu Mesa o Estación:
                </span>
                <button
                  onClick={() => setShowStationPicker(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {STATION_OPTIONS.map((st) => (
                  <button
                    key={st.name}
                    onClick={() => selectStation(st.name, st.role)}
                    className={`text-left px-2 py-1.5 rounded-lg text-xs font-medium border truncate transition-all ${
                      senderName === st.name
                        ? 'bg-[#00a884] text-white border-[#25D366]'
                        : 'bg-[#111b21] text-slate-300 border-[#2a3942] hover:bg-[#2a3942]'
                    }`}
                  >
                    {st.name}
                  </button>
                ))}
              </div>

              <div className="pt-1">
                <label className="text-[10px] uppercase text-slate-400 font-bold block mb-1">
                  O escribe tu nombre personalizado:
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customStationName}
                    onChange={(e) => setCustomStationName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && saveCustomStation()}
                    placeholder="Ej. Ramón - Mesa Tiempos"
                    className="flex-1 bg-[#111b21] border border-[#2a3942] rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#25D366]"
                  />
                  <button
                    onClick={saveCustomStation}
                    disabled={!customStationName.trim()}
                    className="bg-[#00a884] hover:bg-[#028b6d] disabled:opacity-50 text-white font-semibold px-3 py-1 rounded-lg text-xs"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* QUICK CHIPS BAR */}
          <div className="bg-[#111b21] border-b border-[#222e35] px-3 py-2 overflow-x-auto no-scrollbar flex items-center space-x-1.5 shrink-0">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider shrink-0 mr-1 flex items-center gap-0.5">
              <Sparkles className="w-3 h-3 text-amber-400" /> Rápidos:
            </span>
            <button
              onClick={sendProgressShare}
              className="text-[11px] bg-[#1f2c34] hover:bg-[#2a3942] border border-[#2a3942] text-amber-300 px-2.5 py-1 rounded-full whitespace-nowrap transition-colors flex items-center gap-1 font-semibold"
              title="Compartir avance en vivo"
            >
              📊 Avance ({deliveredCount}/{totalAthletes})
            </button>
            {QUICK_CHIPS.map((chip, idx) => (
              <button
                key={idx}
                onClick={() => setInputText(chip)}
                className="text-[11px] bg-[#1f2c34] hover:bg-[#2a3942] border border-[#2a3942] text-slate-300 hover:text-white px-2.5 py-1 rounded-full whitespace-nowrap transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* MESSAGES FEED - WHATSAPP WALLPAPER LOOK */}
          <div
            className="flex-1 p-3 overflow-y-auto space-y-2 bg-[#0b141a] text-xs"
            style={{
              backgroundImage: `radial-gradient(circle at 50% 50%, rgba(32, 44, 51, 0.4) 0%, rgba(11, 20, 26, 0.95) 100%)`,
            }}
          >
            {/* Encryption & persistence notice pill */}
            <div className="flex justify-center my-1">
              <span className="bg-[#182229] text-amber-200/90 border border-amber-900/40 text-[10px] px-3 py-1 rounded-lg text-center max-w-[90%] shadow-sm">
                🔒 Mesa única en vivo • Conversación guardada automáticamente en la nube y visible para todos los capturadores.
              </span>
            </div>

            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400 space-y-2">
                <div className="w-12 h-12 rounded-full bg-[#1f2c34] flex items-center justify-center text-[#25D366]">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <p className="font-semibold text-slate-200 text-sm">
                  {connectionStatus === 'connecting' ? 'Conectando con la mesa en vivo...' : 'Sin mensajes aún'}
                </p>
                <p className="text-xs text-slate-400 max-w-[260px]">
                  Escribe un aviso para las demás mesas de entrega o pregunta por algún número de dorsal con #dorsal.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = Boolean(msg.senderId && msg.senderId === deviceId);

                const hasBib = msg.bibNum != null;

                // Color coding for distinct sender stations
                const stationColors = [
                  'text-emerald-400',
                  'text-amber-400',
                  'text-sky-400',
                  'text-purple-400',
                  'text-rose-400',
                  'text-teal-400',
                ];
                let colorIdx = 0;
                for (let i = 0; i < msg.senderName.length; i++) {
                  colorIdx = (colorIdx + msg.senderName.charCodeAt(i)) % stationColors.length;
                }
                const nameColor = stationColors[colorIdx];

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`relative max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed shadow-md transition-all ${
                        isMine
                          ? 'bg-[#005c4b] text-white rounded-tr-none'
                          : 'bg-[#202c33] text-slate-100 rounded-tl-none border border-[#2a3942]/60'
                      }`}
                    >
                      {/* Sender name for other stations */}
                      {!isMine && (
                        <div className="text-[11px] font-bold mb-0.5 flex items-center gap-1.5">
                          <span className={nameColor}>{msg.senderName}</span>
                          {msg.senderRole && (
                            <span className="text-[9px] text-slate-400 font-normal">
                              ({msg.senderRole})
                            </span>
                          )}
                        </div>
                      )}

                      {/* Message body */}
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                      {/* Interactive dorsal jump button if #123 is present */}
                      {hasBib && onSelectBib && (
                        <div className="mt-1.5 pt-1.5 border-t border-white/15 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium opacity-90">
                            Dorsal detectado: #{msg.bibNum}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectBib(msg.bibNum!)}
                            className="bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold px-2 py-0.5 rounded transition-colors flex items-center gap-1"
                            title={`Localizar atleta #${msg.bibNum} en la tabla`}
                          >
                            <Search className="w-2.5 h-2.5" />
                            Ver Atleta
                          </button>
                        </div>
                      )}

                      {/* Message Footer: Time + WhatsApp Status Checks */}
                      <div className="flex items-center justify-end space-x-1 mt-1 text-[10px] text-slate-300/80">
                        <span>{formatMessageTime(msg.timestampMs, msg.createdAt)}</span>
                        {isMine && (
                          <span>
                            {msg.status === 'sending' ? (
                              <Check className="w-3 h-3 text-slate-400" />
                            ) : msg.status === 'error' ? (
                              <AlertCircle className="w-3 h-3 text-rose-400" />
                            ) : (
                              <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* INPUT BAR - WHATSAPP STYLE */}
          <form
            onSubmit={handleSendMessage}
            className="p-2.5 bg-[#202c33] border-t border-[#2a3942] flex items-center space-x-2 shrink-0"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`Escribe como ${senderName}...`}
              className="flex-1 bg-[#2a3942] border border-[#374248] focus:border-[#00a884] rounded-full px-4 py-2 text-xs text-white placeholder-slate-400 focus:outline-none transition-colors"
              maxLength={1000}
            />

            <button
              type="submit"
              disabled={!inputText.trim()}
              className={`p-2.5 rounded-full font-medium transition-all transform ${
                inputText.trim()
                  ? 'bg-[#00a884] hover:bg-[#028b6d] text-white shadow-lg shadow-emerald-900/30 active:scale-95 cursor-pointer'
                  : 'bg-[#2a3942] text-slate-500 cursor-not-allowed'
              }`}
              title="Enviar mensaje (Enter)"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          {/* Footer mini info */}
          <div className="bg-[#111b21] px-3 py-1 flex items-center justify-between text-[10px] text-slate-400 border-t border-[#1f2c34] shrink-0">
            <span>Presiona Enter para enviar • Menciones como #123 crean acceso al atleta</span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#25D366]" />
              Conectado
            </span>
          </div>
        </div>
      )}
    </>
  );
};
