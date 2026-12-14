import argparse

from atlas.db import engine, migrate
from atlas.db.seed import publish
from atlas.repository.synthetic import load_demo

parser = argparse.ArgumentParser()
parser.add_argument("action", choices=["migrate", "seed"])
if parser.parse_args().action == "migrate":
    migrate(engine())
else:
    print("Synthetic release:", publish(engine(), load_demo()))
