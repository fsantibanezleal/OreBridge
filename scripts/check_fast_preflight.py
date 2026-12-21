"""Run inexpensive release guards before pushing a logical unit."""
import argparse
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", help="Previous commit for contract version comparison")
    args = parser.parse_args()
    commands = [
        [sys.executable, "-m", "ruff", "check", "data-pipeline", "tests", "scripts", "app"],
        [sys.executable, "scripts/check_version_coherence.py"],
        [sys.executable, "scripts/check_contract_versions.py", *(["--base", args.base] if args.base else [])],
        [sys.executable, "scripts/check_readiness.py"],
        [sys.executable, "scripts/check_sdd.py"],
        [sys.executable, "scripts/check_ci_budget.py"],
    ]
    for command in commands:
        subprocess.run(command, check=True)


if __name__ == "__main__":
    main()
