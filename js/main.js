import {
  createApp,
  ref,
  computed,
  onMounted,
} from "https://unpkg.com/vue@3/dist/vue.esm-browser.js";

const SKILL_NAMES = [
  "attack",
  "defence",
  "strength",
  "hitpoints",
  "ranged",
  "prayer",
  "magic",
  "cooking",
  "woodcutting",
  "fletching",
  "fishing",
  "firemaking",
  "crafting",
  "smithing",
  "mining",
  "herblore",
  "agility",
  "thieving",
  "slayer",
  "farming",
  "runecrafting",
  "hunter",
  "construction",
  "summoning",
];

const SKILL_ICON_SLUGS = {
  hitpoints: "hitpoints",
  runecrafting: "runecrafting",
};

const ICON_BASE =
  "https://2009scape.org/site/img/hiscores/skill_icon_";

const SKILL_COLORS = {
  attack: "#f08080",
  defence: "#89c4ff",
  strength: "#ff9b4c",
  hitpoints: "#e06666",
  ranged: "#8cd17d",
  prayer: "#d2c7ff",
  magic: "#7eb6ff",
  cooking: "#f6b73c",
  woodcutting: "#3fbf7f",
  fletching: "#9be564",
  fishing: "#5ab4ff",
  firemaking: "#ff7f50",
  crafting: "#f2a2e8",
  smithing: "#a0a5b5",
  mining: "#8c7d6b",
  herblore: "#3ad29f",
  agility: "#c5e3ff",
  thieving: "#dca3ff",
  slayer: "#c97eff",
  farming: "#7ed957",
  runecrafting: "#c5b4ff",
  hunter: "#b5d68d",
  construction: "#d2b48c",
  summoning: "#8ab6d6",
};

const numberFormatter = new Intl.NumberFormat("en-US");
const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const titleCase = (value) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : "";

const cleanUsername = (value) => value.trim().replace(/\s+/g, "_").toLowerCase();

const skillIcon = (name) => {
  const key = (name || "").toLowerCase();
  const slug = SKILL_ICON_SLUGS[key] || key;
  return `${ICON_BASE}${slug}1eccb.gif`;
};

const skillColor = (name) => {
  const key = (name || "").toLowerCase();
  return SKILL_COLORS[key] || "#4cd4ff";
};

const toFloat = (value) => {
  const num = parseFloat(value);
  return Number.isFinite(num) ? num : 0;
};

const toInt = (value) => {
  const num = parseInt(value, 10);
  return Number.isFinite(num) ? num : 0;
};

const findSkillEntry = (skills, idx) =>
  (skills || []).find((entry) => parseInt(entry.id, 10) === idx) || {};

function findMovement(cleanedName, oldList = [], newList = [], label) {
  if (!Array.isArray(newList)) return null;
  const target = cleanedName.toLowerCase();
  const newEntry = newList.find(
    (item) => (item.player || "").toLowerCase() === target,
  );
  if (!newEntry) return null;

  const oldEntry = (oldList || []).find(
    (item) => (item.player || "").toLowerCase() === target,
  );

  return {
    label,
    newRank: newEntry.rank,
    oldRank: oldEntry ? oldEntry.rank : null,
    movement: oldEntry ? oldEntry.rank - newEntry.rank : null,
  };
}

function buildSkillStats(oldData, newData) {
  return SKILL_NAMES.map((name, idx) => {
    const oldSkill = findSkillEntry(oldData?.skills, idx);
    const newSkill = findSkillEntry(newData?.skills, idx);

    const oldXp = toFloat(oldSkill.experience);
    const newXp = toFloat(newSkill.experience);
    const oldLevel = toInt(oldSkill.static);
    const newLevel = toInt(newSkill.static);

    return {
      id: idx,
      name,
      oldXp,
      newXp,
      xpGained: Math.max(0, newXp - oldXp),
      oldLevel,
      newLevel,
      levelGained: Math.max(0, newLevel - oldLevel),
    };
  });
}

function computeMovements(cleanedName, lbBundle) {
  if (!lbBundle?.old || !lbBundle?.new) {
    return [];
  }

  const entries = [];

  const addMove = (label, oldList = [], newList = []) => {
    const move = findMovement(cleanedName, oldList, newList, label);
    if (move) entries.push(move);
  };

  addMove(
    "Overall",
    lbBundle.old.overall?.by_experience,
    lbBundle.new.overall?.by_experience,
  );

  SKILL_NAMES.forEach((skill) => {
    addMove(
      titleCase(skill),
      lbBundle.old.skills?.[skill]?.by_experience,
      lbBundle.new.skills?.[skill]?.by_experience,
    );
  });

  const scored = entries
    .map((entry) => ({
      ...entry,
      score:
        entry.oldRank === null
          ? 150 - entry.newRank // Reward breaking into the board
          : entry.movement,
    }));

  const improvements = scored.filter((entry) => entry.score > 0);
  const pool = improvements.length ? improvements : scored;

  pool.sort((a, b) => b.score - a.score || a.newRank - b.newRank);
  return pool.slice(0, 5);
}

function computeOverallMovement(cleanedName, lbBundle) {
  if (!lbBundle?.old || !lbBundle?.new) return null;
  return findMovement(
    cleanedName,
    lbBundle.old.overall?.by_level || lbBundle.old.overall?.by_experience,
    lbBundle.new.overall?.by_level || lbBundle.new.overall?.by_experience,
    "Overall",
  );
}

function computeLeaderboardSpot(cleanedName, lbBundle) {
  const list =
    lbBundle?.new?.overall?.by_level ||
    lbBundle?.new?.overall?.by_experience;
  if (!Array.isArray(list)) return null;
  const target = cleanedName.toLowerCase();
  const idx = list.findIndex(
    (entry) => (entry.player || "").toLowerCase() === target,
  );
  if (idx === -1) return null;
  const start = Math.max(0, idx - 2);
  const end = Math.min(list.length, idx + 3);
  const entries = list.slice(start, end).map((entry) => ({
    ...entry,
    self: (entry.player || "").toLowerCase() === target,
  }));
  return { entries, index: idx };
}

createApp({
  setup() {
    const username = ref("");
    const loading = ref(false);
    const errorMessage = ref("");
    const profile = ref(null);
    const leaderboards = ref({ old: null, new: null });
    const gitlabData = ref(null);
    const leaderboardsLoaded = ref(false);
    const gitlabLoaded = ref(false);

    const cleanedUsername = computed(() => cleanUsername(username.value || ""));

    const formatNumber = (value) =>
      numberFormatter.format(Math.round(value || 0));
    const formatCompact = (value) =>
      compactFormatter.format(Math.round(value || 0));

    const topCommitters = computed(
      () => gitlabData.value?.top_committers_by_commits || [],
    );

    const topMergeAuthors = computed(() =>
      (gitlabData.value?.top_merge_request_authors_by_created || []).slice(
        0,
        5,
      ),
    );

    const skillBarWidth = (skill, topXp) => {
      if (!topXp) return "8%";
      const percent = Math.max(8, Math.round((skill.xpGained / topXp) * 100));
      return `${Math.min(percent, 100)}%`;
    };

    const moveCopy = (move) => {
      if (move.oldRank === null) {
        return `New entry at #${move.newRank}`;
      }
      if (move.movement > 0) {
        return `Position ${move.oldRank} → ${move.newRank}`;
      }
      if (move.movement === 0) {
        return `Holding #${move.newRank}`;
      }
      return `Position ${move.oldRank} → ${move.newRank}`;
    };

    const shortSkill = (name) => (name ? name.slice(0, 3).toUpperCase() : "");

const movementIcon = (label) => {
  const key = (label || "").toLowerCase();
  if (key === "overall") return `${ICON_BASE}overall1eccb.gif`;
  return skillIcon(key);
};

const buildDummyOldData = () => {
  const skills = SKILL_NAMES.map((_, idx) => ({
    id: String(idx),
    experience: "0.0",
    static: "1",
    dynamic: "1",
  }));
  return { skills, info: {} };
};

    const fetchJson = async (path) => {
      const response = await fetch(path);
      if (!response.ok) {
        const error = new Error(`Failed to fetch ${path}`);
        error.status = response.status;
        throw error;
      }
      return response.json();
    };

    const loadLeaderboards = async () => {
      if (leaderboardsLoaded.value) return;
      try {
        const [oldLb, newLb] = await Promise.all([
          fetchJson("./json/topOLD.json"),
          fetchJson("./json/topNEW.json"),
        ]);
        leaderboards.value = { old: oldLb, new: newLb };
        leaderboardsLoaded.value = true;
      } catch (err) {
        console.warn("Unable to load leaderboard data", err);
      }
    };

    const loadGitlab = async () => {
      if (gitlabLoaded.value) return;
      try {
        gitlabData.value = await fetchJson("./json/gitlab.json");
        gitlabLoaded.value = true;
      } catch (err) {
        console.warn("Unable to load gitlab.json", err);
      }
    };

    onMounted(() => {
      loadLeaderboards();
      loadGitlab();
    });

    const fetchPlayer = async (folder, name) =>
      fetchJson(`./json/${folder}/${name}.json`);

    const buildProfileData = (cleanName, displayName, oldData, newData) => {
      const skills = buildSkillStats(oldData, newData);
      const totalOldXp = skills.reduce((sum, skill) => sum + skill.oldXp, 0);
      const totalNewXp = skills.reduce((sum, skill) => sum + skill.newXp, 0);
      const totalXpGained = Math.max(0, totalNewXp - totalOldXp);

      const totalOldLevel = skills.reduce(
        (sum, skill) => sum + skill.oldLevel,
        0,
      );
      const totalNewLevel = skills.reduce(
        (sum, skill) => sum + skill.newLevel,
        0,
      );

      const favouriteSkill = skills.reduce((best, skill) =>
        skill.xpGained > best.xpGained ? skill : best,
      );

      const topSkillGains = [...skills]
        .sort((a, b) => b.xpGained - a.xpGained)
        .slice(0, 3);

      const movements = computeMovements(cleanName, leaderboards.value);
      const overallMovement = computeOverallMovement(
        cleanName,
        leaderboards.value,
      );
      const laneSpot = computeLeaderboardSpot(cleanName, leaderboards.value);

      return {
        cleanedName: cleanName,
        displayName: displayName || cleanName,
        skills,
        favouriteSkill,
        topSkillGains,
        movements,
        overallMovement,
        laneSpot,
        totalOldXp,
        totalNewXp,
        totalXpGained,
        totalOldLevel,
        totalNewLevel,
        levelsGained: Math.max(0, totalNewLevel - totalOldLevel),
      };
    };

    const skylineSpec = computed(() => {
      const gains = profile.value?.skills || [];
      const data = gains
        .filter((skill) => skill.xpGained > 0)
        .sort((a, b) => b.xpGained - a.xpGained)
        .slice(0, 5);

      const max = data.reduce(
        (acc, skill) => Math.max(acc, skill.xpGained),
        0,
      );

      const chartHeight = data.length * 30 + 20;
      const chartWidth = 140;

      const bars = data.map((skill, idx) => {
        const width = max ? (skill.xpGained / max) * chartWidth : 0;
        const y = 12 + idx * 30;
        return {
          ...skill,
          width,
          y,
          short: shortSkill(skill.name),
          color: skillColor(skill.name),
        };
      });

      return { bars, width: chartWidth, height: chartHeight, max };
    });

    const topLineTactician = computed(() =>
      (gitlabData.value?.top_committers_by_lines_touched || [])[0] || null,
    );

    const topLineHeroes = computed(() =>
      (gitlabData.value?.top_committers_by_lines_touched || []).slice(0, 5),
    );

    const overallMovementLabel = computed(() => {
      const move = profile.value?.overallMovement;
      if (!move) return "Not in the top 100 yet — keep pushing!";
      if (move.oldRank === null) return `Overall rank: #${move.newRank} (new!)`;
      if (move.movement > 0)
        return `Overall rank: #${move.newRank} (+${move.movement})`;
      if (move.movement === 0) return `Overall rank: #${move.newRank} (steady)`;
      return `Overall rank: #${move.newRank} (${move.movement})`;
    });

    const avgLinesPerCommit = computed(() => {
      const stats = gitlabData.value?.high_level_stats;
      if (!stats || !stats.total_commits) return 0;
      return (stats.net_lines || 0) / stats.total_commits;
    });

    const handleSubmit = async () => {
      errorMessage.value = "";
      profile.value = null;

      const cleaned = cleanedUsername.value;
      if (!cleaned) {
        errorMessage.value = "Enter a username to unwrap.";
        return;
      }

      loading.value = true;
      try {
        await loadLeaderboards();
        await loadGitlab();

        let oldData;
        try {
          oldData = await fetchPlayer("OLD_player_saves", cleaned);
        } catch (err) {
          // If no historical data, fall back to a zeroed snapshot so everyone can play.
          oldData = buildDummyOldData();
        }

        let newData;
        try {
          newData = await fetchPlayer("NEW_player_saves", cleaned);
        } catch (err) {
          errorMessage.value =
            "We couldn't find a fresh save for you in today's capture.";
          return;
        }

        profile.value = buildProfileData(
          cleaned,
          username.value.trim(),
          oldData,
          newData,
        );
      } finally {
        loading.value = false;
      }
    };

    const saveScreenshot = async () => {
      if (!profile.value || typeof html2canvas === "undefined") return;
      const node = document.getElementById("wrapped-card");
      if (!node) return;

      const canvas = await html2canvas(node, {
        backgroundColor: "#050915",
        scale: 2,
        useCORS: true,
      });
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `${profile.value.cleanedName || "wrapped"}.png`;
      link.click();
    };

    return {
      username,
      cleanedUsername,
      loading,
      errorMessage,
      profile,
      gitlabData,
      topCommitters,
      handleSubmit,
      saveScreenshot,
      formatNumber,
      formatCompact,
      titleCase,
      skillBarWidth,
      moveCopy,
      skillIcon,
      movementIcon,
      shortSkill,
      topMergeAuthors,
      topLineTactician,
      topLineHeroes,
      avgLinesPerCommit,
      overallMovement: computed(() => profile.value?.overallMovement || null),
      overallMovementLabel,
      leaderboardSpot: computed(() => profile.value?.laneSpot || null),
      skylineSpec,
    };
  },
}).mount("#app");
