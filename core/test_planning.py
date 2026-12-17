"""Owner decisions, goals and recurring check-ins in a disposable workspace."""
import datetime as dt
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import store
import planning
import taskboard


class PlanningTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.multiple(store, DATA=Path(temp.name)/'data', VAULT=None))
        store.init()
        self.project = store.edit('project', dict(name='Print'))['id']
        self.other = store.edit('project', dict(name='Audio'))['id']

    def add(self,kind,**fields):
        return planning.request(dict(action='create',request=store.ident(),kind=kind,
                                     title='Print samples',project=self.project,**fields))

    def test_scope_revision_and_retry(self):
        with self.assertRaises(store.Invalid):
            planning.request(dict(action='create',request=store.ident(),kind='decision',title='Paper?'))
        record = self.add('decision',detail='Which paper?')
        self.assertEqual(len(planning.today({'action':'list'})['questions']),1)
        self.assertFalse(planning.request(dict(action='list',project=self.other))['items'])
        resolve = dict(action='resolve',request=store.ident(),answer='Uncoated.',**record)
        after = planning.request(resolve)
        self.assertEqual(planning.request(resolve),after)
        with self.assertRaises(store.Invalid):
            planning.request(dict(resolve, answer='Coated.'))
        with self.assertRaises(store.Invalid):
            planning.request(dict(resolve, request=store.ident()))
        self.assertFalse(planning.today({'action':'list'})['questions'])
        store.init()
        self.assertEqual(planning.request({'action':'list'})['items'][0]['answer'],'Uncoated.')

    def test_grouping_owner_scope_and_original(self):
        def create(project):
            return taskboard.request(dict(action='create',request=store.ident(),title='Pick an edition',project=project))
        task = create(self.project)
        foreign = create(self.other)
        with self.assertRaises(store.Invalid):
            self.add('goal', steps=[task['id'],foreign['id']])
        self.assertFalse(planning.request({'action':'list'})['items'])
        goal = self.add('goal',steps=[task['id']])
        with self.assertRaises(store.Invalid):
            self.add('goal',steps=[task['id']])
        get = dict(action='get',id=task['id'],project=self.project)
        self.assertNotIn('group_id',taskboard.request(get,assistant=True))
        self.assertNotIn('group_id',taskboard.request(dict(action='list',project=self.project),assistant=True)['tasks'][0])
        changed = taskboard.request(dict(action='update',request=store.ident(),id=task['id'],rev=1,title='New title'))
        row = taskboard.request(get)
        self.assertEqual(row['group_id'],goal['id'])
        self.assertEqual(row['original']['title'],task['title'])
        self.assertNotIn('original',taskboard.request(get,assistant=True))
        taskboard.request(dict(action='update',request=store.ident(),id=task['id'],rev=changed['rev'],project=self.other))
        moved = taskboard.request(dict(action='get',id=task['id']))
        self.assertFalse({'group_id','original'}.intersection(moved))
        self.assertFalse(planning.request({'action':'list'})['items'][0]['steps'])

    def test_routine_advances_without_executing(self):
        prompt = self.add('routine',cadence='weekly',due=(dt.date.fromisoformat(store.today())-dt.timedelta(weeks=4)).isoformat(),detail='Select a cover.')
        day = planning.today({'action':'list'})
        self.assertEqual(day['goals'][0]['id'],prompt['id'])
        after = planning.request(dict(action='check',request=store.ident(),**prompt))
        self.assertFalse(planning.today({'action':'list'})['goals'])
        row = planning.request({'action':'list'})['items'][0]
        self.assertEqual(row['due'],(dt.date.fromisoformat(store.today())+dt.timedelta(weeks=1)).isoformat())
        with self.assertRaises(store.Invalid):
            planning.request(dict(action='check',request=store.ident(),**after))
        paused = planning.request(dict(action='pause',request=store.ident(),**after))
        planning.request(dict(action='resume',request=store.ident(),**paused))
        self.assertFalse(store.bootstrap()['chats'])
        self.assertFalse(taskboard.request(dict(action='list'))['tasks'])
        for bad in [dict(due='2026-02-31',cadence='daily'),dict(due=store.today(),cadence='hourly')]:
            with self.assertRaises(store.Invalid):
                self.add('routine',detail='Pick paper.',**bad)

    def test_goal_does_not_change_task_state_or_merge_scopes(self):
        title = 'Proof before printing'
        t = taskboard.request(dict(action='create',title=title,request=store.ident(),priority='important',project=self.project))
        goal = self.add('goal',steps=[t['id']])
        with self.assertRaises(store.Invalid):
            planning.request(dict(action='edit',title=title,kind='goal',project=self.other,request=store.ident(),**goal))
        planning.request(dict(action='finish',request=store.ident(),**goal))
        current = taskboard.request(dict(action='get',id=t['id']))
        self.assertNotIn('group_title',current)
        self.assertEqual(current['rev'],1)
        self.assertEqual(current['status'],'open')
        taskboard.request(dict(action='update',request=store.ident(),id=t['id'],rev=1,status='done'))
        self.assertEqual(planning.today({'action':'list'})['completed'][0]['id'],t['id'])

    def test_skill_is_data_only(self):
        skill = self.add('skill',detail='Suggest a headline.')
        with self.assertRaises(store.Invalid):
            planning.request(dict(action='run',request=store.ident(),**skill))
        with self.assertRaises(store.Invalid):
            self.add('skill',detail='Suggest a headline.',command='echo nope')
        with self.assertRaises(store.Invalid):
            planning.today({'action':'list','project':self.project})
