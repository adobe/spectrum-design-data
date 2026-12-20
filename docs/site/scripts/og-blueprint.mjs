// Copyright 2026 Adobe. All rights reserved.
// Blueprint-style social card drawing, shared by the component cards and the default card.
export const CARD = { width: 1200, height: 630 };
export const BLUE = "#3b63fb";
const MARK =
  '<path fill="#eb1000" d="m297.58 444.05-36.45-101.4h-91.46l76.87-193.53 116.65 294.93h138.52L316.8 0H186.23L0 444.05Z"/>';

function grid() {
  let lines = "";
  for (let x = 0; x <= CARD.width; x += 40) {
    const opacity = x % 200 === 0 ? 0.16 : 0.07;
    lines += `<line x1="${x}" y1="0" x2="${x}" y2="${CARD.height}" stroke="${BLUE}" stroke-opacity="${opacity}"/>`;
  }
  for (let y = 0; y <= CARD.height; y += 40) {
    const opacity = y % 200 === 0 ? 0.16 : 0.07;
    lines += `<line x1="0" y1="${y}" x2="${CARD.width}" y2="${y}" stroke="${BLUE}" stroke-opacity="${opacity}"/>`;
  }
  return lines;
}

// Paper, grid, frame and the bottom-right title block (Adobe mark and two placeholder lines).
export function blueprintFrame() {
  return `<rect width="${CARD.width}" height="${CARD.height}" fill="#ffffff"/>${grid()}
<rect x="30" y="30" width="1140" height="570" fill="none" stroke="${BLUE}" stroke-width="2"/>
<rect x="900" y="510" width="270" height="90" fill="#ffffff" stroke="${BLUE}" stroke-width="2"/>
<line x1="990" y1="510" x2="990" y2="600" stroke="${BLUE}" stroke-width="2"/>
<g transform="translate(920 534) scale(0.09)">${MARK}</g>
<line x1="1005" y1="535" x2="1150" y2="535" stroke="${BLUE}" stroke-opacity="0.5" stroke-width="3"/>
<line x1="1005" y1="560" x2="1120" y2="560" stroke="${BLUE}" stroke-opacity="0.3" stroke-width="3"/>`;
}

function line(x1, y1, x2, y2) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${BLUE}" stroke-width="2"/>`;
}

// A dashed box around the preview with width and height dimension lines clear of the title block.
export function previewDrawing(preview, { width, height }) {
  const box = { width: 640, height: 260 };
  const pad = 28;
  const scale = Math.min(box.width / width, box.height / height);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const x = Math.round(CARD.width / 2 - w / 2);
  const y = Math.round(285 - h / 2);
  const bx = x - pad;
  const by = y - pad;
  const bw = w + 2 * pad;
  const bh = h + 2 * pad;
  const dimY = by + bh + 34;
  const dimX = bx + bw + 34;
  return `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#ffffff" fill-opacity="0.85" stroke="${BLUE}" stroke-width="2" stroke-dasharray="10 8"/>
<image x="${x}" y="${y}" width="${w}" height="${h}" xlink:href="data:image/png;base64,${preview.toString("base64")}"/>
${line(bx, dimY, bx + bw, dimY)}${line(bx, dimY - 10, bx, dimY + 10)}${line(bx + bw, dimY - 10, bx + bw, dimY + 10)}
${line(dimX, by, dimX, by + bh)}${line(dimX - 10, by, dimX + 10, by)}${line(dimX - 10, by + bh, dimX + 10, by + bh)}`;
}
