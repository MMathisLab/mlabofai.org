#!/usr/bin/env python3
"""Collect live DeepLabCut repository stats for mlabofai.org.

Writes a small JSON file that the DeepLabCut page reads to show
GitHub stars, forks, contributors, commits and the lines changed
between the very first commit and today, plus the total lines added and
removed by every change merged into main ("churn").

Usage:
    python scripts/dlc_stats.py --repo-path /tmp/dlc.git --out assets/data/dlc-stats.json

Needs: git, network access to api.github.com. Set GITHUB_TOKEN to avoid
the 60-requests-per-hour limit for anonymous API calls.
If the API is unreachable, the previous values in the output file are kept.
"""
import argparse
import datetime as dt
import json
import os
import re
import subprocess
import urllib.request

REPO = "DeepLabCut/DeepLabCut"
API = "https://api.github.com/repos/" + REPO


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout.strip()


def api(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "mlabofai-stats"})
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r), r.headers


def contributor_count():
    # One contributor per page: the "last" page number in the Link header is the total.
    data, headers = api(API + "/contributors?per_page=1&anon=1")
    m = re.search(r'[?&]page=(\d+)>; rel="last"', headers.get("Link", ""))
    return int(m.group(1)) if m else len(data)


SKIP = (".pdf", ".lock")  # binary-like or generated files that git still counts as text


def category(path):
    f = path.rstrip("}").lower()
    if f.endswith(".py"):
        return "python"
    if f.endswith(".ipynb"):
        return "notebooks"
    if f.endswith((".md", ".rst", ".txt")):
        return "docs"
    if f.endswith((".cpp", ".hxx", ".h", ".c", ".hpp", ".pyx", ".cu")):
        return "cpp"
    return "other"


def churn(repo):
    """Sum of lines added and removed by every change on main.

    Walks the main branch (first parent), so each merged pull request is
    counted once as its merged diff and nothing is double counted.
    """
    log = git(repo, "log", "HEAD", "--first-parent", "--diff-merges=first-parent", "--numstat", "--format=@%h")
    added = removed = updates = 0
    by_cat = {}
    for line in log.splitlines():
        if line.startswith("@"):
            updates += 1
            continue
        parts = line.split("\t")
        if len(parts) != 3 or parts[0] == "-" or parts[2].lower().rstrip("}").endswith(SKIP):
            continue
        a, d = int(parts[0]), int(parts[1])
        added += a
        removed += d
        c = by_cat.setdefault(category(parts[2]), [0, 0])
        c[0] += a
        c[1] += d
    return {
        "churn_added": added,
        "churn_removed": removed,
        "churn_total": added + removed,
        "main_updates": updates,
        "churn_by_type": {k: v[0] + v[1] for k, v in sorted(by_cat.items(), key=lambda kv: -sum(kv[1]))},
    }


CFG = "deeplabcut/pose_estimation_pytorch/config"
ZOO = "deeplabcut/modelzoo"


def ls(repo, path):
    out = git(repo, "ls-tree", "-r", "--name-only", "HEAD", path + "/")
    return [l for l in out.splitlines() if l]


def model_inventory(repo):
    """Pose architectures, detectors and pretrained models shipped in DeepLabCut's main branch."""
    fam = {}
    for f in ls(repo, CFG):
        rel = f[len(CFG) + 1:]
        if "/" not in rel or not rel.endswith(".yaml"):
            continue
        folder, name = rel.split("/", 1)
        name = name[:-5]
        if folder in ("base",):
            continue
        if folder == "backbones":
            folder = name.split("_")[0]  # resnet, hrnet, cspnext
        fam.setdefault(folder, []).append(name)
    detectors = sorted(fam.pop("detectors", []))
    superanimals = []
    for f in ls(repo, ZOO + "/project_configs"):
        if not f.endswith(".yaml"):
            continue
        txt = git(repo, "show", "HEAD:" + f)
        n, in_bp = 0, False
        for line in txt.splitlines():
            if line.startswith("bodyparts:"):
                in_bp = True
                continue
            if in_bp:
                if line.startswith("- "):
                    n += 1
                elif line.strip() and not line.startswith(" "):
                    break
        superanimals.append({"name": f.rsplit("/", 1)[1][:-5], "keypoints": n})
    m2f = json.loads(git(repo, "show", "HEAD:" + ZOO + "/models_to_framework.json"))
    lifters = sorted(k for k in m2f if k.startswith("fmpose3d"))
    families = {k: sorted(v) for k, v in sorted(fam.items())}
    return {
        "families": families,
        "variants": sum(len(v) for v in families.values()),
        "detectors": detectors,
        "superanimals": sorted(superanimals, key=lambda x: x["name"]),
        "lifters_3d": lifters,
    }


def git_stats(repo):
    roots = git(repo, "rev-list", "--max-parents=0", "HEAD").split()
    # The repository's first commit: the earliest root by commit date.
    first = min(roots, key=lambda c: int(git(repo, "show", "-s", "--format=%ct", c)))
    shortstat = git(repo, "diff", "--shortstat", first, "HEAD")
    nums = {k: int(v) for v, k in re.findall(r"(\d+) (file|insertion|deletion)", shortstat)}
    return {
        "first_commit": first,
        "first_commit_date": git(repo, "show", "-s", "--format=%cs", first),
        "head_commit": git(repo, "rev-parse", "HEAD"),
        "head_commit_date": git(repo, "show", "-s", "--format=%cs", "HEAD"),
        "commits": int(git(repo, "rev-list", "--count", "HEAD")),
        "files_changed": nums.get("file", 0),
        "lines_added": nums.get("insertion", 0),
        "lines_removed": nums.get("deletion", 0),
        "lines_changed": nums.get("insertion", 0) + nums.get("deletion", 0),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo-path", required=True, help="local clone of DeepLabCut (bare or partial is fine)")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    out = {}
    if os.path.exists(args.out):
        with open(args.out) as f:
            out = json.load(f)

    out.update(git_stats(args.repo_path))
    out.update(churn(args.repo_path))
    out["models"] = model_inventory(args.repo_path)
    out.pop("software", None)
    try:
        repo, _ = api(API)
        out.update(stars=repo["stargazers_count"], forks=repo["forks_count"], watchers=repo["subscribers_count"])
        out["contributors"] = contributor_count()
        out["api_ok"] = True
    except Exception as e:  # keep last known values
        out["api_ok"] = False
        out["api_error"] = str(e)[:200]

    out["updated_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(out, f, indent=2)
        f.write("\n")
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
