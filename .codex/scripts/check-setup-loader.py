#!/usr/bin/env python3
"""Asks the local Codex what it loads here: project skills, config, AGENTS.md. Starts no model turn.
Usage: python3 -B check-setup-loader.py <repo> --home <CODEX_HOME that trusts the repo>; rc 1 = something is not loaded."""
import argparse
import json
import os
from pathlib import Path
import selectors
import subprocess
import tempfile
import time


def app_server(root, env, calls, timeout):
    """Results of the calls in order, each within `timeout` seconds; the server is always stopped."""
    with tempfile.TemporaryFile() as stderr:
        process = subprocess.Popen(['codex', '-C', str(root), 'app-server', '--strict-config', '--stdio'],
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=stderr, env=env)
        selector = selectors.DefaultSelector()
        selector.register(process.stdout, selectors.EVENT_READ)
        buffer = bytearray()

        def send(message):
            process.stdin.write((json.dumps(message) + '\n').encode())
            process.stdin.flush()

        def answer(number, method):
            deadline = time.monotonic() + timeout
            while time.monotonic() < deadline:
                while b'\n' in buffer:
                    line, _, buffer[:] = buffer.partition(b'\n')
                    response = json.loads(line)
                    if response.get('id') == number:
                        if 'error' in response:
                            raise RuntimeError(f'{method}: {response["error"].get("message", "RPC error")}')
                        return response['result']
                if selector.select(timeout=max(0, min(0.2, deadline - time.monotonic()))):
                    chunk = os.read(process.stdout.fileno(), 65536)
                    if not chunk:
                        raise RuntimeError(f'{method}: app-server stdout closed')
                    buffer.extend(chunk)
            raise RuntimeError(f'{method}: timed out')

        try:
            results = []
            for number, (method, params) in enumerate(calls, 1):
                send(dict(id=number, method=method, params=params))
                results.append(answer(number, method))
                if method == 'initialize':
                    send(dict(method='initialized'))
            return results
        finally:
            selector.close()
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
            process.stdin.close()
            process.stdout.close()


def probe(root, home, timeout=60):
    root = root.resolve()
    env = dict(os.environ, CODEX_HOME=str(home))
    _, config, listed = app_server(root, env, [
        ('initialize', dict(clientInfo=dict(name='setup-probe', version='1'), capabilities=dict(experimentalApi=True))),
        ('config/read', dict(cwd=str(root))),
        ('skills/list', dict(cwds=[str(root)], forceReload=True)),
    ], timeout)

    groups = listed.get('data', [])
    errors = [error for group in groups for error in group.get('errors', [])]
    if errors:
        raise RuntimeError(f'skill discovery errors: {len(errors)}')
    skills = {skill['name']: skill.get('enabled') for group in groups for skill in group.get('skills', [])
              if skill.get('scope') == 'repo' and Path(skill['path']).is_relative_to(root)}
    expected = {path.name: True for path in (root / '.codex/skills').iterdir()}
    if skills != expected:
        raise RuntimeError(f'project skills: want {sorted(expected)} enabled, Codex has {sorted(skills.items())}')

    effective = config.get('config', {})
    agents, features = effective.get('agents') or {}, effective.get('features') or {}
    if agents.get('enabled') is not True:
        raise RuntimeError('agents are disabled')
    if features.get('plugins') is not False or features.get('remote_plugin') is not False:
        raise RuntimeError('plugins are not disabled')

    prompt = subprocess.run(['codex', '-C', str(root), 'debug', 'prompt-input', 'setup probe'],
                            env=env, capture_output=True, text=True, timeout=timeout)
    if prompt.returncode != 0:
        raise RuntimeError(f'debug prompt-input exited: {prompt.returncode}')
    title = (root / 'AGENTS.md').read_text(encoding='utf-8').splitlines()[0]
    if title not in prompt.stdout:
        raise RuntimeError('AGENTS.md is not in the prompt')
    return sorted(skills)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('root', type=Path)
    parser.add_argument('--home', type=Path, required=True)
    args = parser.parse_args()
    print(f'Codex loads AGENTS.md and the skills {", ".join(probe(args.root, args.home.resolve()))}')
