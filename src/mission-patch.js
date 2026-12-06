/* ============================================================
   mission-patch.js
   Vẽ và tải xuống thẻ chứng nhận kèm huy hiệu sứ mệnh HORIZON-IV
   kích thước 1080x600 bằng Canvas 2D thuần (100% vector, không nạp
   ảnh ngoài để tránh lỗi tainted canvas khi xuất PNG).
   ============================================================ */

import { getLang } from './i18n.js';
import { playUiConfirm } from './ui-sfx.js';

const PATCH_W = 1080;
const PATCH_H = 600;

const COPY = {
  vi: {
    certEyebrow: 'CHỨNG NHẬN HOÀN THÀNH SỨ MỆNH · HORIZON-IV',
    certTitle: 'CHIẾN DỊCH GIẢI CỨU THÀNH CÔNG',
    emblemBottom: 'CHIẾN DỊCH GIẢI CỨU SAO HỎA',
    emblemSub: 'ĐỘI TÀU LIÊN HÀNH TINH · KHU VỰC ARES',
    crewLabel: 'PHI HÀNH GIA / ĐỘI TRƯỞNG TRẠM',
    rankS: 'HẠNG S · HOÀN HẢO',
    rankA: 'HẠNG A · XUẤT SẮC',
    rankB: 'HẠNG B · ĐẠT CHUẨN',
    statSols: 'SOL SỐNG SÓT',
    statBudget: 'NGÂN SÁCH CÒN DƯ',
    statCost: 'CHI PHÍ SỨ MỆNH',
    statMass: 'KHỐI LƯỢNG PHÓNG',
    statFlight: 'THỜI GIAN BAY',
    unitSol: 'Sol',
    unitDays: 'ngày',
    noData: 'Chưa ghi nhận',
    statusOk: 'ĐÓN ĐỒNG ĐỘI AN TOÀN',
    edlBonus: 'CHUẨN XÁC EDL ×{n}',
    dailyTag: 'THỬ THÁCH NGÀY #{seed}',
    footer: 'XÁC THỰC TELEMETRY TRUNG TÂM ĐIỀU KHIỂN · HỒ SƠ HORIZON-IV',
    btnSaved: 'Đã tải huy hiệu PNG ✓',
  },
  en: {
    certEyebrow: 'MISSION COMPLETION CERTIFICATE · HORIZON-IV',
    certTitle: 'RESCUE OPERATION VERIFIED',
    emblemBottom: 'MARS RESCUE OPERATION',
    emblemSub: 'DEEP SPACE EXPLORATION · ARES SECTOR',
    crewLabel: 'ASTRONAUT / HABITAT CALLSIGN',
    rankS: 'RANK S · FLAWLESS',
    rankA: 'RANK A · EXCELLENT',
    rankB: 'RANK B · ACCEPTABLE',
    statSols: 'SOLS SURVIVED',
    statBudget: 'BUDGET REMAINING',
    statCost: 'MISSION COST',
    statMass: 'LAUNCH MASS',
    statFlight: 'TRANSIT TIME',
    unitSol: 'Sols',
    unitDays: 'days',
    noData: 'N/A',
    statusOk: 'CREW RECOVERED SAFELY',
    edlBonus: 'EDL PRECISION ×{n}',
    dailyTag: 'DAILY CALLSIGN #{seed}',
    footer: 'MISSION CONTROL TELEMETRY VERIFIED · HORIZON-IV ARCHIVE',
    btnSaved: 'Patch PNG Downloaded ✓',
  },
};

function readLocal(key) {
  try {
    const val = localStorage.getItem(key);
    return val ? String(val).trim() : '';
  } catch {
    return '';
  }
}

function fmtInt(n, lang) {
  const v = Math.round(Number(n) || 0);
  const sep = lang === 'en' ? ',' : '.';
  return (v < 0 ? '-' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

function fmtOneDec(n, lang) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  const parts = Math.abs(v).toFixed(1).split('.');
  const sep = lang === 'en' ? ',' : '.';
  const dec = lang === 'en' ? '.' : ',';
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return (v < 0 ? '-' : '') + parts.join(dec);
}

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function chamferRectPath(ctx, x, y, w, h, cut) {
  const c = Math.max(2, Math.min(cut, w / 3, h / 3));
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let trimmed = str;
  while (trimmed.length > 1 && ctx.measureText(trimmed + '...').width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed + '...';
}

function rankPalette(rank) {
  if (rank === 'S') {
    return {
      main: '#f7cf7c',
      stroke: '#e8a33d',
      glow: 'rgba(232, 163, 61, 0.34)',
      soft: 'rgba(232, 163, 61, 0.14)',
    };
  }
  if (rank === 'A') {
    return {
      main: '#8fdfe9',
      stroke: '#4fb8c9',
      glow: 'rgba(79, 184, 201, 0.34)',
      soft: 'rgba(79, 184, 201, 0.14)',
    };
  }
  return {
    main: '#c7d3e0',
    stroke: '#8497aa',
    glow: 'rgba(132, 151, 170, 0.28)',
    soft: 'rgba(132, 151, 170, 0.12)',
  };
}

function drawBackgroundAndFrame(ctx, rankCol) {
  ctx.fillStyle = '#090e17';
  ctx.fillRect(0, 0, PATCH_W, PATCH_H);

  const gEmblem = ctx.createRadialGradient(212, 286, 20, 212, 286, 280);
  gEmblem.addColorStop(0, 'rgba(232, 163, 61, 0.14)');
  gEmblem.addColorStop(0.55, 'rgba(79, 184, 201, 0.06)');
  gEmblem.addColorStop(1, 'rgba(9, 14, 23, 0)');
  ctx.fillStyle = gEmblem;
  ctx.fillRect(0, 0, PATCH_W, PATCH_H);

  const gCrest = ctx.createRadialGradient(952, 118, 12, 952, 118, 210);
  gCrest.addColorStop(0, rankCol.glow);
  gCrest.addColorStop(1, 'rgba(9, 14, 23, 0)');
  ctx.fillStyle = gCrest;
  ctx.fillRect(0, 0, PATCH_W, PATCH_H);

  /* Lưới kỹ thuật mờ kiểu bản vẽ điều khiển không gian */
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.024)';
  ctx.lineWidth = 1;
  for (let x = 28; x < PATCH_W; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, PATCH_H);
    ctx.stroke();
  }
  for (let y = 28; y < PATCH_H; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(PATCH_W, y + 0.5);
    ctx.stroke();
  }

  /* Trường sao cố định hạt giống để ảnh tải về sắc nét và đồng nhất */
  const rand = seededRng(20260419);
  const starTints = ['#eaf1f8', '#eaf1f8', '#8fdfe9', '#f5c374'];
  for (let i = 0; i < 115; i++) {
    const sx = 24 + rand() * (PATCH_W - 48);
    const sy = 24 + rand() * (PATCH_H - 48);
    const sr = 0.55 + rand() * 1.45;
    const alpha = 0.18 + rand() * 0.58;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = starTints[i % starTints.length];
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* Khung viền vát góc kép + bốn ngoặc ngắm ở góc */
  chamferRectPath(ctx, 18, 18, PATCH_W - 36, PATCH_H - 36, 16);
  ctx.strokeStyle = 'rgba(79, 184, 201, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  chamferRectPath(ctx, 25, 25, PATCH_W - 50, PATCH_H - 50, 12);
  ctx.strokeStyle = 'rgba(232, 163, 61, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const corners = [
    [18, 46, 18, 18, 46, 18],
    [PATCH_W - 46, 18, PATCH_W - 18, 18, PATCH_W - 18, 46],
    [18, PATCH_H - 46, 18, PATCH_H - 18, 46, PATCH_H - 18],
    [PATCH_W - 46, PATCH_H - 18, PATCH_W - 18, PATCH_H - 18, PATCH_W - 18, PATCH_H - 46],
  ];
  ctx.strokeStyle = '#e8a33d';
  ctx.lineWidth = 2.4;
  for (const [x1, y1, x2, y2, x3, y3] of corners) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  }

  /* Vạch chia khoang huy hiệu và khoang thông số */
  ctx.strokeStyle = 'rgba(79, 184, 201, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(404.5, 46);
  ctx.lineTo(404.5, PATCH_H - 46);
  ctx.stroke();

  for (let ty = 72; ty <= PATCH_H - 72; ty += 36) {
    ctx.strokeStyle = ty % 72 === 0 ? 'rgba(232, 163, 61, 0.45)' : 'rgba(79, 184, 201, 0.28)';
    ctx.beginPath();
    ctx.moveTo(400, ty + 0.5);
    ctx.lineTo(409, ty + 0.5);
    ctx.stroke();
  }
}

function drawMissionEmblem(ctx, copy) {
  const cx = 212;
  const cy = 274;
  const outerR = 150;
  const innerR = 136;

  /* Quầng sáng vòng huy hiệu kép */
  ctx.save();
  ctx.shadowColor = 'rgba(232, 163, 61, 0.42)';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#e8a33d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(79, 184, 201, 0.38)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = '#4fb8c9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  /* Vạch chia độ quanh vành la bàn không gian */
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2;
    const major = i % 4 === 0;
    const r0 = major ? innerR + 3 : innerR + 5;
    const r1 = outerR - 3;
    ctx.strokeStyle = major ? 'rgba(232, 163, 61, 0.8)' : 'rgba(79, 184, 201, 0.4)';
    ctx.lineWidth = major ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.stroke();
  }

  /* Lõi không gian sâu bên trong huy hiệu */
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR - 2, 0, Math.PI * 2);
  ctx.clip();

  const coreGrad = ctx.createRadialGradient(cx - 24, cy - 36, 12, cx, cy, innerR);
  coreGrad.addColorStop(0, '#142033');
  coreGrad.addColorStop(0.65, '#0b1220');
  coreGrad.addColorStop(1, '#060a12');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

  /* Các chấm sao trong lòng huy hiệu */
  const innerRand = seededRng(9042);
  for (let i = 0; i < 34; i++) {
    const sx = cx - innerR + innerRand() * innerR * 2;
    const sy = cy - innerR + innerRand() * innerR * 2;
    const sr = 0.6 + innerRand() * 1.2;
    ctx.fillStyle = i % 4 === 0 ? 'rgba(247, 207, 124, 0.78)' : 'rgba(234, 241, 248, 0.55)';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  /* Vòng quỹ đạo tham chiếu đứt nét */
  ctx.save();
  ctx.setLineDash([4, 6]);
  ctx.strokeStyle = 'rgba(79, 184, 201, 0.24)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx + 12, cy + 44, 98, Math.PI * 1.05, Math.PI * 1.92);
  ctx.stroke();
  ctx.restore();

  /* Quả cầu Sao Hỏa ở góc dưới trái lòng huy hiệu */
  const mx = cx - 22;
  const my = cy + 46;
  const mr = 62;

  const marsHalo = ctx.createRadialGradient(mx, my, mr * 0.75, mx, my, mr + 18);
  marsHalo.addColorStop(0, 'rgba(224, 110, 68, 0.34)');
  marsHalo.addColorStop(1, 'rgba(224, 110, 68, 0)');
  ctx.fillStyle = marsHalo;
  ctx.beginPath();
  ctx.arc(mx, my, mr + 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.clip();

  const marsGrad = ctx.createRadialGradient(mx - 20, my - 22, 8, mx + 6, my + 8, mr * 1.25);
  marsGrad.addColorStop(0, '#eb8b58');
  marsGrad.addColorStop(0.45, '#c65334');
  marsGrad.addColorStop(0.82, '#7d291b');
  marsGrad.addColorStop(1, '#3c120d');
  ctx.fillStyle = marsGrad;
  ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);

  /* Dải địa hình Valles Marineris và chỏm băng cực cách điệu */
  ctx.fillStyle = 'rgba(72, 20, 14, 0.36)';
  ctx.beginPath();
  ctx.ellipse(mx - 6, my + 4, 38, 9, -0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 214, 182, 0.22)';
  ctx.beginPath();
  ctx.ellipse(mx - 12, my - mr + 7, 24, 7, -0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 196, 148, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mx + 14, my - 12, 11, 0, Math.PI * 2);
  ctx.stroke();

  /* Vùng tối đêm (terminator) trên rìa phải Sao Hỏa */
  const shadowGrad = ctx.createLinearGradient(mx - mr, my - mr, mx + mr, my + mr);
  shadowGrad.addColorStop(0, 'rgba(7, 11, 18, 0)');
  shadowGrad.addColorStop(0.62, 'rgba(7, 11, 18, 0.12)');
  shadowGrad.addColorStop(1, 'rgba(7, 11, 18, 0.72)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  ctx.restore();

  /* Viền khí quyển mỏng trên cung sáng Sao Hỏa */
  ctx.strokeStyle = 'rgba(143, 223, 233, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(mx, my, mr + 0.8, Math.PI * 1.05, Math.PI * 1.78);
  ctx.stroke();

  /* Điểm xuất phát Trái Đất xanh lơ ở góc trên trái */
  const ex = cx - 82;
  const ey = cy - 48;
  ctx.fillStyle = 'rgba(79, 184, 201, 0.25)';
  ctx.beginPath();
  ctx.arc(ex, ey, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#4fb8c9';
  ctx.beginPath();
  ctx.arc(ex, ey, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#eaf1f8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(ex, ey, 9.5, 0, Math.PI * 1.5);
  ctx.stroke();

  /* Cung quỹ đạo chuyển tiếp Hohmann phát sáng từ Trái Đất tới Sao Hỏa */
  ctx.save();
  ctx.shadowColor = 'rgba(232, 163, 61, 0.65)';
  ctx.shadowBlur = 12;
  const arcGrad = ctx.createLinearGradient(ex, ey, mx + 44, my - 22);
  arcGrad.addColorStop(0, '#4fb8c9');
  arcGrad.addColorStop(0.58, '#f5c374');
  arcGrad.addColorStop(1, '#e8a33d');
  ctx.strokeStyle = arcGrad;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ex + 6, ey - 3);
  ctx.bezierCurveTo(cx - 20, cy - 112, cx + 96, cy - 74, mx + 46, my - 28);
  ctx.stroke();
  ctx.restore();

  /* Hình bóng tàu vũ trụ HORIZON-IV đang bay trên cung quỹ đạo */
  const sx = cx + 42;
  const sy = cy - 52;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(0.56);

  /* Luồng phụt ion / động cơ phía đuôi */
  const plume = ctx.createLinearGradient(-30, 0, -6, 0);
  plume.addColorStop(0, 'rgba(79, 184, 201, 0)');
  plume.addColorStop(0.55, 'rgba(143, 223, 233, 0.55)');
  plume.addColorStop(1, 'rgba(247, 207, 124, 0.95)');
  ctx.fillStyle = plume;
  ctx.beginPath();
  ctx.moveTo(-7, -3.5);
  ctx.lineTo(-30, 0);
  ctx.lineTo(-7, 3.5);
  ctx.closePath();
  ctx.fill();

  /* Hai cánh pin mặt trời ROSA đối xứng */
  ctx.fillStyle = '#4fb8c9';
  ctx.strokeStyle = '#eaf1f8';
  ctx.lineWidth = 1;
  ctx.fillRect(-4, -26, 8, 17);
  ctx.strokeRect(-4, -26, 8, 17);
  ctx.fillRect(-4, 9, 8, 17);
  ctx.strokeRect(-4, 9, 8, 17);

  /* Thân chính phi thuyền + chảo ăng-ten cao tần */
  ctx.fillStyle = '#eaf1f8';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(5, -6);
  ctx.lineTo(-7, -5);
  ctx.lineTo(-7, 5);
  ctx.lineTo(5, 6);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#e8a33d';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(11, 0, 5.5, -0.9, 0.9);
  ctx.stroke();
  ctx.restore();

  /* Chữ định danh HORIZON-IV phía trên lòng huy hiệu */
  ctx.fillStyle = '#f5c374';
  ctx.font = '700 14px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('HORIZON-IV', cx, cy - innerR + 28);

  ctx.restore();

  /* Băng tên chiến dịch cắt ngang đáy huy hiệu */
  const pillW = 286;
  const pillH = 30;
  const pillX = cx - pillW / 2;
  const pillY = cy + outerR - 18;
  chamferRectPath(ctx, pillX, pillY, pillW, pillH, 7);
  ctx.fillStyle = '#0d1522';
  ctx.fill();
  ctx.strokeStyle = '#e8a33d';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#f2e6d4';
  ctx.font = '700 12.5px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(copy.emblemBottom, cx, pillY + pillH / 2 + 0.5);

  /* Dòng phụ bên dưới huy hiệu */
  ctx.fillStyle = '#8497aa';
  ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(copy.emblemSub, cx, 476);

  /* Bốn ngôi sao danh dự nhỏ dưới dòng phụ */
  for (let i = -1.5; i <= 1.5; i += 1) {
    ctx.fillStyle = '#e8a33d';
    ctx.beginPath();
    ctx.arc(cx + i * 18, 502, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRightPanel(ctx, { facts, rank, lang, copy, playerName, dailySeed, edlPerfect }) {
  const leftX = 436;
  const rightEdge = 1032;
  const rankCol = rankPalette(rank);

  /* ---- Tiêu đề chứng nhận ---- */
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#4fb8c9';
  ctx.font = '600 12.5px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(copy.certEyebrow, leftX, 64);

  ctx.fillStyle = '#f2e6d4';
  ctx.font = '700 28px "Barlow Condensed", "Segoe UI", sans-serif';
  ctx.fillText(copy.certTitle, leftX, 98);

  /* ---- Khối tên phi hành gia ---- */
  const crewW = 424;
  const crewH = 68;
  const crewY = 116;
  roundRectPath(ctx, leftX, crewY, crewW, crewH, 5);
  ctx.fillStyle = 'rgba(17, 25, 38, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(79, 184, 201, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#e8a33d';
  ctx.fillRect(leftX, crewY, 3.5, crewH);

  ctx.fillStyle = '#8497aa';
  ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(copy.crewLabel, leftX + 16, crewY + 23);

  ctx.fillStyle = '#eaf1f8';
  ctx.font = '700 22px "Be Vietnam Pro", "Segoe UI", sans-serif';
  const safeCrew = fitText(ctx, playerName.toUpperCase(), crewW - 32);
  ctx.fillText(safeCrew, leftX + 16, crewY + 53);

  /* ---- Huy hiệu xếp hạng S / A / B lớn góc phải ---- */
  const crestX = 878;
  const crestY = 46;
  const crestW = rightEdge - crestX;
  const crestH = 138;

  ctx.save();
  ctx.shadowColor = rankCol.glow;
  ctx.shadowBlur = 20;
  chamferRectPath(ctx, crestX, crestY, crestW, crestH, 12);
  ctx.fillStyle = '#0e1624';
  ctx.fill();
  ctx.strokeStyle = rankCol.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  chamferRectPath(ctx, crestX + 5, crestY + 5, crestW - 10, crestH - 10, 9);
  ctx.fillStyle = rankCol.soft;
  ctx.fill();

  ctx.save();
  ctx.fillStyle = rankCol.main;
  ctx.shadowColor = rankCol.glow;
  ctx.shadowBlur = 18;
  ctx.font = '700 66px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(rank, crestX + crestW / 2, crestY + 86);
  ctx.restore();

  const rankText = rank === 'S' ? copy.rankS : rank === 'A' ? copy.rankA : copy.rankB;
  ctx.fillStyle = rankCol.main;
  ctx.font = '700 12px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(rankText, crestX + crestW / 2, crestY + 118);

  /* ---- Lưới 4 chỉ số kỹ thuật 2x2 ---- */
  const f = facts || {};
  const hasBudget = f.budgetPct !== null && f.budgetPct !== undefined
    || f.budgetMusd !== null && f.budgetMusd !== undefined;
  let budgetLabel = copy.statBudget;
  let budgetVal = copy.noData;
  if (hasBudget) {
    const parts = [];
    if (f.budgetPct !== null && f.budgetPct !== undefined) {
      parts.push(`${fmtOneDec(f.budgetPct, lang)}%`);
    }
    if (f.budgetMusd !== null && f.budgetMusd !== undefined) {
      parts.push(`${fmtInt(f.budgetMusd, lang)} M`);
    }
    budgetVal = parts.join(' · ') || copy.noData;
  } else if (f.costMusd !== null && f.costMusd !== undefined) {
    budgetLabel = copy.statCost;
    budgetVal = `${fmtInt(f.costMusd, lang)} M`;
  }

  const tiles = [
    {
      label: copy.statSols,
      value: f.sols === null || f.sols === undefined
        ? copy.noData
        : `${fmtInt(f.sols, lang)} ${copy.unitSol}`,
      accent: '#e8a33d',
    },
    {
      label: budgetLabel,
      value: budgetVal,
      accent: '#4fb8c9',
    },
    {
      label: copy.statMass,
      value: f.massKg === null || f.massKg === undefined
        ? copy.noData
        : `${fmtInt(f.massKg, lang)} kg`,
      accent: '#4fb8c9',
    },
    {
      label: copy.statFlight,
      value: f.flightDays === null || f.flightDays === undefined
        ? copy.noData
        : `${fmtOneDec(f.flightDays, lang)} ${copy.unitDays}`,
      accent: '#e8a33d',
    },
  ];

  const gridY = 204;
  const colGap = 16;
  const rowGap = 14;
  const tileW = (rightEdge - leftX - colGap) / 2;
  const tileH = 88;

  tiles.forEach((tile, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const tx = leftX + col * (tileW + colGap);
    const ty = gridY + row * (tileH + rowGap);

    roundRectPath(ctx, tx, ty, tileW, tileH, 5);
    ctx.fillStyle = 'rgba(15, 22, 34, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = tile.accent;
    ctx.beginPath();
    ctx.arc(tx + 16, ty + 23, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#8497aa';
    ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(tile.label, tx + 26, ty + 27);

    ctx.fillStyle = '#f2e6d4';
    ctx.font = '700 23px "JetBrains Mono", Consolas, monospace';
    const fittedVal = fitText(ctx, tile.value, tileW - 32);
    ctx.fillText(fittedVal, tx + 16, ty + 66);
  });

  /* ---- Dải huy hiệu phụ: trạng thái giải cứu, EDL hoàn hảo, mã thử thách ngày ---- */
  const chips = [
    {
      text: copy.statusOk,
      stroke: 'rgba(111, 191, 138, 0.65)',
      fill: 'rgba(111, 191, 138, 0.13)',
      color: '#7ce8a0',
    },
  ];
  if (edlPerfect > 0) {
    chips.push({
      text: copy.edlBonus.replace('{n}', String(edlPerfect)),
      stroke: 'rgba(232, 163, 61, 0.72)',
      fill: 'rgba(232, 163, 61, 0.15)',
      color: '#f7cf7c',
    });
  }
  if (dailySeed) {
    chips.push({
      text: copy.dailyTag.replace('{seed}', dailySeed.slice(0, 18)),
      stroke: 'rgba(79, 184, 201, 0.72)',
      fill: 'rgba(79, 184, 201, 0.15)',
      color: '#8fdfe9',
    });
  }

  let chipX = leftX;
  const chipY = 414;
  const chipH = 34;
  ctx.font = '700 12px "JetBrains Mono", Consolas, monospace';
  for (const ch of chips) {
    const padX = 13;
    const w = Math.min(rightEdge - chipX, Math.ceil(ctx.measureText(ch.text).width + padX * 2));
    if (w < 70) break;
    roundRectPath(ctx, chipX, chipY, w, chipH, 4);
    ctx.fillStyle = ch.fill;
    ctx.fill();
    ctx.strokeStyle = ch.stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = ch.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, ch.text, w - padX * 2), chipX + padX, chipY + chipH / 2 + 0.5);
    chipX += w + 10;
  }

  /* ---- Chân xác thực telemetry + mã vạch vector ---- */
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftX, 492.5);
  ctx.lineTo(rightEdge, 492.5);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#72879d';
  ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(copy.footer, leftX, 526);

  /* Mã vạch vector trang trí góc dưới phải */
  const barRand = seededRng(7741);
  let bx = rightEdge - 104;
  while (bx < rightEdge - 4) {
    const bw = barRand() > 0.55 ? 3 : 1.5;
    const bh = 14 + Math.round(barRand() * 10);
    ctx.fillStyle = barRand() > 0.7 ? 'rgba(232, 163, 61, 0.55)' : 'rgba(79, 184, 201, 0.42)';
    ctx.fillRect(bx, 536 - bh, bw, bh);
    bx += bw + (barRand() > 0.5 ? 3 : 2);
  }
}

export function renderMissionPatchCanvas(facts, rank = 'B', lang = getLang()) {
  const safeLang = lang === 'en' ? 'en' : 'vi';
  const safeRank = rank === 'S' || rank === 'A' ? rank : 'B';
  const copy = COPY[safeLang];
  const playerName = readLocal('smdg.playerName') || 'ARES-III';
  const dailySeed = readLocal('smdg.dailySeed');
  const edlPerfect = Math.max(
    0,
    Math.floor(Number(typeof window !== 'undefined' ? window.__p2EdlPerfectCount : 0) || 0),
  );

  const canvas = document.createElement('canvas');
  canvas.width = PATCH_W;
  canvas.height = PATCH_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rankCol = rankPalette(safeRank);
  drawBackgroundAndFrame(ctx, rankCol);
  drawMissionEmblem(ctx, copy);
  drawRightPanel(ctx, {
    facts,
    rank: safeRank,
    lang: safeLang,
    copy,
    playerName,
    dailySeed,
    edlPerfect,
  });

  return canvas;
}

function triggerDownloadFromUrl(url, fileName) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function flashPatchButton(copy, explicitBtn) {
  const btn = explicitBtn || (typeof document !== 'undefined' ? document.querySelector('.te-sum-patch') : null);
  if (!btn) return;
  const labelEl = btn.querySelector('.te-sum-patch-label') || btn;
  if (!btn.dataset.origLabel) {
    btn.dataset.origLabel = labelEl.textContent || '';
  }
  labelEl.textContent = copy.btnSaved;
  btn.classList.add('is-saved');
  if (btn._patchResetTimer) window.clearTimeout(btn._patchResetTimer);
  btn._patchResetTimer = window.setTimeout(() => {
    btn.classList.remove('is-saved');
    if (btn.dataset.origLabel) labelEl.textContent = btn.dataset.origLabel;
  }, 2800);
}

export function downloadMissionPatch(facts, rank = 'B', lang = getLang(), btnEl = null) {
  const safeLang = lang === 'en' ? 'en' : 'vi';
  const safeRank = rank === 'S' || rank === 'A' ? rank : 'B';
  const copy = COPY[safeLang];
  const fileName = `HORIZON-IV-Rank-${safeRank}.png`;
  const canvas = renderMissionPatchCanvas(facts, safeRank, safeLang);

  return new Promise((resolve) => {
    const finishOk = () => {
      try { playUiConfirm(); } catch { /* bỏ qua */ }
      flashPatchButton(copy, btnEl);
      resolve(true);
    };

    try {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
          if (blob) {
            const objUrl = URL.createObjectURL(blob);
            triggerDownloadFromUrl(objUrl, fileName);
            window.setTimeout(() => URL.revokeObjectURL(objUrl), 10000);
            finishOk();
            return;
          }
          const dataUrl = canvas.toDataURL('image/png');
          triggerDownloadFromUrl(dataUrl, fileName);
          finishOk();
        }, 'image/png');
        return;
      }
      const dataUrl = canvas.toDataURL('image/png');
      triggerDownloadFromUrl(dataUrl, fileName);
      finishOk();
    } catch (err) {
      console.error('[mission-patch] không xuất được PNG', err);
      resolve(false);
    }
  });
}
