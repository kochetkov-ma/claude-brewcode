import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('setup_loader', Path(__file__).resolve().parents[1] / 'scripts/check-setup-loader.py')
loader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(loader)

TITLE = '# fixture'
# Stands in for `codex`: answers from FAKE_CODEX, stalls or closes stdout where a case asks for it.
FAKE = '''import json, os, sys, time
fake = json.loads(os.environ['FAKE_CODEX'])
if 'debug' in sys.argv:
    print(json.dumps({'instructions': fake['prompt']}))
    sys.exit(0)
for line in sys.stdin:
    request = json.loads(line)
    if 'id' not in request:
        continue
    if fake['stdout'] == 'closed':
        sys.exit(0)
    if fake['stdout'] == 'partial':
        sys.stdout.write('{"id":')
        sys.stdout.flush()
        time.sleep(60)
    print(json.dumps({'id': request['id'], 'result': fake.get(request['method'], {})}), flush=True)
'''


def answers(root, enabled=True, names=('docs', 'review'), errors=(), agents=True, plugins=False, prompt=TITLE, stdout='open'):
    skills = [dict(name=name, path=f'{root}/.codex/skills/{name}/SKILL.md', scope='repo', enabled=enabled) for name in names]
    # A user's skill whose folder lies in this repository is not a project skill.
    skills.append(dict(name='own', path=f'{root}/brewtools/own/SKILL.md', scope='user', enabled=True))
    return {'stdout': stdout, 'prompt': prompt, 'skills/list': {'data': [{'skills': skills, 'errors': list(errors)}]},
            'config/read': {'config': {'agents': {'enabled': agents}, 'features': {'plugins': plugins, 'remote_plugin': False}}}}


CASES = [
    ('everything loaded', {}, 60, "['docs', 'review']"),
    ('a disabled skill', dict(enabled=False), 60, "project skills: want ['docs', 'review'] enabled, Codex has [('docs', False), ('review', False)]"),
    ('a skill Codex does not find', dict(names=('docs',)), 60, "project skills: want ['docs', 'review'] enabled, Codex has [('docs', True)]"),
    ('a skill Codex cannot read', dict(errors=['bad']), 60, 'skill discovery errors: 1'),
    ('agents off', dict(agents=False), 60, 'agents are disabled'),
    ('plugins on', dict(plugins=True), 60, 'plugins are not disabled'),
    ('a prompt without AGENTS.md', dict(prompt='other'), 60, 'AGENTS.md is not in the prompt'),
    ('half a line, then silence', dict(stdout='partial'), 2, 'initialize: timed out'),
    ('a server that closes stdout', dict(stdout='closed'), 60, 'initialize: app-server stdout closed'),
]


class LoaderTest(unittest.TestCase):
    def test_given_a_codex_when_probed_then_the_exact_verdict_and_no_process_left(self):
        for name, change, timeout, expected in CASES:
            with self.subTest(name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp).resolve()
                for skill in ('docs', 'review'):
                    (root / '.codex/skills' / skill).mkdir(parents=True)
                (root / 'AGENTS.md').write_text(f'{TITLE}\n')
                (root / 'codex').write_text(f'#!{sys.executable}\n{FAKE}')
                (root / 'codex').chmod(0o755)
                started, popen = [], subprocess.Popen

                def record(*args, **kwargs):
                    started.append(popen(*args, **kwargs))
                    return started[-1]

                env = dict(PATH=f'{root}{os.pathsep}{os.environ["PATH"]}', FAKE_CODEX=json.dumps(answers(root, **change)))
                with patch.dict(os.environ, env), patch.object(loader.subprocess, 'Popen', record):
                    try:
                        verdict = str(loader.probe(root, root, timeout=timeout))
                    except RuntimeError as error:
                        verdict = str(error)
                self.assertEqual((verdict, [process.returncode is None for process in started]), (expected, [False] * len(started)), name)


if __name__ == '__main__':
    unittest.main()
