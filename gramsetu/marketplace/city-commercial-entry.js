import {startCityCommercialApp} from './city-commercial-app.js';
import {mountCityCommercialEasyMode} from './city-commercial-easy.js';
import {getCityCommercialMode} from './city-commercial-transport.js';
const root=document.getElementById('app-root');
// Skip links must focus the existing main landmark, not enter the hash router.
document.querySelector('.skip-link')?.addEventListener('click',event=>{
 event.preventDefault();const main=document.getElementById('app-main')??root?.querySelector('main');
 if(main){main.setAttribute('tabindex','-1');main.focus({preventScroll:true});main.scrollIntoView({block:'start',behavior:'instant'});}
});
startCityCommercialApp(root).then(()=>mountCityCommercialEasyMode(root,{testMode:getCityCommercialMode()==='test'})).catch(()=>{if(root)root.textContent='व्यावसायिक सेवा अभी बंद है।';});
