#!/bin/sh
set -eu
# Local rehearsal only. A private parent keeps mounted files accessible to container UIDs.
umask 077
mkdir -p .cache/rc-secrets
chmod 700 .cache/rc-secrets
for role in operator reader; do
    file=".cache/rc-secrets/$role"
    if [ ! -e "$file" ]; then
        python3 -c 'import secrets,sys; open(sys.argv[1], "x").write(secrets.token_hex(32))' "$file"
        chmod 444 "$file"
    fi
done
