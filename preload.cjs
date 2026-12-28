'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('quotaDesktop',Object.freeze({
  signals:(op,id)=>ipcRenderer.invoke('signals:request',op,id),
  onSignals:handler=>ipcRenderer.on('signals:data',(_e,payload)=>handler(payload)),
  options:(action,value)=>ipcRenderer.invoke('desktop:options',action,value),
  changed:callback=>ipcRenderer.on('desktop:info',(_e,info)=>callback(info)),
  fold:()=>ipcRenderer.send('dashboard:fold'),
  select:(owner,fx,split)=>ipcRenderer.send('dashboard:select',owner,fx,split),
  command:handler=>ipcRenderer.on('dashboard:command',(_e,cmd)=>handler(cmd)),
  tab:show=>ipcRenderer.send('dashboard:tab',show===true),
  read:(force,known)=>ipcRenderer.invoke('quota:read',force===true,known),
  save:csv=>ipcRenderer.invoke('quota:export',csv)
}));