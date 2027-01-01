/* Optional existing example/card assets can be selected without a local server. */
(()=>{'use strict';const files=[],paths=new Map(),urls=new Map(),texts=new Map();
 const norm=value=>decodeURIComponent(String(value||'')).replaceAll('\\','/').replace(/^\.\//,'').toLowerCase();
 function urlFor(path){const key=norm(path);let file=paths.get(key);if(!file)for(const [name,candidate]of paths)if(name.endsWith('/'+key)||name===key){file=candidate;break;}if(!file)return '';if(!urls.has(file))urls.set(file,URL.createObjectURL(file));return urls.get(file);}
 async function select(list){for(const url of urls.values())URL.revokeObjectURL(url);urls.clear();paths.clear();texts.clear();files.splice(0,files.length,...Array.from(list));for(const file of files){paths.set(norm(TaggerFiles.pathOf(file)),file);if(/\.txt$/i.test(file.name))texts.set(file.name.replace(/\.txt$/i,'').toUpperCase(),file);}return files.length;}
 async function readText(base){const file=texts.get(String(base).toUpperCase());if(file)return file.text();return null;}
 window.TaggerAssets={files,urlFor,readText,select};
})();
