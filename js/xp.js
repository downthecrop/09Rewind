export const skillOrder = [
  "attack", "hitpoints", "mining",
  "strength", "agility", "smithing",
  "defence", "herblore", "fishing",
  "ranged", "thieving", "cooking",
  "prayer", "crafting", "firemaking",
  "magic", "fletching", "woodcutting",
  "runecrafting", "slayer", "farming",
  "construction", "hunter", "summoning",
];

const numberFormatter = new Intl.NumberFormat("en-US");
const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatNumber = (value) => numberFormatter.format(Math.round(value || 0));
export const formatCompact = (value) =>
  Math.abs(Math.round(value || 0)) < 1000 ? formatNumber(value) : compactFormatter.format(value);

export function rankMovement(rank, previousRank) {
  if (previousRank === undefined) return null;
  if (previousRank === null) {
    return { direction: "new", label: "New", description: "New to the ladder since 2025" };
  }
  const change = previousRank - rank;
  if (change === 0) {
    return { direction: "steady", label: "0", description: "Rank unchanged since 2025" };
  }
  const rising = change > 0;
  const places = formatNumber(Math.abs(change));
  return {
    direction: rising ? "up" : "down",
    label: `${rising ? "↑" : "↓"} ${places}`,
    description: `${rising ? "Up" : "Down"} ${places} ${places === "1" ? "place" : "places"} from #${formatNumber(previousRank)} in 2025`,
  };
}

export const titleCase = (value) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : "";

export const cleanUsername = (value) => value.trim().replace(/\s+/g, "_").toLowerCase();

export const skillIcon = (name) => `./icons/skill_icon_${(name || "").toLowerCase()}1eccb.gif`;

export const skillIconClass = (name) => `icon-${name.toLowerCase()}`;

export const REPORT_RANK_BUCKETS = 128;

export function reportRankBucket(name) {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.codePointAt(0)) >>> 0;
  return hash % REPORT_RANK_BUCKETS;
}

export const ladderUrl = (skill) =>
  skill ? `./leaderboards.html?skill=${encodeURIComponent(skill)}` : "./leaderboards.html";

export const reportUrl = (player) => `./report.html?player=${encodeURIComponent(player)}`;
