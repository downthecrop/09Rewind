import {
  createApp,
  ref,
  onMounted,
} from "../vendor/vue.esm-browser.prod.js";
import {
  cleanUsername,
  formatCompact,
  formatNumber,
  rankMovement,
  reportRankBucket,
  reportUrl,
  skillIconClass,
  titleCase,
} from "./xp.js";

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

createApp({
  setup() {
    const errorMessage = ref("");
    const profile = ref(null);
    const saving = ref(false);
    const saveError = ref("");
    const moveCopy = (move) => {
      const rank = `#${formatNumber(move.newRank)}`;
      return move.oldRank === null || move.movement === 0
        ? rank
        : `#${formatNumber(move.oldRank)} → ${rank}`;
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

    const fetchPlayer = async (folder, name) =>
      fetchJson(`./json/${folder}/${encodeURIComponent(name)}.json`);

    const fetchLeaderboard = async (name) => {
      const rankings = await fetchJson(`./json/report-ranks/${reportRankBucket(name)}.json`);
      if (!Object.hasOwn(rankings, name)) return null;

      const [rank, previousRank, lanePage, movements = []] = rankings[name];
      const page = await fetchJson(`./json/xp/lanes/${lanePage}.json`).catch((error) => {
        console.warn("Unable to load leaderboard neighbors", error);
        return [];
      });
      const lane = page
        .filter(([position]) => Math.abs(position - rank) <= 2)
        .map(([position, player, experience, level]) => ({
          rank: position, player, experience, level, self: position === rank,
        }));
      return { rank, previousRank, movements, lane };
    };

    const buildProfileData = (cleanName, displayName, oldData, newData, leaderboard) => {
      const isNew = oldData === null;
      const skills = buildSkillStats(oldData ?? buildDummyOldData(), newData);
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

      const rankedSkills = [...skills].sort((a, b) => b.xpGained - a.xpGained);
      const favouriteSkill = rankedSkills[0];
      const skillGains = rankedSkills
        .slice(0, 5)
        .filter((skill) => skill.xpGained > 0)
        .map((skill) => ({
          ...skill,
          width: `${(skill.xpGained / favouriteSkill.xpGained) * 100}%`,
        }));

      const { rank, previousRank, movements = [], lane = [] } = leaderboard ?? {};
      return {
        cleanedName: cleanName,
        displayName: displayName || cleanName,
        isNew,
        overallRank: rank ? { rank, previousRank, movement: rankMovement(rank, previousRank) } : null,
        favouriteSkill,
        skillGains,
        topSkillGains: rankedSkills.slice(0, 3),
        movements,
        lane,
        totalOldXp,
        totalNewXp,
        totalXpGained,
        totalNewLevel,
        levelsGained: Math.max(0, totalNewLevel - totalOldLevel),
      };
    };

    onMounted(async () => {
      const username = (new URLSearchParams(window.location.search).get("player") || "").trim();
      document.querySelector(".lookup input").value = username;
      const cleaned = cleanUsername(username);
      if (!cleaned) {
        errorMessage.value = "Enter a username to unwrap.";
        return;
      }

      try {
        const [leaderboard, oldData, newData] = await Promise.all([
          fetchLeaderboard(cleaned).catch((error) => {
            console.warn("Unable to load leaderboard data", error);
            return null;
          }),
          fetchPlayer("OLD_player_saves", cleaned).catch((error) => {
            if (error.status === 404) return null;
            throw error;
          }),
          fetchPlayer("NEW_player_saves", cleaned),
        ]);
        profile.value = buildProfileData(cleaned, username, oldData, newData, leaderboard);
      } catch (error) {
        errorMessage.value = error.status === 404
          ? "We couldn't find you in the December 2026 capture."
          : "Your report couldn't load. Refresh the page to try again.";
      }
    });

    const saveImage = async () => {
      if (!profile.value || saving.value) return;
      saving.value = true;
      saveError.value = "";
      try {
        const { downloadShareCard } = await import("./share-card.js");
        await downloadShareCard(profile.value);
      } catch (error) {
        console.warn("Unable to save the share card", error);
        saveError.value = "Couldn’t save the image. Please try again.";
      } finally {
        saving.value = false;
      }
    };

    return {
      errorMessage,
      profile,
      saving,
      saveError,
      saveImage,
      formatNumber,
      formatCompact,
      titleCase,
      moveCopy,
      reportUrl,
      skillIconClass,
    };
  },
}).mount("#report");
