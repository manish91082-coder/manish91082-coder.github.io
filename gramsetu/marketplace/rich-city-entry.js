// Explicit reviewed deployment entry only. Original index remains unchanged.
// App shell uses this object for UI composition; no authorization is delegated to it.
import {createRichCityShell} from './rich-city-shell.js';
import {isHostedMarketplaceEnabled,isHostedP0Enabled,isCityTesterBuild,isBackendStagingEnabled} from './backend.js';
const url=new URL(location.href);
if(url.search){url.search='';history.replaceState(history.state,'',url);}
if(isHostedMarketplaceEnabled()||isHostedP0Enabled()||isCityTesterBuild()||isBackendStagingEnabled())throw Error("RICH_CITY_LEGACY_BACKEND_CONFLICT");
const adapter=await createRichCityShell();
Object.defineProperty(window,'__gsRichCityShell',{value:adapter,writable:false,configurable:false});
await import('./experience.js');
