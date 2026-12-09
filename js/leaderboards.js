import { computed, createApp, onMounted, ref, shallowRef, watch } from "../vendor/vue.esm-browser.prod.js";
import { cleanUsername, formatCompact, formatNumber, ladderUrl, rankMovement, reportUrl, skillIconClass, skillOrder, titleCase } from "./xp.js";

const PAGE_SIZE = 50;
const skills = [...skillOrder].sort();
const requestedSkill = new URLSearchParams(window.location.search).get("skill");
const skill = skills.includes(requestedSkill) ? requestedSkill : "";
const board = skill || "overall";

createApp({
  setup() {
    const rows = shallowRef([]);
    const loading = ref(true);
    const error = ref("");
    const query = ref("");
    const page = ref(1);

    const matched = computed(() => {
      const name = cleanUsername(query.value);
      return name ? rows.value.filter((row) => row.player.includes(name)) : rows.value;
    });
    const pageCount = computed(() => Math.ceil(matched.value.length / PAGE_SIZE));
    const firstRow = computed(() => (page.value - 1) * PAGE_SIZE + 1);
    const lastRow = computed(() => Math.min(firstRow.value + PAGE_SIZE - 1, matched.value.length));
    const visibleRows = computed(() => matched.value.slice(firstRow.value - 1, lastRow.value));

    watch(query, () => { page.value = 1; });

    const jumpToPage = (event) => {
      const input = event.currentTarget;
      const requestedPage = Math.trunc(input.valueAsNumber) || 1;
      page.value = Math.min(Math.max(1, requestedPage), pageCount.value);
      input.value = page.value;
    };

    onMounted(async () => {
      try {
        const response = await fetch(`./json/xp/${board}.json`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        rows.value = data.map(([player, experience, gained, previousRank], index) => {
          const rank = index + 1;
          return { rank, player, experience, gained, movement: rankMovement(rank, previousRank) };
        });
      } catch (cause) {
        console.warn("Unable to load the XP ladder", cause);
        error.value = "The XP ladder couldn’t load. Refresh the page to try again.";
      } finally {
        loading.value = false;
      }
    });

    return {
      skill, skills, loading, error, query, page, matched, pageCount, firstRow,
      lastRow, visibleRows, jumpToPage, skillIconClass, titleCase, ladderUrl, reportUrl, formatNumber, formatCompact,
    };
  },
}).mount("#ladder-app");
