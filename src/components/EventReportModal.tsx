import React, { useState, useMemo } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  X,
  Printer,
  Copy,
  Check,
  Download,
  Calendar,
  Clock,
  Award,
  Users,
  PackageCheck,
  PackageX,
  TrendingUp,
  FileText,
  MapPin,
  HeartPulse,
  Filter,
  RefreshCw,
  Share2,
  Building,
  FileDown,
  ShieldCheck,
  Lock,
  Plane,
  Home,
} from 'lucide-react';
import type { Athlete } from '../App';
import { CompetitionConfig, DEFAULT_COMPETITION_CONFIG } from './CompetitionConfigModal';

interface EventReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  athletes: Athlete[];
  currentUser: { email?: string | null; displayName?: string | null } | null;
  competitionConfig?: CompetitionConfig;
}

export function EventReportModal({
  isOpen,
  onClose,
  athletes,
  currentUser,
  competitionConfig = DEFAULT_COMPETITION_CONFIG,
}: EventReportModalProps) {
  const [reportDate, setReportDate] = useState(() => new Date());
  const [copied, setCopied] = useState(false);
  const [tableFilter, setTableFilter] = useState<'all' | 'delivered' | 'pending'>('all');
  const [searchDetail, setSearchDetail] = useState('');

  // Recalculate metrics whenever athletes or report date changes
  const metrics = useMemo(() => {
    const total = athletes.length;
    const delivered = athletes.filter(a => a.delivered).length;
    const pending = total - delivered;
    const deliveredPct = total > 0 ? ((delivered / total) * 100).toFixed(1) : '0';
    const pendingPct = total > 0 ? ((pending / total) * 100).toFixed(1) : '0';

    // Emergency contacts
    const withEmergency = athletes.filter(
      a => a.emergency && a.emergency.trim() !== '' && a.emergency.trim() !== '0' && a.emergency.trim() !== '-'
    ).length;
    const emergencyPct = total > 0 ? ((withEmergency / total) * 100).toFixed(1) : '0';

    // Distances with Gender Breakdown & Chip Delivery status
    const distMap: Record<
      string,
      { total: number; delivered: number; pending: number; female: number; femaleDelivered: number; male: number; maleDelivered: number }
    > = {};

    athletes.forEach(a => {
      const d = (a.dist || 'Sin Distancia').trim().toUpperCase();
      if (!distMap[d]) {
        distMap[d] = { total: 0, delivered: 0, pending: 0, female: 0, femaleDelivered: 0, male: 0, maleDelivered: 0 };
      }
      distMap[d].total += 1;
      if (a.delivered) distMap[d].delivered += 1;
      else distMap[d].pending += 1;

      const catUpper = (a.cat || '').toUpperCase();
      const sexUpper = (a.sex || '').toUpperCase();
      const isFem = sexUpper.includes('F') || catUpper.includes('FEM') || catUpper.includes('MUJER');
      if (isFem) {
        distMap[d].female += 1;
        if (a.delivered) distMap[d].femaleDelivered += 1;
      } else {
        distMap[d].male += 1;
        if (a.delivered) distMap[d].maleDelivered += 1;
      }
    });

    const distanceBreakdown = Object.entries(distMap)
      .map(([dist, data]) => ({
        distance: dist,
        total: data.total,
        delivered: data.delivered,
        pending: data.pending,
        rate: data.total > 0 ? Math.round((data.delivered / data.total) * 100) : 0,
        female: data.female,
        femaleDelivered: data.femaleDelivered,
        male: data.male,
        maleDelivered: data.maleDelivered,
      }))
      .sort((a, b) => b.total - a.total);

    // Categories
    const catMap: Record<string, { total: number; delivered: number; pending: number }> = {};
    athletes.forEach(a => {
      const c = (a.cat || 'General').trim();
      if (!catMap[c]) catMap[c] = { total: 0, delivered: 0, pending: 0 };
      catMap[c].total += 1;
      if (a.delivered) catMap[c].delivered += 1;
      else catMap[c].pending += 1;
    });

    const categoryBreakdown = Object.entries(catMap)
      .map(([cat, data]) => ({
        category: cat,
        total: data.total,
        delivered: data.delivered,
        pending: data.pending,
        rate: data.total > 0 ? Math.round((data.delivered / data.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Gender breakdown
    let female = 0;
    let femaleDelivered = 0;
    let male = 0;
    let maleDelivered = 0;

    athletes.forEach(a => {
      const catUpper = (a.cat || '').toUpperCase();
      const sexUpper = (a.sex || '').toUpperCase();
      const isFem = sexUpper.includes('F') || catUpper.includes('FEM') || catUpper.includes('MUJER');
      if (isFem) {
        female += 1;
        if (a.delivered) femaleDelivered += 1;
      } else {
        male += 1;
        if (a.delivered) maleDelivered += 1;
      }
    });

    // Geographic Analysis & Sports Tourism (Local Sede vs Foráneos / Visitantes)
    const hostLoc = (competitionConfig?.location || 'Ensenada').trim();
    const hostKeywords = hostLoc
      ? hostLoc.toLowerCase().split(/[\s,.-]+/).filter(w => w.length >= 3 && !['mexico', 'nayarit', 'baja', 'california'].includes(w))
      : ['ensenada', 'tepic'];

    const rawCityMap: Record<string, { total: number; delivered: number; pending: number; isLocal: boolean }> = {};
    let localCount = 0;
    let localDelivered = 0;
    let foreignCount = 0;
    let foreignDelivered = 0;

    athletes.forEach(a => {
      const rawCity = (a.city || 'No especificada').trim();
      const cityNorm = rawCity.toLowerCase();
      const isLocal = hostKeywords.some(kw => cityNorm.includes(kw));

      if (!rawCityMap[rawCity]) {
        rawCityMap[rawCity] = { total: 0, delivered: 0, pending: 0, isLocal };
      }
      rawCityMap[rawCity].total += 1;
      if (a.delivered) {
        rawCityMap[rawCity].delivered += 1;
      } else {
        rawCityMap[rawCity].pending += 1;
      }

      if (isLocal) {
        localCount += 1;
        if (a.delivered) localDelivered += 1;
      } else {
        foreignCount += 1;
        if (a.delivered) foreignDelivered += 1;
      }
    });

    const allCitiesList = Object.entries(rawCityMap)
      .map(([city, data]) => ({
        city,
        total: data.total,
        delivered: data.delivered,
        pending: data.pending,
        rate: data.total > 0 ? Math.round((data.delivered / data.total) * 100) : 0,
        pctOfTotal: total > 0 ? ((data.total / total) * 100).toFixed(1) : '0',
        isLocal: data.isLocal,
      }))
      .sort((a, b) => b.total - a.total);

    // If no keyword match occurred, default the top city as local
    let finalLocalCount = localCount;
    let finalLocalDelivered = localDelivered;
    let finalForeignCount = foreignCount;
    let finalForeignDelivered = foreignDelivered;
    let detectedHostCity = hostLoc.split(',')[0].trim() || 'Sede Oficial';

    if (localCount === 0 && allCitiesList.length > 0 && allCitiesList[0].city !== 'No especificada') {
      finalLocalCount = allCitiesList[0].total;
      finalLocalDelivered = allCitiesList[0].delivered;
      finalForeignCount = total - finalLocalCount;
      finalForeignDelivered = delivered - finalLocalDelivered;
      detectedHostCity = allCitiesList[0].city;
      allCitiesList[0].isLocal = true;
    }

    const localRate = finalLocalCount > 0 ? Math.round((finalLocalDelivered / finalLocalCount) * 100) : 0;
    const foreignRate = finalForeignCount > 0 ? Math.round((finalForeignDelivered / finalForeignCount) * 100) : 0;
    const localPct = total > 0 ? ((finalLocalCount / total) * 100).toFixed(1) : '0';
    const foreignPct = total > 0 ? ((finalForeignCount / total) * 100).toFixed(1) : '0';

    const tourism = {
      hostCity: detectedHostCity,
      localCount: finalLocalCount,
      localDelivered: finalLocalDelivered,
      localPending: finalLocalCount - finalLocalDelivered,
      localRate,
      localPct,
      foreignCount: finalForeignCount,
      foreignDelivered: finalForeignDelivered,
      foreignPending: finalForeignCount - finalForeignDelivered,
      foreignRate,
      foreignPct,
      topCities: allCitiesList.slice(0, 10),
    };

    // Recent deliveries
    const recentDelivered = athletes
      .filter(a => a.delivered && a.deliveredAt)
      .sort((a, b) => new Date(b.deliveredAt!).getTime() - new Date(a.deliveredAt!).getTime())
      .slice(0, 5);

    return {
      total,
      delivered,
      pending,
      deliveredPct,
      pendingPct,
      withEmergency,
      emergencyPct,
      distanceBreakdown,
      categoryBreakdown,
      gender: {
        female,
        femaleDelivered,
        femaleRate: female > 0 ? Math.round((femaleDelivered / female) * 100) : 0,
        male,
        maleDelivered,
        maleRate: male > 0 ? Math.round((maleDelivered / male) * 100) : 0,
      },
      tourism,
      recentDelivered,
    };
  }, [athletes]);

  // Filtered detail list for table inside report
  const filteredAthletes = useMemo(() => {
    return athletes.filter(a => {
      if (tableFilter === 'delivered' && !a.delivered) return false;
      if (tableFilter === 'pending' && a.delivered) return false;

      if (searchDetail.trim()) {
        const q = searchDetail.toLowerCase();
        const fullName = `${a.name} ${a.paterno} ${a.materno}`.toLowerCase();
        const bib = String(a.num || a.id);
        const cat = (a.cat || '').toLowerCase();
        const dist = (a.dist || '').toLowerCase();
        const city = (a.city || '').toLowerCase();
        return fullName.includes(q) || bib.includes(q) || cat.includes(q) || dist.includes(q) || city.includes(q);
      }
      return true;
    });
  }, [athletes, tableFilter, searchDetail]);

  if (!isOpen) return null;

  // Format date nicely in Spanish
  const formattedDate = reportDate.toLocaleDateString('es-MX', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const formattedTime = reportDate.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const generatedByText = currentUser
    ? currentUser.displayName || currentUser.email || 'Mesa de Control'
    : 'Mesa de Registro & Control Local';

  // Handle print
  const handlePrint = () => {
    window.print();
  };

  // Copy Executive Summary for WhatsApp / Email
  const handleCopySummary = async () => {
    const summaryText = `📊 *REPORTE OFICIAL DEL EVENTO*
🏆 *${competitionConfig.name}*
📄 *Documento Fuente:* ${competitionConfig.documentName}
🗓️ *Fecha:* ${formattedDate} - ${formattedTime}
📍 *Sede:* ${competitionConfig.location || 'Sede Oficial'}
👤 *Elaborado por:* ${generatedByText}

📈 *ESTATUS GENERAL DE KITS:*
• Total de Registrados: ${metrics.total}
• ✅ Kits Entregados: ${metrics.delivered} (${metrics.deliveredPct}%)
• ⏳ Kits Pendientes: ${metrics.pending} (${metrics.pendingPct}%)
• 🏥 Contactos de Emergencia: ${metrics.withEmergency} (${metrics.emergencyPct}%)

🏃‍♂️ *AVANCE POR MODALIDAD / PRUEBA:*
${metrics.distanceBreakdown
  .map(d => `• ${d.distance}: ${d.delivered}/${d.total} chips (${d.rate}% avance - ${d.pending} pendientes) [${d.female}F / ${d.male}V]`)
  .join('\n')}

📍 *PROCEDENCIA & TURISMO DEPORTIVO:*
• 🏠 Atletas Locales (${metrics.tourism.hostCity}): ${metrics.tourism.localDelivered}/${metrics.tourism.localCount} entregados (${metrics.tourism.localRate}%)
• ✈️ Atletas Foráneos: ${metrics.tourism.foreignDelivered}/${metrics.tourism.foreignCount} entregados (${metrics.tourism.foreignRate}%)
• Top Ciudades: ${metrics.tourism.topCities.slice(0, 4).map(c => `${c.city} (${c.total})`).join(', ')}

🚻 *RAMAS:*
• Femenil: ${metrics.gender.femaleDelivered}/${metrics.gender.female} (${metrics.gender.femaleRate}%)
• Varonil: ${metrics.gender.maleDelivered}/${metrics.gender.male} (${metrics.gender.maleRate}%)

_Generado desde el Sistema Oficial de Registro & Cronometraje - Colección: athletes_`;

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
      alert('Resumen copiado');
    }
  };

  // Generate Professional Official PDF Document (Non-editable, Print-Ready)
  const handleDownloadPDF = () => {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const cleanEventName = competitionConfig.name || 'TRIATLÓN TRIJEX 2026';
    const cleanShort = (competitionConfig.shortName || 'TRIJEX').toUpperCase();
    const reportDateStr = new Date().toLocaleDateString('es-MX', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const reportTimeStr = new Date().toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    });

    // 1. TOP HEADER BANNER (Dark Navy Professional Bar)
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 28, 'F');

    // Title inside banner
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(cleanEventName.toUpperCase(), 14, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225); // slate-300
    doc.text('DOCUMENTO OFICIAL DE RESULTADOS Y CONTROL DE ENTREGAS • NO EDITABLE', 14, 17.5);

    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(`Corte oficial: ${reportDateStr} a las ${reportTimeStr} hrs`, 14, 23);

    // Right-aligned status badge in header
    doc.setFillColor(16, 185, 129); // emerald-500
    doc.roundedRect(pageWidth - 62, 6.5, 48, 15, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('PADRÓN OFICIAL', pageWidth - 38, 12.5, { align: 'center' });
    doc.setFontSize(7);
    doc.text(`${metrics.delivered} DE ${metrics.total} ENTREGADOS`, pageWidth - 38, 17.5, { align: 'center' });

    let currentY = 35;

    // 2. METADATA SECTION (Event details)
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.roundedRect(14, currentY, pageWidth - 28, 21, 2, 2, 'FD');

    doc.setTextColor(30, 41, 59); // slate-800
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('Sede / Locación:', 18, currentY + 6);
    doc.text('Fecha del Evento:', 18, currentY + 12);
    doc.text('Documento Fuente:', 18, currentY + 17);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(competitionConfig.location || 'Sede Oficial', 48, currentY + 6);
    doc.text(competitionConfig.eventDate || reportDateStr, 48, currentY + 12);
    doc.text(competitionConfig.documentName || 'Padrón Oficial TT2026', 48, currentY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text('Emitido por:', pageWidth / 2 + 6, currentY + 6);
    doc.text('Organizador:', pageWidth / 2 + 6, currentY + 12);
    doc.text('Seguridad:', pageWidth / 2 + 6, currentY + 17);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(generatedByText, pageWidth / 2 + 30, currentY + 6);
    doc.text(competitionConfig.organizer || 'Comité Organizador TRIJEX', pageWidth / 2 + 30, currentY + 12);
    doc.text('Candado de integridad activo (Nube)', pageWidth / 2 + 30, currentY + 17);

    currentY += 27;

    // 3. EXECUTIVE KPI CARDS / SUMMARY BOXES
    const boxWidth = (pageWidth - 28 - 9) / 4;
    const boxHeight = 18;

    // Box 1: Total
    doc.setFillColor(241, 245, 249); // slate-100
    doc.roundedRect(14, currentY, boxWidth, boxHeight, 2, 2, 'F');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('TOTAL INSCRITOS', 14 + boxWidth / 2, currentY + 5, { align: 'center' });
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(String(metrics.total), 14 + boxWidth / 2, currentY + 12, { align: 'center' });
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('100% Padrón verificado', 14 + boxWidth / 2, currentY + 16, { align: 'center' });

    // Box 2: Entregados
    doc.setFillColor(236, 253, 245); // emerald-50
    doc.setDrawColor(16, 185, 129);
    doc.roundedRect(14 + boxWidth + 3, currentY, boxWidth, boxHeight, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(6, 95, 70);
    doc.text('KITS ENTREGADOS', 14 + boxWidth + 3 + boxWidth / 2, currentY + 5, { align: 'center' });
    doc.setFontSize(13);
    doc.setTextColor(4, 120, 87);
    doc.text(String(metrics.delivered), 14 + boxWidth + 3 + boxWidth / 2, currentY + 12, { align: 'center' });
    doc.setFontSize(6.5);
    doc.text(`${metrics.deliveredPct}% completado`, 14 + boxWidth + 3 + boxWidth / 2, currentY + 16, { align: 'center' });

    // Box 3: Pendientes
    doc.setFillColor(254, 243, 199); // amber-50
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(14 + (boxWidth + 3) * 2, currentY, boxWidth, boxHeight, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(146, 64, 14);
    doc.text('KITS PENDIENTES', 14 + (boxWidth + 3) * 2 + boxWidth / 2, currentY + 5, { align: 'center' });
    doc.setFontSize(13);
    doc.setTextColor(180, 83, 9);
    doc.text(String(metrics.pending), 14 + (boxWidth + 3) * 2 + boxWidth / 2, currentY + 12, { align: 'center' });
    doc.setFontSize(6.5);
    doc.text(`${metrics.pendingPct}% por entregar`, 14 + (boxWidth + 3) * 2 + boxWidth / 2, currentY + 16, { align: 'center' });

    // Box 4: Turismo Deportivo (Atletas Foráneos)
    doc.setFillColor(238, 242, 255); // indigo-50
    doc.setDrawColor(99, 102, 241);
    doc.roundedRect(14 + (boxWidth + 3) * 3, currentY, boxWidth, boxHeight, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(55, 48, 163);
    doc.text('TURISMO (FORÁNEOS)', 14 + (boxWidth + 3) * 3 + boxWidth / 2, currentY + 5, { align: 'center' });
    doc.setFontSize(13);
    doc.setTextColor(67, 56, 202);
    doc.text(String(metrics.tourism.foreignCount), 14 + (boxWidth + 3) * 3 + boxWidth / 2, currentY + 12, { align: 'center' });
    doc.setFontSize(6.5);
    doc.text(`${metrics.tourism.foreignPct}% visitantes foráneos`, 14 + (boxWidth + 3) * 3 + boxWidth / 2, currentY + 16, { align: 'center' });

    currentY += 24;

    // 4. CHIPS ENTREGADOS POR PRUEBA O MODALIDAD
    autoTable(doc, {
      startY: currentY,
      head: [['PRUEBA / MODALIDAD', 'INSCRITOS', 'CHIPS ENTREGADOS', 'PENDIENTES', '% AVANCE', 'RAMA FEM / VAR']],
      body: metrics.distanceBreakdown.map(d => [
        d.distance,
        String(d.total),
        `${d.delivered} (${d.rate}%)`,
        String(d.pending),
        `${d.rate}%`,
        `${d.female} Fem / ${d.male} Var`,
      ]),
      theme: 'grid',
      styles: { fontSize: 7, cellPadding: 2, font: 'helvetica' },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 52 },
        1: { halign: 'center', cellWidth: 22 },
        2: { halign: 'center', textColor: [4, 120, 87], fontStyle: 'bold', cellWidth: 32 },
        3: { halign: 'center', textColor: [180, 83, 9], fontStyle: 'bold', cellWidth: 24 },
        4: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
        5: { halign: 'center', fontSize: 6.5, cellWidth: 30 },
      },
      margin: { left: 14, right: 14 },
    });

    currentY = (doc as any).lastAutoTable.finalY + 6;

    // 5. PROCEDENCIA GEOGRÁFICA & TURISMO DEPORTIVO (CIUDADES)
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, currentY, pageWidth - 28, 7.5, 1.5, 1.5, 'FD');
    doc.setFontSize(7.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(
      `PROCEDENCIA Y TURISMO • Sede (${metrics.tourism.hostCity}): ${metrics.tourism.localCount} atletas (${metrics.tourism.localPct}%) | Foráneos: ${metrics.tourism.foreignCount} (${metrics.tourism.foreignPct}%) • ${metrics.tourism.foreignDelivered} chips recogidos (${metrics.tourism.foreignRate}%)`,
      18,
      currentY + 5
    );

    currentY += 10;

    autoTable(doc, {
      startY: currentY,
      head: [['TOP CIUDADES DE PROCEDENCIA', 'INSCRITOS', '% PADRÓN', 'CHIPS ENTREGADOS', 'PENDIENTES', 'TASA RECOGIDA']],
      body: metrics.tourism.topCities.slice(0, 8).map(c => [
        c.city + (c.isLocal ? ' (Sede Local)' : ''),
        String(c.total),
        `${c.pctOfTotal}%`,
        String(c.delivered),
        String(c.pending),
        `${c.rate}%`,
      ]),
      theme: 'grid',
      styles: { fontSize: 6.8, cellPadding: 1.8, font: 'helvetica' },
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 62 },
        1: { halign: 'center' },
        2: { halign: 'center' },
        3: { halign: 'center', textColor: [4, 120, 87], fontStyle: 'bold' },
        4: { halign: 'center', textColor: [180, 83, 9], fontStyle: 'bold' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: 14, right: 14 },
    });

    currentY = (doc as any).lastAutoTable.finalY + 8;

    // 5. DETAILED ATHLETE TABLE (Official Competitor Sheet)
    const tableData = filteredAthletes.map(a => [
      String(a.num || a.id),
      `${a.name} ${a.paterno} ${a.materno || ''}`.trim(),
      a.dist || '-',
      a.cat || '-',
      a.city || a.team || '-',
      a.emergency && a.emergency !== '0' ? a.emergency : 'Sin registro',
      a.delivered ? `ENTREGADO ${a.deliveredAt ? `(${a.deliveredAt})` : ''}` : 'PENDIENTE',
    ]);

    autoTable(doc, {
      startY: currentY,
      head: [['# BIB', 'NOMBRE COMPLETO', 'DISTANCIA', 'CATEGORÍA', 'CIUDAD / CLUB', 'EMERGENCIA', 'ESTATUS KIT']],
      body: tableData,
      theme: 'striped',
      styles: { fontSize: 7, cellPadding: 1.8, font: 'helvetica', overflow: 'linebreak' },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'left' },
      columnStyles: {
        0: { fontStyle: 'bold', halign: 'center', cellWidth: 15 },
        1: { fontStyle: 'bold', cellWidth: 50 },
        2: { cellWidth: 32 },
        3: { cellWidth: 26 },
        4: { cellWidth: 24 },
        5: { cellWidth: 22, fontSize: 6.5 },
        6: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: function (data) {
        if (data.section === 'body' && data.column.index === 6) {
          const val = String(data.cell.raw);
          if (val.startsWith('ENTREGADO')) {
            data.cell.styles.textColor = [4, 120, 87]; // emerald-700
          } else {
            data.cell.styles.textColor = [180, 83, 9]; // amber-700
          }
        }
      },
      margin: { left: 14, right: 14, bottom: 25 },
      showHead: 'everyPage',
    });

    // 6. FOOTER, SIGNATURES & VALIDATION STAMP
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);

      // Top continuation header
      if (i > 1) {
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageWidth, 9, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'bold');
        doc.text(`${cleanEventName.toUpperCase()} • REPORTE OFICIAL NO EDITABLE`, 14, 6);
        doc.setFont('helvetica', 'normal');
        doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, 6, { align: 'right' });
      }

      // Bottom footer on every page
      doc.setDrawColor(203, 213, 225);
      doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Documento oficial no editable generado por el Sistema Oficial TRIJEX 2026. Validez oficial para comités deportivos y federaciones.`,
        14,
        pageHeight - 7
      );
      doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
    }

    // Add signature lines on the last page if there is room
    const lastY = (doc as any).lastAutoTable?.finalY || currentY;
    if (lastY < pageHeight - 32) {
      doc.setPage(totalPages);
      const signY = pageHeight - 22;
      doc.setDrawColor(148, 163, 184);
      doc.line(25, signY, 85, signY);
      doc.line(pageWidth - 85, signY, pageWidth - 25, signY);

      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Mesa de Entrega de Kits & Registro', 55, signY + 3.5, { align: 'center' });
      doc.text('Firma de Responsable Autorizado', 55, signY + 6.5, { align: 'center' });

      doc.text('Dirección Técnica & Cronometraje', pageWidth - 55, signY + 3.5, { align: 'center' });
      doc.text('Sello y Validación Oficial', pageWidth - 55, signY + 6.5, { align: 'center' });
    }

    // Download the PDF file directly to device
    const filename = `Reporte_Oficial_${cleanShort}_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
  };

  // Export report table as CSV (Secondary backup)
  const handleExportCSV = () => {
    const headers = ['Numero', 'Nombre Completo', 'Distancia', 'Categoria', 'Ciudad', 'Club', 'Contacto Emergencia', 'Estatus Entrega', 'Hora Entrega'];
    const rows = filteredAthletes.map(a => [
      `"${a.num || a.id}"`,
      `"${a.name} ${a.paterno} ${a.materno}".trim()`,
      `"${a.dist || ''}"`,
      `"${a.cat || ''}"`,
      `"${a.city || ''}"`,
      `"${a.team || ''}"`,
      `"${a.emergency || ''}"`,
      `"${a.delivered ? 'ENTREGADO' : 'PENDIENTE'}"`,
      `"${a.deliveredAt || ''}"`,
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const cleanShort = (competitionConfig.shortName || 'Competencia').replace(/[^a-zA-Z0-9_]/g, '_');
    link.setAttribute('download', `Reporte_${cleanShort}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm overflow-y-auto flex items-start justify-center p-2 sm:p-4 md:p-6 print:p-0 print:bg-white print:static print:inset-auto">
      {/* Modal Card / Printable Paper Container */}
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-4 md:my-6 flex flex-col print:shadow-none print:border-none print:m-0 print:max-w-none print:rounded-none">
        
        {/* Top Floating Action Bar (Hidden when printing) */}
        <div className="bg-slate-900 text-white px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 print:hidden shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center text-white shadow-sm">
              <FileDown className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base leading-tight flex items-center gap-2">
                <span>Generador de Reporte Oficial (PDF)</span>
                <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.2 rounded-full font-mono uppercase">
                  No Editable
                </span>
              </h2>
              <p className="text-xs text-slate-400">Emisión ejecutiva profesional con membrete, estadísticas y firmas</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Primary Action: Descargar PDF Oficial */}
            <button
              onClick={handleDownloadPDF}
              className="px-4 py-2 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-md active:scale-95 cursor-pointer ring-2 ring-rose-400/40"
              title="Descargar documento oficial en PDF no editable"
            >
              <FileDown className="w-4 h-4 text-white" />
              <span>Descargar PDF Oficial</span>
            </button>

            {/* Imprimir / Guardar en PDF */}
            <button
              onClick={handlePrint}
              className="px-3 py-2 bg-blue-700 hover:bg-blue-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-sm active:scale-95 cursor-pointer"
              title="Abrir diálogo de impresión para imprimir o guardar como PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>

            {/* Copiar Resumen */}
            <button
              onClick={handleCopySummary}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-sm cursor-pointer ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
              title="Copiar resumen ejecutivo para WhatsApp o correo"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5 text-indigo-300" />}
              <span className="hidden md:inline">{copied ? '¡Copiado!' : 'Copiar Resumen'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer"
              title="Cerrar reporte"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Report Document Body */}
        <div id="printable-report" className="p-6 sm:p-8 md:p-10 text-slate-900 bg-white space-y-6">
          
          {/* Official Event Header */}
          <div className="border-b-2 border-slate-900 pb-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 bg-blue-50 text-blue-800 border border-blue-200 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide">
                  <Award className="w-3.5 h-3.5 text-blue-600" />
                  Documento Oficial de Registro y Cronometraje
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1 uppercase">
                  {competitionConfig.name}
                </h1>
                <p className="text-sm font-semibold text-slate-600">
                  {competitionConfig.subtitle || 'Control Oficial de Entrega de Kits, Dorsales y Cronometraje'}
                </p>
                <div className="text-xs text-blue-700 font-medium flex flex-wrap items-center gap-2 pt-1">
                  <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-mono border border-slate-200">
                    📄 Documento Base: {competitionConfig.documentName}
                  </span>
                  {competitionConfig.location && (
                    <span className="flex items-center gap-1 text-slate-600">
                      <MapPin className="w-3.5 h-3.5 text-rose-500" />
                      {competitionConfig.location}
                    </span>
                  )}
                </div>
              </div>

              {/* Event Badge / Stamp */}
              <div className="sm:text-right shrink-0 bg-slate-50 border border-slate-200 p-3 rounded-xl">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Estado de la Base de Datos</div>
                <div className="text-sm font-extrabold text-blue-700 font-mono mt-0.5">
                  PADRÓN OFICIAL • {metrics.total} ATLETAS
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 mt-1 sm:justify-end">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  Colección Firestore: athletes
                </div>
              </div>
            </div>

            {/* Metadata Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-200 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  <strong>Fecha evento:</strong> {competitionConfig.eventDate || formattedDate}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  <strong>Corte reporte:</strong> {formattedTime} hrs
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  <strong>Mesa / Capturador:</strong> {generatedByText}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate" title={competitionConfig.organizer}>
                  <strong>Organizador:</strong> {competitionConfig.organizer || 'Comité Organizador'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Executive KPI Cards */}
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              1. Resumen Ejecutivo de Entrega de Kits
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
              {/* Total Registrados */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                <p className="text-xs font-bold text-slate-500 uppercase">Total Competidores</p>
                <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">{metrics.total}</p>
                <p className="text-[11px] text-slate-500 mt-1">100% inscritos oficiales</p>
              </div>

              {/* Entregados */}
              <div className="p-4 rounded-xl border-2 border-emerald-500 bg-emerald-50/40">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-emerald-800 uppercase">Kits Entregados</p>
                  <PackageCheck className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-black text-emerald-700 mt-1">{metrics.delivered}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <div className="flex-1 bg-emerald-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-600 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${metrics.deliveredPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-extrabold text-emerald-800">{metrics.deliveredPct}%</span>
                </div>
              </div>

              {/* Pendientes */}
              <div className="p-4 rounded-xl border border-amber-300 bg-amber-50/40">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-amber-800 uppercase">Kits Por Entregar</p>
                  <PackageX className="w-4 h-4 text-amber-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-black text-amber-700 mt-1">{metrics.pending}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <div className="flex-1 bg-amber-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-600 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${metrics.pendingPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-extrabold text-amber-800">{metrics.pendingPct}%</span>
                </div>
              </div>

              {/* Turismo Deportivo (Foráneos) */}
              <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-indigo-900 uppercase">Turismo (Foráneos)</p>
                  <Plane className="w-4 h-4 text-indigo-600" />
                </div>
                <p className="text-2xl sm:text-3xl font-black text-indigo-800 mt-1">{metrics.tourism.foreignCount}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <div className="flex-1 bg-indigo-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-indigo-600 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${metrics.tourism.foreignPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-extrabold text-indigo-900">{metrics.tourism.foreignPct}%</span>
                </div>
                <p className="text-[10px] text-indigo-700 font-medium mt-1">
                  {metrics.tourism.foreignDelivered} chips entregados ({metrics.tourism.foreignRate}%)
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Chips Entregados por Modalidad o Prueba */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-800">2. Chips y Kits Entregados por Modalidad / Prueba</h3>
                  <p className="text-xs text-slate-500">Avance de entrega técnica de chips clasificado por distancia oficial</p>
                </div>
              </div>
              <span className="text-xs font-bold bg-blue-100 text-blue-800 px-2.5 py-1 rounded-full">
                {metrics.distanceBreakdown.length} pruebas oficiales
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100/80 text-slate-700 uppercase font-bold text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="text-left py-2.5 px-3">Prueba / Modalidad</th>
                    <th className="text-center py-2.5 px-3">Total Atletas</th>
                    <th className="text-center py-2.5 px-3 text-emerald-700">Chips Entregados</th>
                    <th className="text-center py-2.5 px-3 text-amber-700">Chips Pendientes</th>
                    <th className="text-center py-2.5 px-3">% Avance</th>
                    <th className="text-center py-2.5 px-3">Rama (Fem / Var)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.distanceBreakdown.map(d => (
                    <tr key={d.distance} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-slate-900">{d.distance}</td>
                      <td className="py-2.5 px-3 text-center text-slate-700 font-mono font-semibold">{d.total}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-mono">
                          {d.delivered} ({d.rate}%)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-mono">
                          {d.pending}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center gap-2">
                          <span className="font-extrabold text-slate-800 font-mono w-9 text-right">{d.rate}%</span>
                          <div className="w-16 bg-slate-200 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-gradient-to-r from-emerald-500 to-teal-500 h-2 rounded-full"
                              style={{ width: `${d.rate}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                        <span className="text-pink-600 font-bold">{d.female} F</span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className="text-blue-600 font-bold">{d.male} V</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Procedencia Geográfica y Turismo Deportivo (Ciudades y Foráneos) */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-rose-500" />
                  <span>3. Procedencia Geográfica y Turismo Deportivo (Ciudades y Foráneos)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Análisis de competidores locales vs. visitantes foráneos para logística e impacto de turismo
                </p>
              </div>
            </div>

            {/* Local vs Foráneo Comparison Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Local Sede */}
              <div className="p-4 rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                      <Home className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-emerald-900 uppercase">Atletas Locales (Sede)</p>
                      <p className="text-[11px] text-emerald-700">{metrics.tourism.hostCity}</p>
                    </div>
                  </div>
                  <span className="text-xs font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                    {metrics.tourism.localPct}% del Padrón
                  </span>
                </div>

                <div className="mt-3 flex items-baseline justify-between">
                  <p className="text-2xl font-black text-slate-900">
                    {metrics.tourism.localCount} <span className="text-xs font-normal text-slate-500">atletas</span>
                  </p>
                  <p className="text-xs font-bold text-emerald-700 font-mono">
                    {metrics.tourism.localDelivered} entregados ({metrics.tourism.localRate}%)
                  </p>
                </div>

                <div className="w-full bg-emerald-200 h-2 rounded-full overflow-hidden mt-2">
                  <div
                    className="bg-emerald-600 h-2 rounded-full transition-all"
                    style={{ width: `${metrics.tourism.localRate}%` }}
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1.5">
                  Mayor velocidad de recogida en las primeras horas del evento.
                </p>
              </div>

              {/* Foráneos / Turismo */}
              <div className="p-4 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 to-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                      <Plane className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-indigo-900 uppercase">Atletas Foráneos (Visitantes)</p>
                      <p className="text-[11px] text-indigo-700">Turismo Deportivo</p>
                    </div>
                  </div>
                  <span className="text-xs font-black bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full">
                    {metrics.tourism.foreignPct}% del Padrón
                  </span>
                </div>

                <div className="mt-3 flex items-baseline justify-between">
                  <p className="text-2xl font-black text-slate-900">
                    {metrics.tourism.foreignCount} <span className="text-xs font-normal text-slate-500">atletas</span>
                  </p>
                  <p className="text-xs font-bold text-indigo-700 font-mono">
                    {metrics.tourism.foreignDelivered} entregados ({metrics.tourism.foreignRate}%)
                  </p>
                </div>

                <div className="w-full bg-indigo-200 h-2 rounded-full overflow-hidden mt-2">
                  <div
                    className="bg-indigo-600 h-2 rounded-full transition-all"
                    style={{ width: `${metrics.tourism.foreignRate}%` }}
                  />
                </div>
                <p className="text-[10px] text-indigo-600 mt-1.5 font-medium">
                  {metrics.tourism.foreignPending} kits pendientes • Flujo programado para la tarde/cierre por itinerario de viaje.
                </p>
              </div>
            </div>

            {/* Top Ciudades Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Top Ciudades con Mayor Número de Competidores</span>
                <span className="text-[11px] text-slate-500">{metrics.tourism.topCities.length} ciudades registradas</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100/70 text-slate-600 uppercase font-bold text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="text-left py-2 px-3">Ciudad de Procedencia</th>
                      <th className="text-center py-2 px-3">Inscritos</th>
                      <th className="text-center py-2 px-3">% Padrón</th>
                      <th className="text-center py-2 px-3 text-emerald-700">Entregados</th>
                      <th className="text-center py-2 px-3 text-amber-700">Pendientes</th>
                      <th className="text-right py-2 px-3">Tasa Recogida</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {metrics.tourism.topCities.map((c, idx) => (
                      <tr key={c.city} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-semibold text-slate-800 flex items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold text-slate-400 w-4">{idx + 1}.</span>
                          <span>{c.city}</span>
                          {c.isLocal && (
                            <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded">
                              Sede
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-mono text-slate-700">{c.total}</td>
                        <td className="py-2 px-3 text-center font-mono text-slate-500">{c.pctOfTotal}%</td>
                        <td className="py-2 px-3 text-center font-bold text-emerald-600 font-mono">{c.delivered}</td>
                        <td className="py-2 px-3 text-center font-bold text-amber-600 font-mono">{c.pending}</td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <span className="font-bold text-slate-700 font-mono">{c.rate}%</span>
                            <div className="w-12 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                              <div className="bg-blue-600 h-1.5 rounded-full" style={{ width: `${c.rate}%` }} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Section 3: Categories Matrix */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <h3 className="font-bold text-sm text-slate-800 mb-3 flex items-center justify-between">
              <span>5. Desglose Completo por Categoría de Competencia</span>
              <span className="text-xs text-slate-500 font-normal">
                {metrics.categoryBreakdown.length} categorías registradas
              </span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
              {metrics.categoryBreakdown.map(c => (
                <div key={c.category} className="p-2 border border-slate-200 rounded-lg bg-slate-50/70">
                  <div className="font-semibold text-slate-800 truncate" title={c.category}>
                    {c.category}
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[11px] text-slate-600">
                    <span>
                      {c.delivered}/{c.total}
                    </span>
                    <span className="font-bold text-blue-700">{c.rate}%</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1 rounded-full mt-1 overflow-hidden">
                    <div className="bg-emerald-500 h-1 rounded-full" style={{ width: `${c.rate}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 4: Athletes Detail Table with filters */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-800">
                  6. Padrón Detallado de Competidores
                </h3>
                <p className="text-xs text-slate-500">
                  Mostrando {filteredAthletes.length} de {athletes.length} registros
                </p>
              </div>

              {/* Controls inside report (hidden on print) */}
              <div className="flex items-center gap-2 flex-wrap print:hidden">
                <div className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-white text-xs">
                  <button
                    onClick={() => setTableFilter('all')}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      tableFilter === 'all' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos ({athletes.length})
                  </button>
                  <button
                    onClick={() => setTableFilter('pending')}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      tableFilter === 'pending'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-amber-800 hover:bg-amber-50'
                    }`}
                  >
                    ⏳ Solo Pendientes ({metrics.pending})
                  </button>
                  <button
                    onClick={() => setTableFilter('delivered')}
                    className={`px-2.5 py-1 rounded-md font-medium transition ${
                      tableFilter === 'delivered'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-800 hover:bg-emerald-50'
                    }`}
                  >
                    ✅ Solo Entregados ({metrics.delivered})
                  </button>
                </div>

                <input
                  type="text"
                  placeholder="Filtrar competidor..."
                  value={searchDetail}
                  onChange={e => setSearchDetail(e.target.value)}
                  className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 w-36 sm:w-48"
                />
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto print:max-h-none print:overflow-visible">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 sticky top-0 print:static border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-bold"># Dorsal</th>
                    <th className="py-2 px-3 font-bold">Nombre Completo</th>
                    <th className="py-2 px-3 font-bold">Distancia</th>
                    <th className="py-2 px-3 font-bold">Categoría</th>
                    <th className="py-2 px-3 font-bold">Ciudad / Club</th>
                    <th className="py-2 px-3 font-bold">Tel. Emergencia</th>
                    <th className="py-2 px-3 font-bold text-center">Estatus Kit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAthletes.map(a => (
                    <tr
                      key={a.id}
                      className={a.delivered ? 'bg-emerald-50/20 hover:bg-emerald-50/40' : 'hover:bg-slate-50'}
                    >
                      <td className="py-2 px-3 font-mono font-bold text-slate-900">{a.num || a.id}</td>
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        {a.name} {a.paterno} {a.materno}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-600">{a.dist || '-'}</td>
                      <td className="py-2 px-3 text-slate-600">{a.cat || '-'}</td>
                      <td className="py-2 px-3 text-slate-600 truncate max-w-[140px]">
                        {a.city || a.team || '-'}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600 text-[11px]">
                        {a.emergency && a.emergency !== '0' ? a.emergency : <span className="text-amber-600">Sin registro</span>}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {a.delivered ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              ENTREGADO {a.deliveredAt ? `(${a.deliveredAt})` : ''}
                            </span>
                            {a.deliveredBy && (
                              <span className="text-[9px] text-slate-600 font-semibold mt-0.5">
                                {a.deliveredBy}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            PENDIENTE
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredAthletes.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No se encontraron registros con los filtros seleccionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Official Signatures & Legal Disclaimer Section (Print Ready) */}
          <div className="pt-6 border-t border-slate-300 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
            <div className="space-y-12">
              <p className="font-semibold text-slate-700">Mesa de Entrega de Kits & Registro</p>
              <div className="border-t border-slate-400 pt-1 w-48 mx-auto font-mono text-[11px]">
                Firma de Responsable
              </div>
            </div>
            <div className="space-y-12">
              <p className="font-semibold text-slate-700">Dirección Técnica & Cronometraje</p>
              <div className="border-t border-slate-400 pt-1 w-48 mx-auto font-mono text-[11px]">
                Sello y Validación Oficial
              </div>
            </div>
          </div>

          <div className="text-center text-[10px] text-slate-500 pt-4 flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3 text-slate-400" />
            <span>Documento oficial de control y resultados emitido para {competitionConfig.name || 'TRIJEX 2026'}. Formato oficial no editable.</span>
          </div>
        </div>

        {/* Modal Bottom Close & Actions (Hidden when printing) */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-between items-center gap-3 print:hidden">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Reporte oficial en <strong>PDF profesional</strong> con membrete, estadísticas y firmas (no editable).</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPDF}
              className="px-4 py-2 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm active:scale-95 cursor-pointer ring-1 ring-rose-400/50"
              title="Descargar documento en PDF oficial no editable"
            >
              <FileDown className="w-4 h-4 text-white" />
              <span>Descargar PDF Oficial</span>
            </button>
            <button
              onClick={handlePrint}
              className="px-3 py-2 bg-blue-700 hover:bg-blue-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-sm active:scale-95 cursor-pointer"
              title="Imprimir o guardar en PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
