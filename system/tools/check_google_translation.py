"""Optional connectivity check using a public example, never project prompts."""
import json
import urllib.parse
import urllib.request
query=urllib.parse.urlencode({'client':'gtx','sl':'auto','tl':'en','dt':'t','q':'\uace0\uc591\uc774'})
with urllib.request.urlopen('https://translate.googleapis.com/translate_a/single?'+query,timeout=8) as response:
    result=json.load(response)
print(''.join(part[0] for part in result[0] if part and isinstance(part[0],str)))
