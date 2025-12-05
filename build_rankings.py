import argparse
import json
import os
from datetime import datetime, timezone
from typing import Dict, List, Tuple

SKILL_NAMES = [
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
]


def load_players(save_dir: str) -> List[Dict]:
    players = []
    for filename in os.listdir(save_dir):
        if not filename.endswith(".json"):
            continue

        path = os.path.join(save_dir, filename)
        name = os.path.splitext(filename)[0]

        try:
            with open(path, "r") as handle:
                data = json.load(handle)
        except (json.JSONDecodeError, OSError):
            # Skip unreadable player files; these are unlikely but we do not
            # want a single bad file to break the export.
            continue

        levels = [0 for _ in SKILL_NAMES]
        experience = [0.0 for _ in SKILL_NAMES]

        for skill_entry in data.get("skills", []):
            try:
                idx = int(skill_entry.get("id"))
            except (TypeError, ValueError):
                continue

            if 0 <= idx < len(SKILL_NAMES):
                try:
                    levels[idx] = int(float(skill_entry.get("static", 0)))
                except (TypeError, ValueError):
                    levels[idx] = 0

                try:
                    experience[idx] = float(skill_entry.get("experience", 0.0))
                except (TypeError, ValueError):
                    experience[idx] = 0.0

        players.append(
            {
                "name": name,
                "levels": levels,
                "experience": experience,
                "total_level": sum(levels),
                "total_experience": sum(experience),
            }
        )

    return players


def rank_players(
    items: List[Dict], key_fields: Tuple[str, str], top_n: int = 100
) -> List[Dict]:
    primary, secondary = key_fields
    sorted_items = sorted(
        items,
        key=lambda item: (-item[primary], -item[secondary], item["player"]),
    )

    ranked = []
    for idx, entry in enumerate(sorted_items[:top_n], start=1):
        ranked.append(
            {
                "rank": idx,
                "player": entry["player"],
                "level": entry["level"],
                "experience": entry["experience"],
            }
        )

    return ranked


def build_leaderboards(players: List[Dict], top_n: int = 100) -> Dict:
    overall_entries = [
        {
            "player": player["name"],
            "level": player["total_level"],
            "experience": player["total_experience"],
        }
        for player in players
    ]

    skills: Dict[str, Dict[str, List[Dict]]] = {}
    for idx, skill_name in enumerate(SKILL_NAMES):
        per_skill = [
            {
                "player": player["name"],
                "level": player["levels"][idx],
                "experience": player["experience"][idx],
            }
            for player in players
        ]

        skills[skill_name] = {
            "by_level": rank_players(per_skill, ("level", "experience"), top_n),
            "by_experience": rank_players(per_skill, ("experience", "level"), top_n),
        }

    leaderboards = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "player_count": len(players),
        "overall": {
            "by_level": rank_players(
                overall_entries, ("level", "experience"), top_n
            ),
            "by_experience": rank_players(
                overall_entries, ("experience", "level"), top_n
            ),
        },
        "skills": skills,
    }

    return leaderboards


def build_and_write(save_dir: str, output_path: str, top_n: int = 100) -> None:
    players = load_players(save_dir)
    leaderboards = build_leaderboards(players, top_n=top_n)
    leaderboards["source"] = os.path.abspath(save_dir)

    with open(output_path, "w") as handle:
        json.dump(leaderboards, handle, indent=2)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate top player rankings for old and new saves."
    )
    parser.add_argument(
        "--old-dir",
        default="OLD_player_saves",
        help="Directory with OLD player save JSON files.",
    )
    parser.add_argument(
        "--new-dir",
        default="NEW_player_saves",
        help="Directory with NEW player save JSON files.",
    )
    parser.add_argument(
        "--old-output",
        default="topOLD.json",
        help="Output path for OLD rankings JSON.",
    )
    parser.add_argument(
        "--new-output",
        default="topNEW.json",
        help="Output path for NEW rankings JSON.",
    )
    parser.add_argument(
        "--top",
        type=int,
        default=100,
        help="Number of players to include in each leaderboard.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    build_and_write(args.old_dir, args.old_output, top_n=args.top)
    build_and_write(args.new_dir, args.new_output, top_n=args.top)


if __name__ == "__main__":
    main()
