import { formatCompact, formatNumber, skillIcon, titleCase } from "./xp.js";

const WIDTH = 1200;
const HEIGHT = 800;

async function loadIcon(skill) {
  const image = new Image();
  image.src = skillIcon(skill);
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

export async function downloadShareCard(profile) {
  const skills = profile.topSkillGains;
  const [icons] = await Promise.all([
    Promise.all(skills.map(({ name }) => loadIcon(name))),
    document.fonts.load('600 64px "Fraunces"'),
    document.fonts.load('700 24px "DM Sans"'),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  const theme = getComputedStyle(document.documentElement);
  const color = (name) => theme.getPropertyValue(`--${name}`).trim();

  function text(value, x, y, size, palette = "text", options = {}) {
    const { display = false, bold = false, align = "left", maxWidth = Infinity } = options;
    ctx.fillStyle = color(palette);
    ctx.font = display ? `600 ${size}px Fraunces, Georgia, serif` : `${bold ? 700 : 400} ${size}px "DM Sans", sans-serif`;
    ctx.textAlign = align;
    if (Number.isFinite(maxWidth)) ctx.fillText(value, x, y, maxWidth);
    else ctx.fillText(value, x, y);
  }

  function panel(x, y, width, height, palette = "panel") {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 16);
    ctx.fillStyle = color(palette);
    ctx.fill();
    ctx.strokeStyle = color("line");
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function line(x, y, width) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.strokeStyle = color("line");
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, color("share-glow"));
  background.addColorStop(0.56, color("card"));
  background.addColorStop(1, color("bg"));
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.beginPath();
  ctx.roundRect(30, 30, WIDTH - 60, HEIGHT - 60, 23);
  ctx.strokeStyle = color("line");
  ctx.lineWidth = 2;
  ctx.stroke();

  text("2009SCAPE WRAPPED · 2026", 68, 86, 18, "accent-2", { bold: true });
  text(profile.displayName, 68, 158, 71, "text", { display: true, maxWidth: 795 });
  text("December 2025 → December 2026", 70, 194, 23, "muted");

  const overall = profile.overallRank;
  panel(884, 77, 248, 126, "bg-secondary");
  if (profile.isNew) {
    panel(1006, 65, 114, 29);
    text("NEW PLAYER", 1063, 85, 13, "accent-2", { bold: true, align: "center" });
  }
  text(overall ? "OVERALL XP RANK" : "TOTAL LEVEL", 903, 110, 15, "muted", { bold: true });
  text(overall ? `#${formatNumber(overall.rank)}` : formatNumber(profile.totalNewLevel),
    903, 157, 42, "accent", { display: true, maxWidth: 208 });
  if (overall && overall.previousRank !== null) {
    const { direction, label } = overall.movement;
    const movementColor = { up: "success", down: "danger", steady: "muted" }[direction];
    text(`#${formatNumber(overall.previousRank)} → #${formatNumber(overall.rank)}`, 903, 183, 16, "muted");
    text(label, 1113, 183, 16, movementColor, { bold: true, align: "right" });
  }

  const stats = [
    ["TOTAL XP GAINED", `+${formatCompact(profile.totalXpGained)}`],
    ["TOTAL XP", formatCompact(profile.totalNewXp)],
    ["LEVELS GAINED", `+${formatNumber(profile.levelsGained)}`],
  ];
  stats.forEach(([label, value], index) => {
    const x = 68 + index * 360;
    panel(x, 227, 344, 121, "bg-secondary");
    text(label, x + 22, 265, 17, "muted", { bold: true });
    text(value, x + 22, 324, 47, "accent", { display: true, maxWidth: 300 });
  });

  panel(68, 374, 539, 314);
  text("Top skill gains", 92, 429, 34, "text", { display: true });
  skills.forEach((skill, index) => {
    const y = 487 + index * 65;
    if (index > 0) line(92, y - 36, 491);
    const icon = icons[index];
    if (icon) {
      const scale = 32 / Math.max(icon.naturalWidth, icon.naturalHeight);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(icon, 94, y - 24, icon.naturalWidth * scale, icon.naturalHeight * scale);
    }
    text(titleCase(skill.name), 138, y, 25, "text", { bold: true });
    text(`+${formatCompact(skill.xpGained)} XP`, 583, y, 22, "accent", { align: "right" });
  });

  panel(623, 374, 509, 314);
  const movements = profile.movements.slice(0, 3);
  text(movements.length ? "Leaderboard moves" : "Season totals", 648, 429, 34, "text", { display: true });
  const details = movements.length
    ? movements.map((move) => [
      move.label,
      move.oldRank === null ? `New at #${formatNumber(move.newRank)}` : `#${formatNumber(move.oldRank)} → #${formatNumber(move.newRank)}`,
    ])
    : [
      ["December 2025 XP", formatCompact(profile.totalOldXp)],
      ["December 2026 XP", formatCompact(profile.totalNewXp)],
      ["Total level", formatNumber(profile.totalNewLevel)],
    ];
  details.forEach(([label, value], index) => {
    const y = 487 + index * 65;
    if (index > 0) line(648, y - 36, 459);
    text(label, 648, y, 23, "text", { bold: true });
    text(value, 1107, y, 22, "accent-2", { align: "right" });
  });
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `${profile.cleanedName || "wrapped"}-wrapped-2026.png`;
  link.click();
}
