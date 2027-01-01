"""Keyless web translation parsing and failure handling, without external traffic."""
import importlib.util,io,json,unittest,urllib.error
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('translation_bridge',ROOT/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
class Translation(unittest.TestCase):
 def setUp(self):bridge._translate_main_text.cache_clear()
 def test_multisegment_translation_and_cache(self):
  def response(*a,**kw):return io.BytesIO(json.dumps([[['A cat ',None],['sits outside.',None]]]).encode())
  with patch.object(bridge.urllib.request,'urlopen',side_effect=response) as fetch:
   self.assertEqual(bridge._translate_main_text('고양이가 밖에 앉아 있다.'),'A cat sits outside.')
   self.assertEqual(bridge._translate_main_text('고양이가 밖에 앉아 있다.'),'A cat sits outside.')
   self.assertEqual(fetch.call_count,1);self.assertLessEqual(fetch.call_args.kwargs['timeout'],6)
 def test_invalid_result_and_input(self):
  for value in ['', 'x'*5001, None]:
   with self.assertRaises(ValueError):bridge._translate_main_text(value)
  with patch.object(bridge.urllib.request,'urlopen',return_value=io.BytesIO(b'{}')):
   with self.assertRaises(ValueError):bridge._translate_main_text('test')
 def test_network_failure_does_not_retry_or_cache(self):
  with patch.object(bridge.urllib.request,'urlopen',side_effect=urllib.error.URLError('offline')) as fetch:
   with self.assertRaises(urllib.error.URLError):bridge._translate_main_text('고양이')
   self.assertEqual(fetch.call_count,1)
if __name__=='__main__':unittest.main()
