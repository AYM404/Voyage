"""Sample a running Voyage process tree using Linux procfs. No third-party modules."""
import argparse
import os
import time
from pathlib import Path


def snapshot(root):
    processes = {}
    for path in Path('/proc').glob('[0-9]*/stat'):
        try:
            fields = path.read_text().rsplit(')', 1)[1].split()
            # proc(5) fields 4, 14, 15 and 22, following the command in parentheses.
            processes[int(path.parent.name)] = (int(fields[1]), int(fields[11]) + int(fields[12]), fields[19])
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue
    if root not in processes:
        raise SystemExit('Application exited or PID was not found.')
    tree = {root}
    while True:
        children = {pid for pid, (parent, _, _) in processes.items() if parent in tree}
        if children <= tree:
            break
        tree.update(children)
    return {(pid, processes[pid][2]): processes[pid][1] for pid in tree}


def pss_mib(pid):
    for line in Path(f'/proc/{pid}/smaps_rollup').read_text().splitlines():
        if line.startswith('Pss:'):
            return int(line.split()[1]) / 1024
    raise SystemExit('Proportional memory is unavailable.')


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('pid', type=int)
parser.add_argument('--seconds', type=int, default=10)
args = parser.parse_args()
if args.seconds < 1:
    parser.error('Use a positive number of seconds.')
start = snapshot(args.pid)
then = time.monotonic()
time.sleep(args.seconds)
end = snapshot(args.pid)
elapsed = time.monotonic() - then
if start.keys() != end.keys():
    raise SystemExit('The process tree changed. Retry after startup has settled.')
cpu = {key: 100 * (end[key] - start[key]) / os.sysconf('SC_CLK_TCK') / elapsed for key in end}
memory = {pid: pss_mib(pid) for pid, _ in end}
print(f'{len(end)} processes, {elapsed:.1f} s, {sum(cpu.values()):.2f}% of one CPU, {sum(memory.values()):.1f} MiB PSS')
for key in sorted(end):
    pid = key[0]
    name = Path(f'/proc/{pid}/comm').read_text().strip()
    print(f'{pid} {name} {cpu[key]:.2f}% {memory[pid]:.1f} MiB')
