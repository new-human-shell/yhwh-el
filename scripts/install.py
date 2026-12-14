"""Install the standalone El runtime and command links into a Unix prefix."""

from pathlib import Path
import hashlib
import json
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
COMMANDS = ("yhwh-el", "cvnt", "nhs", "review", "thwh")
MANUALS = ("man1/yhwh-el.1", "man5/rc.5", "man7/prefix.7", "man7/prefixes.7")
PAYLOAD = ("bin", "etc", "include", "lib", "mnt", "share", "src", "var/declarative", "var/tmp/yhwh/default/ui")


def targets(prefix):
    for command in COMMANDS:
        yield prefix / "bin" / command, f"../lib/yhwh-el/bin/{command}"
    for manual in MANUALS:
        yield prefix / "share/man" / manual, f"../../../lib/yhwh-el/share/man/{manual}"


def check_link(link, destination):
    if link.is_symlink() and str(link.readlink()) == destination:
        return
    if link.exists() or link.is_symlink():
        raise RuntimeError(f"Cannot replace {link}.")


def inventory(runtime, marker):
    entries = {}
    for path in runtime.rglob("*"):
        if path == marker or "__pycache__" in path.parts:
            continue
        relative = str(path.relative_to(runtime))
        if path.is_symlink():
            entries[relative] = ["link", str(path.readlink())]
        elif path.is_file():
            with path.open("rb") as file:
                entries[relative] = ["sha256", hashlib.file_digest(file, "sha256").hexdigest()]
    return entries


def main(action, prefix):
    runtime = prefix / "lib/yhwh-el"
    marker = runtime / ".yhwh-el-install"
    links = tuple(targets(prefix))
    if not runtime.is_symlink() and marker.is_file():
        if inventory(runtime, marker) != json.loads(marker.read_text()):
            raise RuntimeError(f"Preserved the modified runtime at {runtime}.")
    if action == "uninstall":
        for link, destination in links:
            if link.is_symlink() and str(link.readlink()) == destination:
                link.unlink()
        if runtime.is_symlink() and runtime.resolve() == ROOT:
            runtime.unlink()
        elif marker.is_file():
            shutil.rmtree(runtime)
        return

    for link, destination in links:
        check_link(link, destination)
    if runtime.is_symlink() and runtime.resolve() != ROOT:
        raise RuntimeError(f"Cannot replace {runtime}.")
    if runtime.exists() and not runtime.is_symlink() and not marker.is_file():
        raise RuntimeError(f"Cannot replace {runtime}.")

    runtime.parent.mkdir(parents=True, exist_ok=True)
    if action == "develop":
        if not runtime.is_symlink():
            if runtime.exists():
                shutil.rmtree(runtime)
            runtime.symlink_to(ROOT, target_is_directory=True)
    else:
        with tempfile.TemporaryDirectory(prefix=".yhwh-el-", dir=runtime.parent) as directory:
            candidate = Path(directory) / "yhwh-el"
            candidate.mkdir()
            for path in PAYLOAD:
                (candidate / path).parent.mkdir(parents=True, exist_ok=True)
                ignore = shutil.ignore_patterns("screenshots", "wheel-venv", "wheel-cache", "keys-prefix.*", "__pycache__")
                shutil.copytree(ROOT / path, candidate / path, symlinks=True, ignore=ignore)
            candidate_marker = candidate / marker.name
            candidate_marker.write_text(json.dumps(inventory(candidate, candidate_marker)))
            backup = Path(directory) / "previous"
            if runtime.is_symlink() or runtime.exists():
                runtime.rename(backup)
            try:
                candidate.rename(runtime)
            except OSError:
                if backup.is_symlink() or backup.exists():
                    backup.rename(runtime)
                raise
    for link, destination in links:
        link.parent.mkdir(parents=True, exist_ok=True)
        if not link.is_symlink():
            link.symlink_to(destination)


try:
    main(sys.argv[1], Path(sys.argv[2]).expanduser().resolve())
except (OSError, RuntimeError) as error:
    sys.exit(f"yhwh-el: {error}")
