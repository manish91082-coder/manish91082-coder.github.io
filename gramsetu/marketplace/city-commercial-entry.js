import {startCityCommercialApp} from './city-commercial-app.js';
const root=document.getElementById('app-root');
startCityCommercialApp(root).catch(()=>{if(root)root.textContent='व्यावसायिक सेवा अभी बंद है।';});
