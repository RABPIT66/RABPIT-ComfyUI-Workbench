"""Verify HTTP package loading, configurable bindings and standalone fallback."""
import json
import os
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
    info=json.loads(fixture.stdout.readline());app=Path(info['root'])
    config_path=app/'workflow/anima-t2i/config.json'
    config=json.loads(config_path.read_text(encoding='utf-8'));config['bindings']['positive']=[{'node':'11','input':'text','expectedClass':'Text Multiline'}];config_path.write_text(json.dumps(config),encoding='utf-8')
    graph_path=app/'workflow/anima-t2i/workflow.api.json'
    graph=json.loads(graph_path.read_text(encoding='utf-8'));graph['11']={'class_type':'Text Multiline','inputs':{'text':''}};graph_path.write_text(json.dumps(graph),encoding='utf-8')
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE_PATH') or ('C:/Program Files/Google/Chrome/Application/chrome.exe' if sys.platform=='win32' else p.chromium.executable_path),headless=True)
        try:
            for url,expected_node in [(info['url']+'/index.html','11'),((app/'index.html').as_uri(),'4')]:
                page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(url);page.wait_for_function('window.__uiReady',timeout=20000)
                assert errors==[],errors
                assert page.evaluate("window.TaggerWorkflowCatalog.profile('example-anima-int8-turbo').bindings.positive[0].node")==expected_node
                assert page.evaluate('window.TaggerWorkflowCatalog.packages.size')==4
                assert page.evaluate('window.TaggerWorkflowCatalog.profiles().length')==3
                assert page.evaluate("window.__workflow.build(window.__workflow.capture(),'test-positive','test-negative')['6'].class_type")=='KSampler'
                page.close()
        finally:browser.close()
    print('PASS HTTP config bindings, 4 packages / 3 selectable workflows, unchanged UI boot and standalone file fallback')
finally:fixture.terminate();fixture.wait()
