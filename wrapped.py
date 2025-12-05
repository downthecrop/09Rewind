#!/usr/bin/env python3

import os
import sys
import argparse
import datetime as dt
from collections import defaultdict, Counter

import requests


def iso_8601(dt_obj: dt.datetime) -> str:
    if dt_obj.tzinfo is None:
        dt_obj = dt_obj.replace(tzinfo=dt.timezone.utc)
    else:
        dt_obj = dt_obj.astimezone(dt.timezone.utc)
    return dt_obj.strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_date(date_str: str) -> dt.datetime:
    # Accept YYYY-MM-DD; interpret as midnight UTC
    try:
        d = dt.datetime.strptime(date_str, "%Y-%m-%d")
        return d.replace(tzinfo=dt.timezone.utc)
    except ValueError as e:
        raise argparse.ArgumentTypeError(f"Invalid date '{date_str}', expected YYYY-MM-DD") from e


def make_session(base_url: str, token: str) -> requests.Session:
    if not token:
        print("ERROR: GitLab token is required (set GITLAB_TOKEN or use --token)", file=sys.stderr)
        sys.exit(1)
    sess = requests.Session()
    sess.headers.update({"PRIVATE-TOKEN": token.strip()})
    # Sanitize base URL (no trailing slash)
    base_url = base_url.rstrip("/")
    sess.base_url = base_url
    return sess


def paginate(session: requests.Session, url: str, params: dict | None = None):
    # GitLab uses Link headers for pagination; requests exposes them as response.links
    while url:
        resp = session.get(url, params=params)
        try:
            resp.raise_for_status()
        except Exception as e:
            print(f"HTTP error for {url}: {e}", file=sys.stderr)
            sys.exit(1)
        data = resp.json()
        if not isinstance(data, list):
            print(f"Unexpected non-list response from {url}: {data}", file=sys.stderr)
            sys.exit(1)
        for item in data:
            yield item
        links = resp.links or {}
        next_link = links.get("next")
        if next_link:
            url = next_link.get("url")
            params = None  # URL already includes query params
        else:
            break


def fetch_commits(
    session: requests.Session,
    project_id: str,
    since_iso: str,
    until_iso: str,
    all_branches: bool = True,
):
    url = f"{session.base_url}/api/v4/projects/{project_id}/repository/commits"
    # GitLab: since/until inclusive, ISO 8601; with_stats to get additions/deletions
    params = {
        "since": since_iso,
        "until": until_iso,
        "with_stats": "true",
        "per_page": 100,
    }
    if all_branches:
        # "all=true" includes commits from all branches, not just default
        params["all"] = "true"
    return list(paginate(session, url, params=params))


def fetch_merge_requests(
    session: requests.Session,
    project_id: str,
    since_iso: str,
    until_iso: str,
    state: str | None = None,
):
    url = f"{session.base_url}/api/v4/projects/{project_id}/merge_requests"
    params = {
        "created_after": since_iso,
        "created_before": until_iso,
        "scope": "all",
        "per_page": 100,
    }
    if state:
        params["state"] = state
    return list(paginate(session, url, params=params))


def summarize_commits(commits: list[dict]):
    total_commits = 0
    total_additions = 0
    total_deletions = 0

    contributors = {}  # email -> dict
    for c in commits:
        total_commits += 1
        stats = c.get("stats") or {}
        additions = stats.get("additions") or 0
        deletions = stats.get("deletions") or 0
        total_additions += additions
        total_deletions += deletions

        email = c.get("author_email") or "unknown@example.com"
        name = c.get("author_name") or "Unknown"
        key = email.lower()

        if key not in contributors:
            contributors[key] = {
                "name": name,
                "email": email,
                "commits": 0,
                "additions": 0,
                "deletions": 0,
            }
        contributors[key]["commits"] += 1
        contributors[key]["additions"] += additions
        contributors[key]["deletions"] += deletions

    return {
        "total_commits": total_commits,
        "total_additions": total_additions,
        "total_deletions": total_deletions,
        "contributors": contributors,
    }


def summarize_merge_requests(mrs: list[dict]):
    total_mrs = len(mrs)
    authors_counter = Counter()
    for mr in mrs:
        author = mr.get("author") or {}
        username = author.get("username") or author.get("name") or "unknown"
        authors_counter[username] += 1
    return {
        "total_mrs": total_mrs,
        "authors_counter": authors_counter,
    }


def print_wrapped_summary(
    project_id: str,
    since_dt: dt.datetime,
    until_dt: dt.datetime,
    commit_stats: dict,
    mr_created_stats: dict,
    mr_merged_stats: dict,
):
    contributors = commit_stats["contributors"]
    total_contributors = len(contributors)
    total_commits = commit_stats["total_commits"]
    total_additions = commit_stats["total_additions"]
    total_deletions = commit_stats["total_deletions"]
    net_lines = total_additions - total_deletions

    mrs_created = mr_created_stats["total_mrs"]
    mrs_merged = mr_merged_stats["total_mrs"]

    # Header
    print()
    print("=" * 72)
    print(f" GitLab Wrapped for project: {project_id}")
    print(f" Period: {since_dt.date().isoformat()}  →  {until_dt.date().isoformat()}")
    print("=" * 72)
    print()

    # High-level stats
    print("High-level stats")
    print("----------------")
    print(f"Total commits:        {total_commits}")
    print(f"Total lines added:    {total_additions}")
    print(f"Total lines removed:  {total_deletions}")
    print(f"Net lines (added - removed): {net_lines}")
    print(f"Unique commit authors: {total_contributors}")
    print(f"Merge requests created: {mrs_created}")
    print(f"Merge requests merged:  {mrs_merged}")
    print()

    # Top committers by commits
    if contributors:
        print("Top committers by commits")
        print("-------------------------")
        top_by_commits = sorted(
            contributors.values(),
            key=lambda c: c["commits"],
            reverse=True,
        )[:10]
        for idx, c in enumerate(top_by_commits, start=1):
            lines_changed = c["additions"] + c["deletions"]
            print(
                f"{idx:2d}. {c['name']} <{c['email']}> "
                f"- {c['commits']} commits, "
                f"{c['additions']}++ / {c['deletions']}-- "
                f"({lines_changed} total lines touched)"
            )
        print()

        # Top committers by lines touched
        print("Top committers by lines touched (additions + deletions)")
        print("-------------------------------------------------------")
        top_by_lines = sorted(
            contributors.values(),
            key=lambda c: c["additions"] + c["deletions"],
            reverse=True,
        )[:10]
        for idx, c in enumerate(top_by_lines, start=1):
            lines_changed = c["additions"] + c["deletions"]
            print(
                f"{idx:2d}. {c['name']} <{c['email']}> "
                f"- {lines_changed} lines, "
                f"{c['additions']}++ / {c['deletions']}-- "
                f"({c['commits']} commits)"
            )
        print()

    # Top MR authors
    if mr_created_stats["authors_counter"]:
        print("Top merge request authors (by MRs created)")
        print("-----------------------------------------")
        for idx, (username, count) in enumerate(
            mr_created_stats["authors_counter"].most_common(10), start=1
        ):
            print(f"{idx:2d}. {username} - {count} MRs created")
        print()

    if mr_merged_stats["authors_counter"]:
        print("Top merge request authors (by MRs merged)")
        print("----------------------------------------")
        for idx, (username, count) in enumerate(
            mr_merged_stats["authors_counter"].most_common(10), start=1
        ):
            print(f"{idx:2d}. {username} - {count} MRs merged")
        print()

    print("=" * 72)
    print("Done.")
    print("=" * 72)
    print()


def main():
    default_start = dt.datetime(2025, 1, 1, tzinfo=dt.timezone.utc)
    today_utc = dt.datetime.now(dt.timezone.utc)

    parser = argparse.ArgumentParser(
        description="Collect GitLab project stats (lines added/removed, commits, MRs, contributors)."
    )
    parser.add_argument(
        "--url",
        default=os.getenv("GITLAB_URL", "https://gitlab.com"),
        help="Base GitLab URL (default: https://gitlab.com or env GITLAB_URL)",
    )
    parser.add_argument(
        "--token",
        default=os.getenv("GITLAB_TOKEN"),
        help="GitLab access token (env GITLAB_TOKEN if not given). Needs api/read_api scope.",
    )
    parser.add_argument(
        "--project-id",
        default=os.getenv("GITLAB_PROJECT_ID"),
        required=os.getenv("GITLAB_PROJECT_ID") is None,
        help="Project ID or URL-encoded path (e.g. 12345 or group/project). "
             "Can also use env GITLAB_PROJECT_ID.",
    )
    parser.add_argument(
        "--since",
        type=parse_date,
        default=default_start,
        help=f"Start date (YYYY-MM-DD), default: {default_start.date().isoformat()}",
    )
    parser.add_argument(
        "--until",
        type=parse_date,
        default=today_utc,
        help=f"End date (YYYY-MM-DD), default: today in UTC ({today_utc.date().isoformat()})",
    )
    parser.add_argument(
        "--no-all-branches",
        action="store_true",
        help="If set, only consider the default branch (omit all=true).",
    )

    args = parser.parse_args()

    if args.since > args.until:
        print("ERROR: --since must be on or before --until", file=sys.stderr)
        sys.exit(1)

    session = make_session(args.url, args.token)

    since_iso = iso_8601(args.since)
    # Add 23:59:59 to the "until" date so it feels inclusive for whole-day ranges
    until_dt_inclusive = args.until + dt.timedelta(hours=23, minutes=59, seconds=59)
    until_iso = iso_8601(until_dt_inclusive)

    print(f"Fetching commits for project {args.project_id} from {since_iso} to {until_iso} ...")
    commits = fetch_commits(
        session,
        args.project_id,
        since_iso,
        until_iso,
        all_branches=not args.no_all_branches,
    )

    print(f"Fetched {len(commits)} commits. Summarizing commit stats ...")
    commit_stats = summarize_commits(commits)

    print(f"Fetching merge requests created in this window ...")
    mr_created = fetch_merge_requests(
        session,
        args.project_id,
        since_iso,
        until_iso,
        state=None,  # all states, just filtered by created_at
    )
    mr_created_stats = summarize_merge_requests(mr_created)

    print(f"Fetching merge requests created in this window and merged ...")
    # There is no direct "merged_at between dates" filter on the project MR list,
    # so we approximate by "created in window AND state=merged".
    mr_merged = fetch_merge_requests(
        session,
        args.project_id,
        since_iso,
        until_iso,
        state="merged",
    )
    mr_merged_stats = summarize_merge_requests(mr_merged)

    print_wrapped_summary(
        args.project_id,
        args.since,
        until_dt_inclusive,
        commit_stats,
        mr_created_stats,
        mr_merged_stats,
    )


if __name__ == "__main__":
    main()
