"""Offline core tests. Run python3 -B -m unittest discover -s core."""
import datetime as dt
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))

import daily_review
import knowledge
import memory_library
import recall
import store as s
import taskboard
import workspace_search


class LocalWorkspace(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.enterContext(patch.dict(os.environ, HOME=str(self.home)))
        self.enterContext(patch.multiple(s, HOME=self.home, DATA=self.home/'test'/'data', VAULT=None))
        s.init()

    def test_empty_bootstrap_and_reopen(self):
        for key in ('chats', 'projects', 'memory', 'lists'):
            self.assertEqual(s.bootstrap()[key], [])
        self.assertEqual(s.bootstrap()['tasks']['active'], 0)
        project = s.edit('project', dict(name='Draft', brief='First edition'))
        s.edit('project', dict(**project, rev=1, name='Draft', brief='Second edition'))
        with self.assertRaises(s.Invalid):
            s.edit('project', dict(**project, rev=1, name='Stale'))
        s.edit('list', dict(title='Supplies', items=[dict(text='Ink')]))
        s.init()
        self.assertEqual(s.bootstrap()['projects'][0]['brief'], 'Second edition')
        self.assertEqual(s.bootstrap()['lists'][0]['items'][0]['text'], 'Ink')
        self.assertEqual(list(self.home.iterdir()), [self.home/'test'])

    def test_task_receipts_scope_and_transitions(self):
        project = s.edit('project', dict(name='Print'))['id']
        add = dict(action='create', request=s.ident(), title='Approve proof', project=project, due=s.today())
        task = taskboard.request(add)
        self.assertEqual(taskboard.request(add), task)
        self.assertEqual(taskboard.request(dict(action='list',status='today'))['total'], 1)
        self.assertFalse(taskboard.request(dict(action='list'), assistant=True)['tasks'])
        change = dict(action='update', id=task['id'], rev=1, request=s.ident(), status='done')
        self.assertEqual(taskboard.request(change)['rev'], 2)
        with self.assertRaises(s.Invalid):
            taskboard.request(dict(change, request=s.ident()))
        self.assertEqual(s.bootstrap()['tasks']['active'], 0)
        self.assertEqual(taskboard.request(dict(action='inbox'))['messages'], [])
        self.assertEqual(taskboard.request(dict(action='routines'))['items'], [])
        with self.assertRaises(s.Invalid):
            taskboard.request(dict(add, request=s.ident(), source=dict(kind='external')))

    def test_memory_review_and_forgetting(self):
        draft = dict(scope='main', body='Prefer paperback editions')
        stage = knowledge.request(dict(action='stage', request=s.ident(), operation='create', draft=draft))
        self.assertEqual(s.bootstrap()['memory'], [])
        save = dict(id=stage['id'], rev=stage['rev'], digest=stage['digest'], request=s.ident(),
                    confirm='save', confirmed_scope='main')
        with self.assertRaises(s.Invalid):
            knowledge.commit(dict(save, confirmed_scope='work'))
        result = knowledge.commit(save)
        self.assertEqual(knowledge.commit(save)['receipt'], result['receipt'])
        memory_id = result['receipt']['memory_id']
        self.assertEqual(recall.request(dict(query='paperback'))['records'][0]['id'], memory_id)
        s.edit('memory', dict(id=memory_id, rev=1, forget=True))
        self.assertFalse(recall.request(dict(query='paperback'))['records'])

    def test_audience_and_search(self):
        s.edit('memory', dict(scope='work', body='A private checklist'))
        s.edit('memory', dict(scope='main', body='A shared checklist'))
        s.edit('project', dict(name='Checklist'))
        taskboard.request(dict(action='create',request=s.ident(),title='Read the checklist'))
        self.assertEqual(len(recall.request(dict(corpus='knowledge',query='checklist'))['records']),1)
        result = workspace_search.request(dict(query='checklist'))
        self.assertEqual({g['kind']:g['matched'] for g in result['groups']},
                         dict(knowledge=2,tasks=1,projects=1,conversations=0))
        self.assertFalse(result['partial'])

    def test_vault_off_by_default(self):
        with patch('os.scandir', side_effect=AssertionError('Unexpected vault scan')):
            self.assertEqual(memory_library.request({})['coverage']['obsidian']['status'], 'not_configured')
            with self.assertRaises(s.Invalid):
                recall.request(dict(corpus='vault',query='project'))

    @unittest.skipUnless(hasattr(os,'O_NOFOLLOW') and os.open in os.supports_dir_fd, 'Vault needs POSIX directory descriptors')
    def test_optional_vault_is_read_only_and_filtered(self):
        root = self.home/'notebook'
        folder = root/'Ideas'
        folder.mkdir(parents=True)
        note = folder/'Writing.md'
        note.write_text('Handmade paper')
        (folder/'Hidden.md').write_text('---\nprivate: true\n---\nHidden paper')
        external = self.home/'Outside.md'
        external.write_text('Outside paper')
        (folder/'Redirect.md').symlink_to(external)
        with patch.object(s, 'VAULT', root):
            hit = memory_library.request(dict(action='search',query='paper'))
            self.assertEqual([r['id'] for r in hit['records']], ['vault:Ideas/Writing.md'])
            self.assertEqual(hit['records'][0]['read_only'], True)
            self.assertEqual(len(recall.request(dict(corpus='knowledge',query='paper'))['records']),1)
            with self.assertRaises(s.Invalid):
                memory_library.request(dict(action='get',ids=['vault:Ideas/../../Outside.md']))
        self.assertEqual(note.read_text(), 'Handmade paper')
        self.assertFalse(s.bootstrap()['memory'])

    def test_review_collects_only_completed_main_turns(self):
        stamp = int((dt.datetime.now(s.ZONE)-dt.timedelta(days=1)).replace(hour=12).timestamp())
        with s.db(True) as c:
            for topic in ('main','work'):
                chat = s.ident()
                c.execute('INSERT INTO chats VALUES(?,?,?,?,?,0)',(chat,topic,'',topic,stamp))
                c.execute('INSERT INTO turns VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                          (s.ident(),chat,topic,'assistant','When is the proof due?','The proof is due tomorrow.',
                           'local','done',stamp,stamp,'[]'))
                self.assertEqual(c.execute('SELECT count(*) FROM turns WHERE chat=?',(chat,)).fetchone()[0], 1)
        self.assertTrue(s.conversation(chat)['turns'])
        collect = dict(action='collect',window='daily')
        self.assertEqual(daily_review.request(collect)['counts']['created'], 1)
        self.assertEqual(daily_review.request(collect)['counts']['created'], 0)
        candidate = daily_review.request(dict(action='list'))['candidates'][0]
        daily_review.request(dict(action='stage', id=candidate['id'], hash=candidate['hash'],
                                  request=s.ident(), body='Check the print proof'))
        self.assertEqual(s.bootstrap()['knowledgeReviews']['count'], 1)
        self.assertFalse(s.bootstrap()['memory'])


if __name__ == '__main__':
    unittest.main()
