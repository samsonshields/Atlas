"""Generate both artifacts together or compare without writing to the checkout."""

import argparse
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from atlas.main import app

parser = argparse.ArgumentParser()
parser.add_argument("--check", action="store_true")
args = parser.parse_args()

with TemporaryDirectory() as directory:
    spec = Path(directory) / "openapi.json"
    types = Path(directory) / "schema.d.ts"
    spec.write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n")
    subprocess.run(
        ["contracts/node_modules/.bin/openapi-typescript", spec, "-o", types],
        check=True,
    )
    stale = []
    for generated, target in [
        (spec, Path("contracts/openapi.json")),
        (types, Path("web/src/api/schema.d.ts")),
    ]:
        if args.check:
            if not target.exists() or generated.read_bytes() != target.read_bytes():
                stale.append(str(target))
        else:
            target.write_bytes(generated.read_bytes())
    if stale:
        raise SystemExit(f"Run make contracts to refresh: {', '.join(stale)}")
