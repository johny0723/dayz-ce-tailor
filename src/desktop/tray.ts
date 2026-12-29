import { app, Menu, Tray, nativeImage, type BrowserWindow } from 'electron';
import { healthLabels,rotationHealth } from '../core/activity-view';
import type { AtlasBridge } from '../core/model';

type Settings=Awaited<ReturnType<AtlasBridge['deploymentSettings']>>;

// A small clock with a high contrast face, also visible on a dark taskbar.
function clockIcon() {
  const size=32, pixels=Buffer.alloc(size*size*4);
  for (let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const radius=Math.hypot(x-15.5,y-15.5);
    if (radius>15.5) continue;
    const hand=(x>=14 && x<=17 && y>=6 && y<=17) || (x>=15 && x<=24 && y>=14 && y<=17);
    pixels.set(hand||radius>13.5?[255,255,255,255]:[78,95,13,255],(y*size+x)*4);
  }
  return nativeImage.createFromBitmap(pixels,{width:size,height:size});
}

export function installTray(window:BrowserWindow,settings:()=>Promise<Settings>,stop:()=>Promise<string>) {
  const tray=new Tray(clockIcon());
  let quitting=false,previous='',reading=false;
  function show() {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
  const format=(at:string,zone:string)=>new Date(at).toLocaleString('pl-PL',{timeZone:zone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  async function refresh() {
    if (reading || quitting) return;
    reading=true;
    let label='Brak danych automatu',detail='',canStop=false;
    try {
      const {active,status,config}=await settings();
      const health=rotationHealth(active,status,config?.pollSeconds);
      label=healthLabels[health];
      canStop=!!config?.rotationOnly && active;
      if (health==='blocked') detail=status?.error??'Sprawdź dziennik';
      else if (health==='waiting' && status?.nextRotation && config?.restartPlan)
        detail=status.preparedRotation?.restartAt===status.nextRotation.restartAt
          ? 'XML gotowy na restart '+format(status.nextRotation.restartAt,config.restartPlan.timezone)
          : 'Zapis XML: '+format(status.nextRotation.prepareAt,config.restartPlan.timezone);
    } catch (error) { detail=String(error); }
    finally { reading=false; }
    const key=JSON.stringify([label,detail,canStop]);
    if (quitting || key===previous) return;
    previous=key;
    tray.setToolTip(('CE Tailor · '+label+' '+detail).slice(0,120));
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'CE Tailor · '+label,enabled:false},
      ...(detail?[{label:detail.slice(0,100),enabled:false}]:[]),
      {type:'separator'},
      {label:'Otwórz CE Tailor',click:show},
      {label:'Zatrzymaj rotację',enabled:canStop,click:()=>void stop().catch(error=>{show();console.error(error);})},
      {label:canStop?'Zamknij okno i zasobnik (rotacja trwa)':'Zakończ CE Tailor',click:()=>app.quit()},
    ]));
  }
  tray.on('click',show);
  app.on('second-instance',show);
  window.on('close',event=>{
    if (!quitting) { event.preventDefault(); window.hide(); }
  });
  const timer=setInterval(()=>void refresh(),5000);
  app.once('before-quit',()=>{quitting=true;clearInterval(timer);tray.destroy();});
  void refresh();
}
