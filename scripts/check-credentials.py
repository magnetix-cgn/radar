#!/usr/bin/env python3
"""Reject tracked runtime credentials and literal secrets in configuration files."""

import argparse
import json
from pathlib import Path, PurePosixPath
import re
import subprocess


SENSITIVE = re.compile(r"(?:^|[_-])(?:password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|client[_-]?secret)(?:$|[_-])", re.I)
REFERENCE = re.compile(r"(?:file|path|ref|name|id|url|env|enabled|length|timeout|expires|ttl|algorithm|type)$", re.I)
PLACEHOLDER = re.compile(r"(?:\$\{[A-Z_][A-Z0-9_]*(?::-[^}]*)?\}|\$\{\{\s*(?:secrets|vars|env)\.[A-Za-z0-9_]+\s*\}\}|<[A-Z_][A-Z0-9_]*>|YOUR_[A-Z0-9_]+|REPLACE_ME|CHANGEME)")
ASSIGNMENT = re.compile(r'''["']?([A-Za-z_][A-Za-z0-9_-]*)["']?\s*(?:=>|:|=)\s*(.*)''')
CONFIG_SUFFIXES = {".json", ".yaml", ".yml", ".toml", ".ini", ".conf", ".cfg", ".env"}


def configuration(path):
    name = PurePosixPath(path).name
    if name == "status.json":
        return False
    parts = name.split(".")
    return (any("." + part in CONFIG_SUFFIXES for part in parts[1:])
            or name.startswith(".env") or (
                PurePosixPath(name).suffix == ".php" and "config" in PurePosixPath(path).parts))


def sensitive(key):
    return (bool(SENSITIVE.search(key)) and not REFERENCE.search(key)
            and not key.lower().startswith(("needs_", "requires_", "has_", "uses_")))


def placeholder(value):
    # Empty fields are deliberate placeholders. Null/false are disabled credentials.
    if value is None or value is False or value == "":
        return True
    if not isinstance(value, str):
        return False
    # Do not permit a real secret hidden in a shell default expansion.
    if ":-" in value:
        return False
    if re.fullmatch(r"\$\{[A-Z_][A-Z0-9_]*:\?[^}]*\}", value):
        return True
    return bool(PLACEHOLDER.fullmatch(value))


def json_findings(value, path, output):
    if isinstance(value, dict):
        for key, item in value.items():
            if sensitive(key) and not placeholder(item):
                output.append((path, 0, "literal_credential"))
            elif isinstance(item, (dict, list)):
                json_findings(item, path, output)
    elif isinstance(value, list):
        for item in value:
            json_findings(item, path, output)


def inspect(path, data):
    findings = []
    name = PurePosixPath(path).name
    template = any(part in name.split(".") for part in ("example", "template", "dist", "sample"))
    if ((name == ".env" or name.startswith(".env.")) and not template
            or name in {"id_rsa", "id_ed25519", "id_dsa"}
            or name.endswith((".p12", ".pfx", ".key"))
            or ("credentials" in name.lower() and PurePosixPath(name).suffix in CONFIG_SUFFIXES
                and not template and name != "credentials.registry.json")
            or path in {"settings/config.json", "config/nextcloud/settings.json"}):
        return [(path, 0, "runtime_credential_file")]
    if not configuration(path):
        return findings
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return [(path, 0, "unreadable_configuration")]
    if ".json" in Path(name).suffixes:
        try:
            json_findings(json.loads(text), path, findings)
            return findings
        except ValueError:
            return [(path, 0, "invalid_json_configuration")]
    for number, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith(("#", ";", "//")):
            continue
        for match in ASSIGNMENT.finditer(line):
            key, value = match.groups()
            if not sensitive(key):
                continue
            value = re.sub(r"\s+[#;].*$", "", value).strip().rstrip(",;").strip()
            if value[:1] in {"'", '"'} and value[-1:] == value[:1]:
                value = value[1:-1]
            if value in {"null", "false", "~"} or placeholder(value):
                continue
            # Laravel's standard runtime lookup is allowed only with an empty default.
            if re.fullmatch(r'''env\(["'][A-Z_][A-Z0-9_]*["'](?:,\s*(?:["']["']|null))?\)''', value):
                continue
            findings.append((path, number, "literal_credential"))
    return findings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--staged", action="store_true")
    parser.add_argument("--ref", help="Inspect a committed tree instead of the index")
    args = parser.parse_args()
    command = ["git", "-C", str(args.repo)]
    # Always inspect Git objects, never ignored runtime files or symlink targets.
    listing = subprocess.check_output(command + (["ls-tree", "-r", "-z", args.ref] if args.ref
                                                else ["ls-files", "--stage", "-z"]))
    findings = []
    for record in listing.split(b"\0"):
        if not record:
            continue
        metadata, path_bytes = record.split(b"\t", 1)
        fields = metadata.decode().split()
        mode, oid, stage = (fields[0], fields[2], "0") if args.ref else fields
        path = path_bytes.decode("utf-8")
        if stage != "0":
            findings.append((path, 0, "unmerged_index"))
            continue
        if mode == "160000":
            continue
        if not configuration(path):
            findings.extend(inspect(path, b""))
            continue
        data = subprocess.check_output(command + ["cat-file", "blob", oid])
        findings.extend(inspect(path, data))
    for path, line, reason in findings:
        # JSON escaping prevents path-based terminal control injection.
        print(json.dumps({"path": path, "line": line, "reason": reason}))
    print(f"Configuration credential policy: {len(findings)} violation(s).")
    return bool(findings)


if __name__ == "__main__":
    raise SystemExit(main())
