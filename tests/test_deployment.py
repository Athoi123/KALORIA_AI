import os
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch, Mock
from fastapi.testclient import TestClient
from app import app
from tools import persistence
from tools.gemini_fallback import generate_with_fallback


class Deployment(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, base_url="https://testserver")
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for attr, value in [('DATA_DIR', Path(folder.name)), ('PROFILES_PATH', Path(folder.name)/'users'),
                            ('FOOD_LOGS_PATH', Path(folder.name)/'logs'), ('_get_supabase_client',lambda:None)]:
            mock = patch.object(persistence,attr,value)
            mock.start()
            self.addCleanup(mock.stop)

    def test_session_and_meals(self):
        def post(path, **data):
            return self.client.post('/api/'+path,json=data)
        auth = dict(email='a@example.org',password='test1234')
        data = dict(**auth,name='Alex',age=30,weight=70,condition='none')
        result = post('auth/register',**data).json()
        self.assertEqual(result['status'],'success')
        self.assertNotIn('password',str(result))
        profile = persistence.load_profile(auth['email'])
        self.assertNotIn(auth['password'],str(profile))
        self.assertEqual(post('auth/login',email=auth['email'],password='invalid').json()['status'],'error')
        self.assertEqual(post('auth/login',**auth).json()['status'],'success')
        self.assertEqual(post('auth/update-profile',**dict(result['data'],age=31)).json()['data']['age'],31)
        self.assertEqual(persistence.load_profile(auth['email'])['id'],profile['id'])
        self.assertEqual(post('food-log',user_email=auth['email'],calories=52,food_name='apple').status_code,200)
        self.assertEqual(post('daily-health').json()['data']['total_consumed'],52)
        post('auth/logout')
        self.assertEqual(self.client.get('/api/food-log').status_code,401)
        self.assertEqual(post('auth/login',**auth).json()['data']['age'],31)
        self.assertEqual(len(self.client.get('/api/food-log').json()['data']),1)

    def test_scan(self):
        def detect(path):
            self.path = Path(path)
            self.assertEqual(self.path.read_bytes(),b'image')
            return dict(status='success',food_name='apple',calories=52)
        with patch('app.detect_food',detect):
            self.assertEqual(self.client.post('/api/scan-food',files={'file':('test.png',b'image')}).json()['calories'],52)
        self.assertFalse(self.path.exists())
        self.assertEqual(self.client.post('/api/scan-food',files={'file':('test.png',b'invalid')}).json()['status'],'error')

    def test_lookup_failure(self):
        with patch('app.estimate_calories',return_value={'error':'no match','calories':0}):
            self.assertEqual(self.client.post('/api/estimate-food',json={'food_name':'abc','weight_g':1}).json()['status'],'error')

    def test_coach(self):
        model = Mock()
        model.models.generate_content.side_effect=[RuntimeError('429'),Mock(text='Hello')]
        with patch.dict(os.environ,{'GEMINI_MODELS':'first,second','GEMINI_API_KEY':'test'}), patch('tools.ai_responder._get_client',return_value=model):
            result=self.client.post('/api/chat',json={'user_message':'Hello','user_profile':{}})
            self.assertEqual(result.json()['reply'],'Hello')
            self.assertEqual(model.models.generate_content.call_count,2)

    def test_database_insert(self):
        db = Mock()
        with patch.object(persistence,'_get_supabase_client',return_value=db):
            persistence.save_profile(dict(email='ava@example.org',password='hello1234'))
        row = db.table.return_value.insert.call_args.args[0]
        self.assertNotIn('password',row)
        self.assertTrue(persistence.matches(row,'hello1234'))
        self.assertFalse(persistence.matches(row,'somethingelse'))

    def test_cloud_outage(self):
        with patch.object(persistence,'_get_supabase_client',side_effect=RuntimeError('offline')):
            result = self.client.post('/api/auth/login',json={'email':'abc@example.org','password':'hello1234'})
        self.assertEqual(result.status_code,503)
        self.assertFalse(persistence.PROFILES_PATH.exists())
